"""Close proof for the Stage A drain that outran its timeout and stranded jobs.

2026-09-30: a 14k-job scrape needed ~4h at ~50 jobs/min (a resolve and an upsert
per job), so RQ killed the drain at its 2h timeout, twice (AbandonedJobError).
Each kill landed mid-batch, and because the claim itself stamped
`skill_floor_attempted_at`, 96 and then 37 jobs were left "attempted" with no
skills — out of Stage A's work set for good. While the drain crawled, more than
100 jobs sat unattempted and the dead-man fired, then failed to close.

Now one resolve and one upsert serve a whole batch, the claim is a lease, and
the verdict is written only after the skills land. The behaviour is held by
`test_skill_floor.py`; this file holds the database half.
"""

from __future__ import annotations

import inspect
from pathlib import Path

from app.workers import jobs_compute_worker

NOTICE_CAUSE_KEY = "work_lane:skill_floor_drain:AbandonedJobError"
NOTICE_CAUSE_KEY = "dead_man:skill_floor"

_MIGRATIONS = Path(__file__).parents[2] / "database/migrations"
_LEASE = _MIGRATIONS / "20261003120000_skill_floor_claim_lease.sql"
# The live definitions: the Skill Floor Queue holds the lease and the verdict
# (20261204130000 and 20261205120000 held them on jobs).
_CLAIM = _MIGRATIONS / "20261209121000_skill_floor_queue_owns_the_lifecycle.sql"
_SETTLE = _CLAIM


def _function_body(sql: str, name: str) -> str:
    return sql.split(f"CREATE OR REPLACE FUNCTION public.{name}")[1].split("$function$")[1]


def test_the_claim_takes_a_lease_and_never_writes_the_verdict() -> None:
    claim = _function_body(_CLAIM.read_text(), "claim_skill_floor_lease")

    assert "FOR UPDATE SKIP LOCKED" in claim
    assert "q.attempted_at IS NULL" in claim, "a settled job is never served again"
    monitor = _function_body(_CLAIM.read_text(), "count_jobs_awaiting_stage_a")
    work_set = "q.attempted_at IS NULL AND q.floored IS FALSE"
    assert work_set in claim and work_set in monitor, "the claim must match the monitor's work set"
    assert "SET claimed_at = now()" in claim
    assert "SET attempted_at" not in claim, "the claim must not be the verdict"
    assert "enrichment_status" not in claim, "Stage A must not write the enrichment lifecycle"


def test_an_unsettled_lease_is_served_again_and_its_owner_takes_it_back_at_once() -> None:
    claim = _function_body(_CLAIM.read_text(), "claim_skill_floor_lease")

    assert "q.claimed_at < now() - interval '15 minutes'" in claim
    # RQ retries a timed-out drain within seconds under the same owner.
    assert "q.claimed_by = p_owner" in claim


def test_a_worker_boot_restarts_a_drain_a_deploy_killed() -> None:
    """2026-11-02 → 11-03: deploys killed the drain nine times and RQ never retried
    it, so 12,780 jobs waited 25 hours for the next scrape. The boot drains."""
    source = inspect.getsource(jobs_compute_worker.run)

    assert "enqueue_boot_drain(" in source
    assert source.index("enqueue_boot_drain(") < source.index("worker.work("), (
        "the drain must be queued before the worker starts taking jobs"
    )


def test_only_settle_writes_the_verdict() -> None:
    settle = _function_body(_SETTLE.read_text(), "settle_skill_floor_claims")

    assert "SET attempted_at = now()" in settle
    assert "unnest(p_job_ids)" in settle


def test_the_lease_hands_stage_a_the_jobs_industry() -> None:
    claim = _function_body(_CLAIM.read_text(), "claim_skill_floor_lease")

    assert "SELECT j.job_id, j.job_title, j.job_description, j.industry" in claim


def test_the_lease_rpcs_are_worker_only() -> None:
    for path, signature in (
        (_CLAIM, "claim_skill_floor_lease(INTEGER, TEXT)"),
        (_SETTLE, "settle_skill_floor_claims(TEXT[], TEXT[])"),
    ):
        sql = path.read_text()
        assert (
            f"REVOKE ALL ON FUNCTION public.{signature} FROM PUBLIC, anon, authenticated;" in sql
        ), f"{signature} is reachable without service_role"
        assert f"GRANT EXECUTE ON FUNCTION public.{signature} TO service_role;" in sql
