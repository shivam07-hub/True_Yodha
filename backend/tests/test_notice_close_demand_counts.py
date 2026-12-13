"""Interface proofs for demand-counts timeout/slow-read and worker boot validation.

Root causes fixed 2026-12-13:
1. `count_job_demand_for_skills` had no covering index on `(skill_id, is_primary)`
   (6,075ms on 15 top skills -> 26.2ms after `idx_job_skills_skill_primary`),
   and `_job_demand_counts` / `get_skill_demand_for_keys` caught `APIError` and
   retried with `fetch_all_rows("job_skills")`, amplifying timeouts into Micro
   DB stalls.
2. `job_listing_verifier.run()` caught missing `SUPABASE_URL` inside its
   best-effort guard and exited 0, hiding a dead belt behind green deploys.
"""

from __future__ import annotations

import asyncio

import pytest
from postgrest.exceptions import APIError

from app.config import Settings
from app.repositories.scores import ScoresRepository
from tests.supabase_fake import InMemorySupabase

NOTICE_CAUSE_KEY = "slow_200:slow_read:app/repositories/jobs.py:_job_demand_counts"
NOTICE_CAUSE_KEY = "capacity_503:upstream.read_timeout:app/repositories/jobs.py:_job_demand_counts"


def test_scores_weighted_demand_does_not_fallback_to_row_scan_on_timeout() -> None:
    db = InMemorySupabase(
        tables={
            "skills": [{"id": 1, "taxonomy_key": "Python"}],
            "job_skills": [{"skill_id": 1, "is_primary": True}],
        },
        rpcs={
            "count_job_demand_for_skills": APIError(
                {"code": "57014", "message": "canceling statement due to statement timeout"}
            )
        },
    )

    with pytest.raises(APIError):
        ScoresRepository(db).get_skill_demand_for_keys({"Python"})
    assert [q.table for q in db.queries] == ["skills"]


def test_worker_configuration_fails_fast_when_production_supabase_missing() -> None:
    cfg = Settings(
        myro_env="prod",
        supabase_url="",
        supabase_service_key="service-key",
        redis_url="redis://internal:6379",
    )
    with pytest.raises(ValueError, match="SUPABASE_URL"):
        cfg.validate_worker_configuration(require_redis=False)

    cfg_no_redis = Settings(
        myro_env="prod",
        supabase_url="https://example.supabase.co",
        supabase_service_key="service-key",
        redis_url="",
    )
    cfg_no_redis.validate_worker_configuration(require_redis=False)
    with pytest.raises(ValueError, match="REDIS_URL"):
        cfg_no_redis.validate_worker_configuration(require_redis=True)


def test_verifier_run_fails_fast_on_missing_prod_config(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.workers import job_listing_verifier

    bad_settings = Settings(
        myro_env="prod",
        supabase_url="",
        supabase_service_key="",
    )
    monkeypatch.setattr("app.config.settings", bad_settings)
    with pytest.raises(ValueError, match="SUPABASE_URL"):
        asyncio.run(job_listing_verifier.run())
