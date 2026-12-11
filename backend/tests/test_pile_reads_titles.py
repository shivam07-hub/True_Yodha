"""The pile reads a job's title (#74, migration 20261210160000).

career-ops scans titles before it judges anything. Myro's pile reached a job
only through its role family, which comes from skills read off the description,
so a job with a placeholder description and a title naming no skill was in no
pile. The person's own words (`targeting.keywords`) now reach every live title.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from app.repositories import live_list
from app.repositories.jobs import JobsRepository
from app.services.listing_description import MIN_LISTING_JD_CHARS
from app.services.matching import pile, targeting

MIGRATION = (
    Path(__file__).parents[2]
    / "database/migrations/20261210160000_pile_reads_titles_from_the_scan_index.sql"
)


class _Saved:
    def __init__(self, titles: list[str]) -> None:
        self._titles = titles

    def get_saved_job_titles(self, _user_id: str) -> list[str]:
        return list(self._titles)


# ── The person's words ─────────────────────────────────────────────────────


def test_words_are_the_role_titles_then_the_saved_jobs() -> None:
    profile = {"target_role_titles": ["Program Manager"], "target_roles": ["Project Management"]}
    words = targeting.keywords(_Saved(["Project Coordinator", "program manager"]), "u1", profile)

    assert words == ["Program Manager", "Project Coordinator"]


def test_a_person_who_named_no_title_is_read_by_their_families() -> None:
    profile = {"target_roles": ["Banking Services"]}

    assert targeting.keywords(_Saved([]), "u1", profile) == ["Banking Services"]


def test_the_cv_is_not_where_the_words_come_from() -> None:
    profile = {"target_role_titles": ["Data Analyst"], "cv_markdown": "Senior Accountant at Acme"}

    assert targeting.keywords(object(), "u1", profile) == ["Data Analyst"]


def test_saved_titles_are_read_from_the_jobs_the_person_saved() -> None:
    class _Q:
        def __init__(self, table: str, log: list[tuple[str, Any]]) -> None:
            self._table, self._log = table, log

        def select(self, _cols: str) -> "_Q":
            return self

        def eq(self, col: str, value: Any) -> "_Q":
            self._log.append((self._table, (col, value)))
            return self

        def in_(self, col: str, values: list[str]) -> "_Q":
            self._log.append((self._table, (col, list(values))))
            return self

        def execute(self) -> Any:
            data = (
                [{"job_id": "j1"}, {"job_id": "j2"}]
                if self._table == "job_applications"
                else [{"job_title": "Project Coordinator"}, {"job_title": "  "}]
            )
            return type("R", (), {"data": data})()

    class _Db:
        def __init__(self) -> None:
            self.log: list[tuple[str, Any]] = []

        def table(self, name: str) -> _Q:
            return _Q(name, self.log)

    db = _Db()
    assert JobsRepository(db).get_saved_job_titles("u1") == ["Project Coordinator"]  # type: ignore[arg-type]
    assert db.log == [("job_applications", ("user_id", "u1")), ("jobs", ("job_id", ["j1", "j2"]))]


# ── The pile asks for them ─────────────────────────────────────────────────


class _PileRepo(_Saved):
    def __init__(self) -> None:
        super().__init__(["Project Coordinator"])
        self.calls: list[dict[str, Any]] = []

    def get_followed_company_names(self, _user_id: str) -> set[str]:
        return {"Acme"}

    def get_candidate_job_ids_for_roles(self, roles: list[str], **kw: Any) -> list[str]:
        self.calls.append({"roles": list(roles), **kw})
        return []


def test_both_reads_of_the_pile_carry_the_person_s_words() -> None:
    repo = _PileRepo()
    profile = {"target_role_titles": ["Program Manager"], "target_roles": ["Project Management"]}

    pile.read(repo, "u1", profile)

    assert [call["titles"] for call in repo.calls] == [["Program Manager", "Project Coordinator"]] * 2


def test_the_sql_is_sent_the_words() -> None:
    sent: list[tuple[str, dict[str, Any]]] = []

    class _Db:
        def rpc(self, name: str, params: dict[str, Any]) -> Any:
            sent.append((name, params))
            return type("C", (), {"execute": lambda _self: type("R", (), {"data": [{"job_id": "j1"}]})()})()

    out = live_list.pile_page(_Db(), ["Sales"], titles=[" Key Account Manager ", "Key Account Manager"])  # type: ignore[arg-type]

    assert out == ["j1"]
    [(name, params)] = sent
    assert name == "live_pile"
    assert params["p_titles"] == ["Key Account Manager"]


def test_nothing_to_look_for_reads_nothing() -> None:
    class _Db:
        def rpc(self, *_a: Any) -> Any:
            raise AssertionError("no read without families or words")

    assert live_list.pile_page(_Db(), [], titles=[]) == []  # type: ignore[arg-type]


# ── What the SQL holds to ──────────────────────────────────────────────────


INDEX = MIGRATION
PILE = (
    Path(__file__).parents[2]
    / "database/migrations/20261211120000_pile_reads_title_only_jobs_once.sql"
)


def _code(path: Path) -> str:
    text = path.read_text(encoding="utf-8").lower()
    return "\n".join(line for line in text.splitlines() if not line.strip().startswith("--"))


def _sql() -> str:
    """The pile function as it stands: the latest migration that defines it."""
    return _code(PILE)


def test_a_description_is_what_the_judge_and_the_paste_call_one() -> None:
    """The index marks a job with a real description by the bar the link
    reader and the judge use (`listing_description.has_description`)."""
    assert MIN_LISTING_JD_CHARS == 300
    assert f"length(btrim(coalesce(j.job_description, ''))) >= {MIN_LISTING_JD_CHARS} as has_jd" in _code(INDEX)


def test_a_job_with_only_a_title_is_in_the_pile() -> None:
    """The judge reads such a job on its title since f1761804, so the pile no
    longer hides it; at equal weight the job with a description goes first."""
    code = _sql()
    cand = code.split("with cand as", 1)[1].split("), once as", 1)[0]
    assert "has_jd\n" not in cand.split("where", 1)[1]
    assert "order by capped.weight desc, capped.has_jd desc, capped.last_verified_live_at desc nulls last" in code


def test_one_role_at_one_company_in_one_place_is_read_once() -> None:
    code = _sql()
    assert "partition by coalesce(cand.company_name, ''), cand.title_words, cand.place_words" in code
    assert "where once.copy = 1" in code


def test_a_title_enters_from_any_family_and_orders_the_page() -> None:
    code = _sql()
    assert "s.role_family = any(coalesce(p_families, array[]::text[]))\n         or s.title_words && v_recall" in code


def test_a_direction_with_no_family_is_read_by_all_its_words() -> None:
    code = _sql()
    assert "where u.share <= 0.05\n      or cardinality(coalesce(p_families, array[]::text[])) = 0" in code


def test_a_listing_closed_since_the_index_was_built_leaves_the_page() -> None:
    code = _sql()
    tail = code.split("page as materialized", 1)[1]
    assert "public.listing_is_live(j)" in tail


def test_verdicts_read_without_a_description_are_read_again() -> None:
    """Old placeholder verdicts, and every verdict on a job whose text lands
    later, stop being current by the same bar."""
    code = _sql()
    assert f"length(btrim(coalesce(j.job_description, ''))) < {MIN_LISTING_JD_CHARS}" in code
    assert f"length(btrim(coalesce(old.job_description, ''))) < {MIN_LISTING_JD_CHARS}" in code
    assert f"length(btrim(coalesce(new.job_description, ''))) >= {MIN_LISTING_JD_CHARS}" in code
    assert "set eval_context_hash = m.eval_context_hash || '~title-only'" in code
    assert "set eval_context_hash = m.eval_context_hash || '~text-landed'" in code


def test_a_direction_with_titles_and_no_family_has_a_pile() -> None:
    """28 people named a role title whose family was later emptied. Their
    words are the whole way in (`live_pile` widens on every word)."""
    repo = _PileRepo()
    pile.read(repo, "u1", {"target_role_titles": ["Relationship Manager"]})
    assert repo.calls and repo.calls[-1]["roles"] == []
    assert repo.calls[-1]["titles"][0] == "Relationship Manager"


def test_no_direction_has_no_pile() -> None:
    repo = _PileRepo()
    assert pile.read(repo, "u1", {}).ids == []
    assert repo.calls == []
