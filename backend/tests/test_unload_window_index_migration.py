"""The unload window reads due closed listings in index order (2026-11-30).

Without an index in (deletion_eligible_at, job_id) order, the first window
sorted every closed row for 75 of them: 8.9 s under load, past PostgREST's 8 s
statement_timeout, so the drain died before deleting anything.
"""
from pathlib import Path

MIGRATION = (
    Path(__file__).parents[2] / "database/migrations/20261130170000_unload_window_index.sql"
)


def test_the_index_is_in_the_windows_own_order_on_closed_rows_only() -> None:
    sql = " ".join(MIGRATION.read_text().split())
    assert "on public.jobs (deletion_eligible_at, job_id)" in sql
    assert "where listing_confidence = 'closed' and deletion_eligible_at is not null" in sql
    # Built while the unload was writing: never under a SHARE lock on jobs.
    assert "create index concurrently if not exists idx_jobs_unload_window" in sql
