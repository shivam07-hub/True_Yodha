from pathlib import Path

_ROOT = Path(__file__).parents[2]
MIGRATION = _ROOT / "database/migrations/20261210160000_drop_job_reports.sql"


def test_the_hold_rule_stops_asking_job_reports_before_the_table_goes() -> None:
    sql = MIGRATION.read_text()
    fn_at = sql.index("CREATE OR REPLACE FUNCTION private.unload_holds")
    drop_at = sql.index("DROP TABLE public.job_reports;")
    assert fn_at < drop_at
    fn = sql[fn_at:drop_at]
    for table in ("user_job_matches", "job_applications", "job_feedback_events"):
        assert f"public.{table}" in fn
    assert "job_reports" not in fn
    assert "current_date - 30" in fn


def test_no_backend_code_names_job_reports() -> None:
    for path in (_ROOT / "backend/app").rglob("*.py"):
        assert "job_reports" not in path.read_text(), path
