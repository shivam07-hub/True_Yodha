"""A page of live listings.

The feed's role list, the companies list, and internships were three copies of
"open jobs, then stop." Each one scanned when the planner could not see the
live predicate on its own. Callers pass a scope. The database stops at the page.
"""

from __future__ import annotations

from typing import Any

from supabase import Client

from app.services.listing_liveness import live_only

_PILE = "live_pile"
_PILE_CAP = 1000

_INTERN_OR = (
    "employment_kind.eq.internship,"
    "seniority_level.eq.intern,"
    "listing_venue.eq.myro"
)
_INTERN_SELECT = (
    "job_id, job_title, company_name, job_description, industry, apply_url, "
    "location, location_city, location_country, location_mode, locations, "
    "role_family, seniority_level, min_years_experience, max_years_experience, "
    "main_skills, listing_venue, employment_kind, stipend_low_inr, stipend_high_inr, "
    "duration_months, ppo, first_seen, is_active, listing_confidence, "
    "last_verified_live_at, last_conclusive_verification_at, reactivated_at"
)


def _clean(values: list[str] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in values or []:
        text = (raw or "").strip()
        if not text or text in seen:
            continue
        seen.add(text)
        out.append(text)
    return out


def pile_page(
    db: Client,
    families: list[str],
    *,
    titles: list[str] | None = None,
    countries: list[str] | None = None,
    year_span: tuple[float, float] | None = None,
    limit: int = 400,
    companies: list[str] | None = None,
    per_company: int | None = None,
) -> list[str]:
    """Live job ids for the pile, in the order the judge should read them.

    `public.live_pile` (migration 20261210160000) reads the hourly scan index:
    jobs in these role families OR whose title carries one of the person's rarer
    `titles` words, real description only, country and level as below; ordered
    by how much of the person's own wording each title carries, then most
    recently verified. A listing closed since the index was built leaves the
    page in the same SQL.

    Country: the named country, or a remote/hybrid row with no country.

    `year_span` is the person's `job_eligibility.person_year_span`. Given, the
    page holds only roles within reach by the employer's stated years, the rule
    the list shows by (`admission`). Without it, a 0-year student's pile was
    mostly roles asking 5+ years, which the judge read and the list then hid
    (migration 20261127120000).

    `companies` keeps only those employers, before the page cut, so a followed
    company's role is found however deep it sits; `per_company` caps how many
    any one employer contributes (#72 M0).
    """
    wanted = _clean(families)
    said = _clean(titles)
    if not wanted and not said:
        return []
    params: dict[str, Any] = {
        "p_families": wanted,
        "p_titles": said,
        "p_countries": [c.lower() for c in _clean(countries)],
        "p_limit": max(1, min(int(limit), _PILE_CAP)),
    }
    if year_span is not None:
        lo, hi = year_span
        params["p_year_hi"] = hi
        params["p_centre"] = (lo + hi) / 2.0
    if companies is not None:
        params["p_companies"] = _clean(companies)
    if per_company is not None:
        params["p_per_company"] = per_company
    rows = db.rpc(_PILE, params).execute().data or []
    return [str(row["job_id"]) for row in rows if row.get("job_id")]


def internship_rows(db: Any, *, venue: str | None, limit: int = 60) -> list[dict[str, Any]]:
    """Open internships, newest discovered first. Tagged rows only."""
    query = live_only(db.table("jobs").select(_INTERN_SELECT)).limit(limit)
    if venue == "myro":
        query = query.eq("listing_venue", "myro")
    else:
        query = query.or_(_INTERN_OR)
    return query.order("first_seen", desc=True).execute().data or []


def top_companies(
    db: Client,
    *,
    kind: str,
    value: str,
    limit: int,
    sort: str,
) -> list[dict[str, Any]]:
    """Counted companies in one city or one industry. The caller does not group."""
    return (
        db.rpc(
            "top_companies_at",
            {"p_kind": kind, "p_value": value, "p_limit": limit, "p_sort": sort},
        ).execute()
        .data
        or []
    )
