from pathlib import Path

_ROOT = Path(__file__).parents[2]
MIGRATION = _ROOT / "database/migrations/20261210150000_application_match_set_null.sql"
UNLOAD = _ROOT / "backend/app/services/job_unload_archive.py"


def test_the_database_clears_an_application_match_pointer_when_the_match_goes() -> None:
    sql = MIGRATION.read_text()
    assert "DROP CONSTRAINT IF EXISTS job_applications_match_id_fkey" in sql
    assert "REFERENCES public.user_job_matches(id)" in sql
    assert "ON DELETE SET NULL" in sql


def test_unload_leaves_the_pointer_to_the_database() -> None:
    # A Python pre-clear ran for every archived id, including jobs
    # retire_closed_jobs then skipped as held, and lost their pointer.
    assert '"match_id": None' not in UNLOAD.read_text()
