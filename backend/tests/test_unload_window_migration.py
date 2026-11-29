from pathlib import Path

MIGRATION = (
    Path(__file__).parents[2]
    / "database/migrations/20261130090000_unload_reads_a_window.sql"
)


def _sql() -> str:
    return MIGRATION.read_text()


def test_the_window_flags_every_kind_of_user_history() -> None:
    lister = _sql().split("CREATE FUNCTION public.list_due_closed_jobs", 1)[1]
    lister = lister.split("COMMENT ON FUNCTION", 1)[0]
    for table in (
        "user_job_matches",
        "job_applications",
        "job_feedback_events",
        "job_reports",
    ):
        assert f"public.{table}" in lister
    assert "AS deletable" in lister
    assert "DROP FUNCTION IF EXISTS public.list_unload_candidates(INTEGER)" in _sql()


def test_only_the_service_role_can_list_or_delete() -> None:
    sql = " ".join(_sql().split())
    for signature in (
        "public.list_due_closed_jobs(INTEGER, TIMESTAMPTZ, TEXT)",
        "public.retire_closed_jobs(INTEGER, TEXT[])",
    ):
        assert f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC, anon, authenticated;" in sql
        assert f"GRANT EXECUTE ON FUNCTION {signature} TO service_role;" in sql


def test_migration_does_not_restamp_existing_clocks() -> None:
    assert "UPDATE public.jobs" not in _sql()
