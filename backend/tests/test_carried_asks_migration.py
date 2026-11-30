"""Carried Ask: what a job asked of a person outlives the listing (Shivam,
2026-11-30; migration 20261130150000).

A listing the scraper has not seen for 30 days is removed regardless of who has
history on it. Before it goes, everyone who saved or applied keeps its levelled
asks; a saved bookmark leaves their list with one notice; an application stays.
"""
from __future__ import annotations

from pathlib import Path

MIGRATION = Path(__file__).parents[2] / "database/migrations/20261130150000_carried_asks.sql"


def _sql() -> str:
    return MIGRATION.read_text()


def _fn(name: str) -> str:
    sql = _sql()
    head = sql.split(f"FUNCTION {name}(", 1)[1] if f"FUNCTION {name}(" in sql else sql.split(f"function {name}(", 1)[1]
    return head.split("$function$;", 1)[0].split("$$;", 1)[0]


def test_one_definition_of_a_hold_and_both_unload_functions_ask_it() -> None:
    """The lister and the deleter each spelled the four history tables before."""
    holds = _fn("private.unload_holds")
    for table in ("user_job_matches", "job_applications", "job_feedback_events", "job_reports"):
        assert f"public.{table}" in holds
    lister = _fn("public.list_due_closed_jobs")
    deleter = _fn("public.retire_closed_jobs")
    assert "NOT private.unload_holds(w.job_id, w.last_seen) AS deletable" in lister
    assert "AND NOT private.unload_holds(j.job_id, j.last_seen)" in deleter
    for body in (lister, deleter):
        assert "public.user_job_matches" not in body


def test_history_holds_a_listing_only_while_the_scraper_saw_it_in_30_days() -> None:
    holds = _fn("private.unload_holds")
    assert "to_date(p_last_seen::text, 'YYYYMMDD') >= current_date - 30" in holds
    # Never scraped (an extension save) is the person's own: still held.
    assert "p_last_seen is null or" in holds


def test_the_asks_are_carried_before_the_listing_is_deleted() -> None:
    """`job_skills` CASCADEs with the job, so the carry must run first."""
    deleter = _fn("public.retire_closed_jobs")
    assert deleter.index("PERFORM private.carry_asks(candidate.job_id)") < deleter.index(
        "DELETE FROM public.jobs j"
    )
    # Counted before the saved bookmarks leave, so the audit row is honest.
    assert deleter.index("INTO applications") < deleter.index("PERFORM private.carry_asks")


def test_every_saver_and_applicant_keeps_the_asks() -> None:
    carry = _fn("private.carry_asks")
    assert "insert into public.carried_asks" in carry
    assert "join public.job_skills s on s.job_id = a.job_id" in carry


def test_a_saved_bookmark_leaves_with_one_notice_and_an_application_stays() -> None:
    carry = _fn("private.carry_asks")
    assert "'saved_jobs_unloaded'" in carry
    assert "'/preparations'" in carry
    assert "on conflict (user_id, kind, source_id) do update" in carry
    delete = carry.split("delete from public.job_applications a", 1)[1]
    assert "coalesce(a.status, 'saved') = 'saved'" in delete


def test_no_client_reaches_the_table() -> None:
    sql = _sql()
    assert "alter table public.carried_asks enable row level security;" in sql
    assert "revoke all on public.carried_asks from public, anon, authenticated;" in sql
    assert "create policy" not in sql
