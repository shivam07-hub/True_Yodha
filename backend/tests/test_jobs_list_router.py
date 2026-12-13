from __future__ import annotations

from collections import Counter
from typing import Any

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.repositories import jobs as jobs_module
from app.main import app
from app.repositories.jobs import (
    CompanySearchUnavailable,
    JobsRepository,
    MarketAnalyticsCompiler,
    get_public_jobs_repository,
)
from app.services import shared_cache
from app.services.background import debounce
from app.routers.jobs.list import (
    get_market_analytics,
    get_my_analytics,
    list_top_companies_at,
    search_jobs,
)
import pytest


class _Result:
    def __init__(self, data: list[dict[str, Any]]) -> None:
        self.data = data


class _FakeQuery:
    def __init__(self, rows: list[dict[str, Any]], *, table: str, db: "_SearchFakeDB") -> None:
        self._rows = rows
        self._table = table
        self._db = db
        self._eq_filters: list[tuple[str, Any]] = []
        self._in_filters: list[tuple[str, list[Any]]] = []
        self._range: tuple[int, int] | None = None
        self._order: tuple[str, bool] | None = None
        self._limit: int | None = None

    def select(self, _: str) -> "_FakeQuery":
        return self

    def eq(self, key: str, value: Any) -> "_FakeQuery":
        self._eq_filters.append((key, value))
        return self

    def in_(self, key: str, values: list[Any]) -> "_FakeQuery":
        self._in_filters.append((key, values))
        return self

    def or_(self, expression: str) -> "_FakeQuery":
        self._db.or_expressions.append(expression)
        raw_terms: list[tuple[str, str]] = []
        for chunk in expression.split(","):
            if ".ilike.%" not in chunk:
                continue
            field, pattern = chunk.split(".ilike.%", 1)
            raw_terms.append((field, pattern.rstrip("%").casefold()))
        if raw_terms:
            self._rows = [
                row for row in self._rows
                if any(term in str(row.get(field) or "").casefold() for field, term in raw_terms)
            ]
        return self

    def range(self, start: int, end: int) -> "_FakeQuery":
        self._range = (start, end)
        return self

    def order(self, key: str, desc: bool = False) -> "_FakeQuery":
        self._order = (key, desc)
        return self

    @property
    def not_(self) -> "_FakeQuery":
        return self

    def is_(self, key: str, value: str) -> "_FakeQuery":
        if value == "null":
            self._rows = [row for row in self._rows if row.get(key) is not None]
        return self

    def limit(self, count: int) -> "_FakeQuery":
        self._limit = count
        return self

    def execute(self) -> _Result:
        rows = self._rows
        for key, value in self._eq_filters:
            rows = [r for r in rows if r.get(key) == value]
        for key, values in self._in_filters:
            rows = [r for r in rows if r.get(key) in values]
        if self._order is not None:
            key, desc = self._order
            rows = sorted(rows, key=lambda row: row.get(key) or 0, reverse=desc)
        if self._range is not None:
            start, end = self._range
            rows = rows[start: end + 1]
        if self._limit is not None:
            rows = rows[:self._limit]
        return _Result(rows)


class _SearchFakeDB:
    # Blob separator must match database/migrations/20260807_job_search_index.sql.
    _BLOB_SEP = " | "

    def __init__(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        self._tables = tables
        self.or_expressions: list[str] = []
        self.search_terms: list[list[str]] = []

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self._tables.get(name, []), table=name, db=self)

    def rpc(self, name: str, params: dict[str, Any]) -> _FakeRpcQuery:
        """Model `search_jobs_global`: match the five search fields concatenated
        into one blob, newest first, capped at p_limit.

        Matching moved from a five-column PostgREST ILIKE OR into the
        `job_search_index` materialized view, so the fake models the view's
        contract — same fields, same separator, same candidate window — and the
        assertions below still fail if that contract moves.
        """
        if name == "top_companies_at":
            return _FakeRpcQuery(self._top_companies_at(params))
        if name == "newest_job_receipt":
            stamps = [
                str(row["ingested_at"])
                for row in self._tables.get("jobs", [])
                if row.get("ingested_at")
            ]
            return _FakeRpcQuery([max(stamps)] if stamps else [])
        assert name == "search_jobs_global", name
        terms = [t for t in (params.get("p_terms") or []) if t]
        self.search_terms.append(list(terms))
        limit = int(params.get("p_limit") or 96)

        matched = []
        for row in self._tables.get("jobs", []):
            blob = self._BLOB_SEP.join(
                str(row.get(field) or "")
                for field in (
                    "job_title",
                    "company_name",
                    "location_city",
                    "location_country",
                    "role_domain",
                )
            ).casefold()
            if any(term.casefold() in blob for term in terms):
                matched.append(row)

        matched.sort(key=lambda r: r.get("first_seen") or 0, reverse=True)
        return _FakeRpcQuery(matched[:limit])

    def _top_companies_at(self, params: dict[str, Any]) -> list[dict[str, Any]]:
        """Model `top_companies_at`: group LIVE rows in the scope, order, then cap.

        The order of those three steps is the whole point of the function. The
        Python this replaced grouped whatever PostgREST's 1,000-row page happened
        to contain, so the cap landed BEFORE the grouping and the counts were a
        sample. This fake groups the full scope first, exactly as the SQL does —
        a caller that goes back to counting rows client-side fails here.
        """
        kind = params.get("p_kind")
        value = params.get("p_value")
        scope_column = "industry_group" if kind == "industry" else "location_city"
        counts: Counter[str] = Counter()
        countries: dict[str, Counter[str]] = {}
        seen: dict[str, int] = {}
        for row in self._tables.get("jobs", []):
            if row.get("is_active") is not True or row.get("listing_confidence") != "active":
                continue
            if row.get(scope_column) != value:
                continue
            company = str(row.get("company_name") or "").strip()
            if not company:
                continue
            counts[company] += 1
            country = str(row.get("location_country") or "").strip()
            if country:
                countries.setdefault(company, Counter())[country] += 1
            marker = max(int(row.get("last_seen") or 0), int(row.get("first_seen") or 0))
            if marker:
                seen[company] = max(seen.get(company, 0), marker)

        rows = [
            {
                "company_name": company,
                "open_count": count,
                "location_country": (
                    countries[company].most_common(1)[0][0] if company in countries else None
                ),
                "max_seen": seen.get(company),
            }
            for company, count in counts.items()
        ]
        if params.get("p_sort") == "last_seen":
            rows.sort(key=lambda r: (r["max_seen"] or 0, r["open_count"], r["company_name"]), reverse=True)
        else:
            rows.sort(key=lambda r: (-r["open_count"], r["company_name"]))
        return rows[: max(1, min(20, int(params.get("p_limit") or 8)))]


class _FakeRpcQuery:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def execute(self) -> _Result:
        return _Result(self._rows)


class _CompanySearchRpcDB:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self.rows = rows
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def rpc(self, name: str, params: dict[str, Any]) -> _FakeRpcQuery:
        self.calls.append((name, params))
        return _FakeRpcQuery(self.rows)


class _UnavailableCompanySearchRepo:
    def search_companies(self, q: str, limit: int = 10) -> list[str]:
        raise CompanySearchUnavailable("company search unavailable")


class _FakeJobsRepo:
    def __init__(self) -> None:
        self.analytics_args: tuple[str | None, str | None, str | None, str | None] | None = None
        self.search_args: tuple[str, str, str | None, str | None, str | None, str | None, int, int] | None = None
        self._compiler = MarketAnalyticsCompiler()
        self._rows: list[dict[str, Any]] = [
            {
                "job_id": "j1",
                "company_name": "Acme",
                "industry": "IT Services",
                "industry_group": None,
                "role_domain": "Software Engineering",
                "batch_date": 20260504,
                "main_skills": ["Python", "SQL"],
            },
            {
                "job_id": "j2",
                "company_name": "BankCo",
                "industry": "Banking / Financial Services",
                "industry_group": None,
                "role_domain": "Finance",
                "batch_date": 20260504,
                "main_skills": ["Risk Management"],
            },
            {
                "job_id": "j3",
                "company_name": "PharmaCo",
                "industry": "Healthcare Technology",
                "industry_group": None,
                "role_domain": "Research & Science",
                "batch_date": 20260504,
                "main_skills": ["Clinical Trials"],
            },
        ]

    def compile_market_analytics(
        self,
        role_domain: str | None = None,
        *,
        location_city: str | None = None,
        location_country: str | None = None,
        location_mode: str | None = None,
    ) -> dict[str, Any]:
        self.analytics_args = (role_domain, location_city, location_country, location_mode)
        rows = list(self._rows)
        if not role_domain:
            return self._compiler.compile(rows)
        return self._compiler.compile([row for row in rows if row.get("role_domain") == role_domain])

    def search_jobs_by_filters(
        self,
        company: str,
        skill: str,
        *,
        role_domain: str | None = None,
        location_city: str | None = None,
        location_country: str | None = None,
        location_mode: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> dict[str, Any]:
        self.search_args = (
            company,
            skill,
            role_domain,
            location_city,
            location_country,
            location_mode,
            page,
            page_size,
        )
        rows = [{
            "job_id": "j1",
            "job_title": "Software Engineer",
            "company_name": company,
            "job_description": "Build product systems.",
            "location": "Bengaluru, India",
            "location_city": "Bengaluru",
            "location_country": "India",
            "location_mode": "onsite",
            "location_quality": "ok",
        }]
        return {
            "rows": rows,
            "available_total": len(rows),
            "returned_total": len(rows),
            "page": page,
            "page_size": page_size,
            "has_next_page": False,
        }


def test_get_market_analytics_groups_industries_and_exposes_roles() -> None:
    repo = _FakeJobsRepo()

    result = get_market_analytics(repo=repo)

    assert result.total_jobs == 3
    assert result.total_companies == 3
    assert result.total_industries == 3
    assert {item.name for item in result.by_industry} == {
        "IT Services",
        "BFSI",
        "Healthcare & Life Sciences",
    }
    assert {item.name for item in result.by_role} == {
        "Software Engineering",
        "Finance",
        "Research & Science",
    }
    assert result.industry_roles["IT Services"][0].name == "Software Engineering"
    assert result.industry_roles["IT Services"][0].count == 1


def test_get_market_analytics_passes_role_filter_to_repository() -> None:
    repo = _FakeJobsRepo()

    result = get_market_analytics(role_domain="Software Engineering", repo=repo)

    assert repo.analytics_args == ("Software Engineering", None, None, None)
    assert result.total_jobs == 1
    assert result.by_role[0].name == "Software Engineering"


# GET /jobs/analytics/me paged every job in a resolved role_domain (Sales &
# Marketing: 13,890 rows, 14 reads, and a count that died at 8s). The family
# totals are on the snapshot.
NOTICE_CAUSE_KEY = "slow_200:reads_over_budget"
NOTICE_CAUSE_KEY = "slow_200:slow_read:app/repositories/job_skills_read_model.py:fetch_all_rows"


class _Principal:
    id = "user-1"


def test_analytics_me_reads_one_family_off_the_snapshot() -> None:
    class _Repo:
        def __init__(self) -> None:
            self.resolved = False

        def resolve_role_domain_for_clusters(self, _clusters: list[str]) -> str:
            self.resolved = True
            return "Software Engineering"

        def get_user_target_roles(self, _user_id: str) -> list[str]:
            self.resolved = True
            return ["Software Development"]

        def compile_market_analytics(self, role_domain: str | None = None, **_kwargs: Any) -> dict[str, Any]:
            assert role_domain is None
            return {
                "total_jobs": 61673,
                "total_companies": 4000,
                "total_industries": 3,
                "latest_batch": None,
                "by_company": [],
                "by_industry": [],
                "by_role": [],
                "by_location_city": [],
                "by_location_country": [],
                "by_location_mode": [],
                "top_skills": [],
                "by_family": [
                    {"name": "Software Development", "jobs": 1986, "companies": 240},
                ],
            }

    repo = _Repo()
    result = get_my_analytics(cluster="Software Development", repo=repo, principal=_Principal())  # type: ignore[arg-type]

    assert repo.resolved is False
    assert result.total_jobs == 1986
    assert result.total_companies == 240


def test_a_missing_family_is_zero_not_the_whole_market() -> None:
    class _Repo:
        def compile_market_analytics(self, role_domain: str | None = None, **_kwargs: Any) -> dict[str, Any]:
            return {
                "total_jobs": 61673,
                "total_companies": 4000,
                "total_industries": 1,
                "latest_batch": None,
                "by_company": [],
                "by_industry": [],
                "by_role": [],
                "by_location_city": [],
                "by_location_country": [],
                "by_location_mode": [],
                "top_skills": [],
            }

    result = get_my_analytics(cluster="Software Development", repo=_Repo(), principal=_Principal())  # type: ignore[arg-type]

    assert result.total_jobs == 0
    assert result.total_companies == 0


def test_the_compiler_counts_a_family_across_companies() -> None:
    compiled = MarketAnalyticsCompiler().compile([
        {"company_name": "Acme", "role_family": "Software Development", "role_domain": "Software Engineering"},
        {"company_name": "Acme", "role_family": "Software Development", "role_domain": "Software Engineering"},
        {"company_name": "Beta", "role_family": "Software Development", "role_domain": "Software Engineering"},
    ])

    assert compiled["by_family"] == [
        {"name": "Software Development", "jobs": 3, "companies": 2},
    ]


def test_search_jobs_passes_role_and_skill_filters() -> None:
    repo = _FakeJobsRepo()

    result = search_jobs(
        company="Acme",
        skill="Python",
        role_domain="Software Engineering",
        location_city="Bengaluru",
        location_country="India",
        location_mode="onsite",
        page=1,
        page_size=50,
        repo=repo,
    )

    assert repo.search_args == (
        "Acme",
        "Python",
        "Software Engineering",
        "Bengaluru",
        "India",
        "onsite",
        1,
        50,
    )
    assert result.available_total == 1
    assert result.returned_total == 1
    assert result.has_next_page is False
    assert result.jobs[0].company_name == "Acme"
    assert result.jobs[0].location_city == "Bengaluru"


def test_search_jobs_passes_pagination_contract() -> None:
    repo = _FakeJobsRepo()

    result = search_jobs(
        company="Acme",
        skill="Python",
        role_domain="Software Engineering",
        page=2,
        page_size=25,
        repo=repo,
    )

    assert repo.search_args == ("Acme", "Python", "Software Engineering", None, None, None, 2, 25)
    assert result.page == 2
    assert result.page_size == 25


def test_search_companies_uses_rpc_and_normalizes_results() -> None:
    db = _CompanySearchRpcDB([
        {"company_name": " Google "},
        {"company_name": "Google"},
        {"company_name": ""},
        {"company_name": "GoTo"},
    ])

    result = JobsRepository(db).search_companies(" go ", limit=2)

    assert db.calls == [("search_job_companies", {"search_term": "go", "result_limit": 2})]
    assert result == ["Google", "GoTo"]


def test_search_companies_skips_blank_queries_after_trim() -> None:
    db = _CompanySearchRpcDB([{"company_name": "Google"}])

    result = JobsRepository(db).search_companies("  ", limit=10)

    assert db.calls == []
    assert result == []


def test_search_companies_says_search_is_unavailable_through_the_boundary() -> None:
    """The boundary blanks a 5xx; this detail is authored and must pass it."""
    app.dependency_overrides[get_public_jobs_repository] = lambda: _UnavailableCompanySearchRepo()
    try:
        res = TestClient(app).get("/jobs/companies/search", params={"q": "go"})
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 503
    assert res.json()["detail"] == "Company search is temporarily unavailable."


def _clear_feed_ts_cache() -> None:
    """The feed marker lives in shared_cache now (one answer per platform, not
    one per process). No Redis in tests → the local fallback dict is the store."""
    shared_cache._LOCAL_CACHE.pop("jobs.feed_updated_at", None)
    debounce._LOCAL_CLAIMS.clear()


def test_get_feed_updated_at_uses_the_newest_receipt() -> None:
    _clear_feed_ts_cache()
    db = _SearchFakeDB({
        "jobs": [
            {"ingested_at": "2026-05-19T08:00:00+00:00"},
            {"ingested_at": "2026-05-20T18:30:00+00:00"},
        ]
    })

    assert JobsRepository(db).get_feed_updated_at() == "2026-05-20"


def test_get_feed_updated_at_survives_a_failing_read() -> None:
    """A missing feed stamp costs a "last updated" line, never the response —
    the property the old per-process version had, kept through the migration."""
    _clear_feed_ts_cache()

    class _Boom:
        def table(self, *_args, **_kwargs):
            raise RuntimeError("postgrest down")

    assert JobsRepository(_Boom()).get_feed_updated_at() is None


def _make_search_db(num_acme_jobs: int = 3) -> "_SearchFakeDB":
    jobs = [
        {
            "job_id": f"j{i}",
            "job_title": f"Role {i}",
            "company_name": "Acme",
            "job_description": "desc",
            "role_domain": "Engineering" if i % 2 == 0 else "Finance",
        }
        for i in range(num_acme_jobs)
    ]
    job_skills = [
        {"job_id": "j0", "skill_id": "s1", "is_primary": True, "skills": {"taxonomy_key": "python"}},
        {"job_id": "j2", "skill_id": "s2", "is_primary": True, "skills": {"taxonomy_key": "sql"}},
    ]
    skills = [
        {"id": "s1", "taxonomy_key": "python"},
        {"id": "s2", "taxonomy_key": "sql"},
    ]
    return _SearchFakeDB({"jobs": jobs, "job_skills": job_skills, "skills": skills})


def test_search_jobs_pagination_offset_correctness() -> None:
    jobs = [
        {"job_id": f"j{i:02d}", "job_title": f"Role {i}", "company_name": "Acme", "job_description": "desc"}
        for i in range(60)
    ]
    db = _SearchFakeDB({"jobs": jobs, "job_skills": []})
    result = JobsRepository(db).search_jobs_by_filters("Acme", "", page=2, page_size=10)

    assert result["available_total"] == 60
    assert result["returned_total"] == 10
    assert result["page"] == 2
    assert result["page_size"] == 10
    assert result["has_next_page"] is True
    assert result["rows"][0]["job_id"] == "j10"


def test_search_jobs_company_role_domain_skill_combined() -> None:
    db = _make_search_db(num_acme_jobs=3)
    result = JobsRepository(db).search_jobs_by_filters(
        "Acme", "python", role_domain="Engineering"
    )

    assert result["available_total"] == 1
    assert result["rows"][0]["job_id"] == "j0"


def test_search_jobs_empty_skill_skips_skill_filter() -> None:
    db = _make_search_db(num_acme_jobs=3)
    result = JobsRepository(db).search_jobs_by_filters("Acme", "", role_domain="Engineering")

    # Engineering jobs: j0 (i=0 even), j2 (i=2 even) — j1 is Finance
    assert result["available_total"] == 2
    assert {r["job_id"] for r in result["rows"]} == {"j0", "j2"}


def test_search_jobs_applies_location_filters_with_legacy_fallback() -> None:
    jobs = [
        {
            "job_id": "j0",
            "job_title": "Role 0",
            "company_name": "Acme",
            "job_description": "desc",
            "role_domain": "Engineering",
            "location": "Bangalore, India",  # legacy format without canonical cols
        },
        {
            "job_id": "j1",
            "job_title": "Role 1",
            "company_name": "Acme",
            "job_description": "desc",
            "role_domain": "Engineering",
            "location": "London, United Kingdom",
        },
    ]
    db = _SearchFakeDB({"jobs": jobs, "job_skills": []})
    result = JobsRepository(db).search_jobs_by_filters(
        "Acme",
        "",
        role_domain="Engineering",
        location_city="Bengaluru",
        location_mode="onsite",
    )

    assert result["available_total"] == 1
    assert result["rows"][0]["job_id"] == "j0"
    assert result["rows"][0]["location_city"] == "Bengaluru"


def test_compile_market_analytics_applies_location_filters() -> None:
    jobs = [
        {
            "job_id": "j0",
            "company_name": "Acme",
            "industry": "Technology",
            "industry_group": None,
            "role_domain": "Engineering",
            "location": "Bangalore, India",
            "batch_date": 20260504,
        },
        {
            "job_id": "j1",
            "company_name": "Globex",
            "industry": "Technology",
            "industry_group": None,
            "role_domain": "Engineering",
            "location": "London, United Kingdom",
            "batch_date": 20260504,
        },
    ]
    db = _SearchFakeDB({"jobs": jobs, "job_skills": []})
    result = JobsRepository(db).compile_market_analytics(location_country="India")
    assert result["total_jobs"] == 1
    assert result["by_location_city"][0][0] == "Bengaluru"


def test_compile_market_analytics_canonicalizes_location_filter_aliases() -> None:
    jobs_module._analytics_cache.clear()
    jobs = [
        {
            "job_id": "j0",
            "company_name": "Acme",
            "industry": "Technology",
            "industry_group": None,
            "role_domain": "Engineering",
            "location_city": "Bengaluru",
            "location_country": "India",
            "location_mode": "onsite",
            "main_skills": ["Python"],
            "batch_date": 20260504,
        },
        {
            "job_id": "j1",
            "company_name": "Globex",
            "industry": "Technology",
            "industry_group": None,
            "role_domain": "Engineering",
            "location_city": "Mumbai",
            "location_country": "India",
            "location_mode": "onsite",
            "main_skills": ["SQL"],
            "batch_date": 20260504,
        },
    ]
    db = _SearchFakeDB({"jobs": jobs, "job_skills": []})

    result = JobsRepository(db).compile_market_analytics(location_city="Bangalore")

    assert result["total_jobs"] == 1
    assert result["by_company"] == [("Acme", 1)]
    assert result["top_skills"] == [("Python", 1)]


LIVE = {"is_active": True, "listing_confidence": "active"}


def test_list_top_companies_at_repo_groups_by_company() -> None:
    # Two industries; Acme dominates Technology with the most-recent last_seen.
    jobs = [
        {"job_id": "j0", "company_name": "Acme", "industry_group": "Technology",
         "location_country": "IN", "first_seen": 20260501, "last_seen": 20260601, **LIVE},
        {"job_id": "j1", "company_name": "Acme", "industry_group": "Technology",
         "location_country": "IN", "first_seen": 20260502, "last_seen": 20260610, **LIVE},
        {"job_id": "j2", "company_name": "Globex", "industry_group": "Technology",
         "location_country": "US", "first_seen": 20260503, "last_seen": 20260503, **LIVE},
        {"job_id": "j3", "company_name": "BankCo", "industry_group": "Finance",
         "location_country": "IN", "first_seen": 20260504, "last_seen": 20260504, **LIVE},
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})
    rows = JobsRepository(db).list_top_companies_at(industry="Technology", limit=8)

    assert [r["company_name"] for r in rows] == ["Acme", "Globex"]  # BankCo excluded
    acme = rows[0]
    assert acme["open_count"] == 2
    assert acme["location_country"] == "IN"
    assert acme["last_seen_at"].startswith("2026-06-10")  # max last_seen, not first


def test_list_top_companies_at_repo_can_sort_by_discovery() -> None:
    jobs = [
        {"job_id": "j0", "company_name": "Acme", "location_city": "Bengaluru",
         "location_country": "IN", "first_seen": 20260501, "last_seen": 20260601, **LIVE},
        {"job_id": "j1", "company_name": "Acme", "location_city": "Bengaluru",
         "location_country": "IN", "first_seen": 20260502, "last_seen": 20260601, **LIVE},
        {"job_id": "j2", "company_name": "FreshCo", "location_city": "Bengaluru",
         "location_country": "IN", "first_seen": 20260620, "last_seen": 20260620, **LIVE},
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})

    rows = JobsRepository(db).list_top_companies_at(city="Bengaluru", limit=8, sort_by="discovered")

    assert [r["company_name"] for r in rows] == ["FreshCo", "Acme"]
    assert rows[0]["open_count"] == 1
    assert rows[0]["last_seen_at"].startswith("2026-06-20")


def test_list_top_companies_at_repo_filters_by_city() -> None:
    jobs = [
        {"job_id": "j0", "company_name": "Acme", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260501, "last_seen": 20260501, **LIVE},
        {"job_id": "j1", "company_name": "Globex", "location_city": "Mumbai",
         "location_country": "IN", "first_seen": 20260502, "last_seen": 20260502, **LIVE},
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})
    rows = JobsRepository(db).list_top_companies_at(city="Pune", limit=8)

    assert [r["company_name"] for r in rows] == ["Acme"]


def test_list_top_companies_at_repo_canonicalizes_city_label() -> None:
    # The user's saved label "Bangalore" must hit canonical DB city "Bengaluru"
    # (the feed/movers normalize; trending must too). Without canonicalization the
    # exact-match eq returns 0 and the rail's Trending widget silently empties.
    jobs = [
        {"job_id": "j0", "company_name": "Acme", "location_city": "Bengaluru",
         "location_country": "IN", "first_seen": 20260501, "last_seen": 20260501, **LIVE},
        {"job_id": "j1", "company_name": "Globex", "location_city": "Mumbai",
         "location_country": "IN", "first_seen": 20260502, "last_seen": 20260502, **LIVE},
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})
    rows = JobsRepository(db).list_top_companies_at(city="Bangalore", limit=8)

    assert [r["company_name"] for r in rows] == ["Acme"]


def test_list_top_companies_at_repo_counts_only_live_listings() -> None:
    """A delisted role is not an open role.

    The read this replaced had no liveness predicate at all, so a company that
    stopped hiring in March still ranked on the panel by its dead postings.
    """
    jobs = [
        {"job_id": "j0", "company_name": "GhostCo", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260101, "last_seen": 20260101,
         "is_active": False, "listing_confidence": "active"},
        {"job_id": "j1", "company_name": "GhostCo", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260102, "last_seen": 20260102,
         "is_active": True, "listing_confidence": "likely_closed"},
        {"job_id": "j2", "company_name": "LiveCo", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260103, "last_seen": 20260103, **LIVE},
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})
    rows = JobsRepository(db).list_top_companies_at(city="Pune", limit=8)

    assert [r["company_name"] for r in rows] == ["LiveCo"]
    assert rows[0]["open_count"] == 1


def test_list_top_companies_at_repo_counts_the_whole_scope_not_a_page() -> None:
    """The count is of the market, not of one response page.

    This is the defect the RPC exists to close: the previous read selected every
    job row for the city and grouped them in Python, so PostgREST's silent
    1,000-row cap decided the answer. A 1,400-row city reported its top company
    at a fraction of its real size, and which fraction moved with heap order.
    A limit of 8 must cap the COMPANIES returned, never the rows counted.
    """
    jobs = [
        {"job_id": f"big{i}", "company_name": "BigCo", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260501, "last_seen": 20260501, **LIVE}
        for i in range(1_400)
    ] + [
        {"job_id": f"small{i}", "company_name": f"Small{i}", "location_city": "Pune",
         "location_country": "IN", "first_seen": 20260502, "last_seen": 20260502, **LIVE}
        for i in range(30)
    ]
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({"jobs": jobs})
    rows = JobsRepository(db).list_top_companies_at(city="Pune", limit=8)

    assert len(rows) == 8
    assert rows[0]["company_name"] == "BigCo"
    assert rows[0]["open_count"] == 1_400


class _GroupCompaniesRepo:
    def __init__(self) -> None:
        self.call: dict[str, Any] | None = None

    def list_top_companies_at(self, *, industry=None, city=None, limit=8, sort_by="roles"):
        self.call = {"industry": industry, "city": city, "limit": limit, "sort_by": sort_by}
        return [{"company_name": "Acme", "open_count": 5,
                 "location_country": "IN", "last_seen_at": "2026-06-10"}]


def test_list_top_companies_at_router_industry() -> None:
    repo = _GroupCompaniesRepo()
    result = list_top_companies_at(industry="Technology", city=None, repo=repo)
    assert result.kind == "industry"
    assert result.value == "Technology"
    assert result.companies[0].company_name == "Acme"
    assert repo.call == {"industry": "Technology", "city": None, "limit": 8, "sort_by": "roles"}


def test_list_top_companies_at_router_forwards_discovered_sort() -> None:
    repo = _GroupCompaniesRepo()
    result = list_top_companies_at(industry=None, city="Bengaluru", sort_by="discovered", repo=repo)
    assert result.kind == "city"
    assert repo.call == {"industry": None, "city": "Bengaluru", "limit": 8, "sort_by": "discovered"}


def test_list_top_companies_at_router_accepts_the_retired_crawler_token() -> None:
    from app.services.listing_time import SEED_COLUMN

    repo = _GroupCompaniesRepo()
    list_top_companies_at(industry=None, city="Bengaluru", sort_by=SEED_COLUMN, repo=repo)
    assert repo.call == {"industry": None, "city": "Bengaluru", "limit": 8, "sort_by": "discovered"}


def test_list_top_companies_at_router_rejects_both_or_neither() -> None:
    repo = _GroupCompaniesRepo()
    with pytest.raises(HTTPException) as both:
        list_top_companies_at(industry="Technology", city="Pune", repo=repo)
    assert both.value.status_code == 400
    with pytest.raises(HTTPException) as neither:
        list_top_companies_at(industry=None, city=None, repo=repo)
    assert neither.value.status_code == 400


def test_global_job_search_expands_post_mba_gurugram_intent() -> None:
    jobs_module._search_cache.clear()
    db = _SearchFakeDB({
        "jobs": [
            {
                "job_id": "j-consulting",
                "job_title": "Strategy Consultant",
                "company_name": "Accenture",
                "location_city": "Gurugram",
                "location_country": "India",
                "location_mode": "hybrid",
                "role_domain": "Business Strategy",
                "first_seen": 20260628,
            },
            {
                "job_id": "j-product",
                "job_title": "Product Manager, Growth",
                "company_name": "Adobe",
                "location_city": "Gurugram",
                "location_country": "India",
                "location_mode": "onsite",
                "role_domain": "Product Strategy",
                "first_seen": 20260627,
            },
            {
                "job_id": "j-engineer",
                "job_title": "Backend Engineer",
                "company_name": "Acme",
                "location_city": "London",
                "location_country": "United Kingdom",
                "location_mode": "onsite",
                "role_domain": "Software Engineering",
                "first_seen": 20260629,
            },
            {
                "job_id": "j-location-only",
                "job_title": "Backend Engineer",
                "company_name": "Network Co",
                "location_city": "Gurugram",
                "location_country": "India",
                "location_mode": "hybrid",
                "role_domain": "Software Engineering",
                "first_seen": 20260629,
            },
        ],
    })

    rows = JobsRepository(db).global_job_search("Post MBA roles in Gurugram", limit=5)
    ids = [row["job_id"] for row in rows]

    assert set(ids) == {"j-consulting", "j-product"}
    assert "j-location-only" not in ids
    # Intent expansion still reaches the database — the terms are what the
    # search index is queried with, rather than PostgREST `or` expressions.
    sent = [term.casefold() for call in db.search_terms for term in call]
    assert "consultant" in sent
    assert "gurugram" in sent
