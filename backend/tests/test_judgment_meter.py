"""Tests for #68 P4: 1 coin per verdict written, pause at 0, daily ledger roll-up."""
from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.deps import Principal, get_principal
from app.main import app
from app.repositories.jobs import get_token_jobs_repository
from app.services import llm_ranker
from app.services.matching import feed_warm, judgment_meter, on_demand, published_list


class _StubWarmRepo:
    def __init__(self, job_ids: list[str], *, cached: dict[str, Any] | None = None) -> None:
        self._job_ids = list(job_ids)
        self._cached = dict(cached or {})
        self.upserted: list[dict[str, Any]] = []

    def get_cached_match_evals(self, _uid: str, ids: list[str], **_kw: Any) -> dict[str, Any]:
        return {jid: self._cached[jid] for jid in ids if jid in self._cached}

    def get_jobs_by_ids(self, ids: list[str]) -> list[dict[str, Any]]:
        return [
            {
                "job_id": jid,
                "job_title": f"Role {jid}",
                "company_name": "Acme",
                "industry": "Tech",
                "location": "Bengaluru",
                "job_description": "A" * 400,
            }
            for jid in ids
        ]

    def get_all_job_skill_rows(self, *, job_ids: list[str]) -> list[dict[str, Any]]:  # noqa: ARG002
        return []

    def get_user_skill_rows(self, _uid: str) -> list[dict[str, Any]]:
        return []

    def upsert_single_match_eval(self, _uid: str, row: dict[str, Any]) -> None:
        self.upserted.append(row)


def _sample_profile() -> dict[str, Any]:
    return {
        "target_roles": ["Software Development"],
        "target_role_titles": [],
        "target_locations": ["Bengaluru"],
        "target_location_countries": ["India"],
        "cv_markdown": "Python engineer",
        "baseline_version_id": 1,
    }


@pytest.mark.asyncio
async def test_drain_tick_of_34_verdicts_moves_balance_by_34_and_rolls_up_daily(
    monkeypatch: pytest.MonkeyPatch,
    judgment_wallet: Any,
) -> None:
    job_ids = [f"job-{i}" for i in range(34)]
    repo = _StubWarmRepo(job_ids)

    async def _fake_eval_all(_profile: Any, jobs: list[dict[str, Any]], _provider: Any, **_kw: Any) -> dict[str, Any]:
        return {
            j["job_id"]: {"overall_score": 4.0, "recommendation": "Apply", "grade": "A"}
            for j in jobs
        }

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _fake_eval_all)
    monkeypatch.setattr("app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: False)

    written = await feed_warm.warm_feed_shortlist(
        repo, object(), "u-34", job_ids, profile=_sample_profile(), concurrency=6  # type: ignore[arg-type]
    )

    assert written == 34
    assert len(repo.upserted) == 34
    assert judgment_wallet.balance == 1000 - 34
    assert judgment_wallet.ledger[("u-34", judgment_wallet.day)]["delta"] == -34
    assert judgment_wallet.ledger[("u-34", judgment_wallet.day)]["balance_after"] == 966


@pytest.mark.asyncio
async def test_retry_does_not_double_charge_and_new_context_meters_again(
    monkeypatch: pytest.MonkeyPatch,
    judgment_wallet: Any,
) -> None:
    job_ids = ["job-1", "job-2", "job-3"]
    repo = _StubWarmRepo(job_ids)

    async def _fake_eval_all(_profile: Any, jobs: list[dict[str, Any]], _provider: Any, **_kw: Any) -> dict[str, Any]:
        return {
            j["job_id"]: {"overall_score": 3.8, "recommendation": "Apply", "grade": "B"}
            for j in jobs
        }

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _fake_eval_all)
    monkeypatch.setattr("app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: False)

    profile = _sample_profile()
    await feed_warm.warm_feed_shortlist(repo, object(), "u-retry", job_ids, profile=profile)  # type: ignore[arg-type]
    assert judgment_wallet.balance == 997

    # Simulate a retry that writes the same 3 verdicts for the same eval context.
    await feed_warm.warm_feed_shortlist(repo, object(), "u-retry", job_ids, profile=profile)  # type: ignore[arg-type]
    assert judgment_wallet.balance == 997

    # New CV baseline -> new eval_context_hash -> re-reads meter 1 coin each (#68 Q4).
    new_profile = {**profile, "baseline_version_id": 2}
    await feed_warm.warm_feed_shortlist(repo, object(), "u-retry", job_ids, profile=new_profile)  # type: ignore[arg-type]
    assert judgment_wallet.balance == 994


@pytest.mark.asyncio
async def test_drain_pauses_at_zero_and_partial_balance_caps_batch(
    monkeypatch: pytest.MonkeyPatch,
    judgment_wallet: Any,
) -> None:
    job_ids = ["j1", "j2", "j3", "j4", "j5"]
    repo = _StubWarmRepo(job_ids)
    seen_batches: list[list[str]] = []

    async def _fake_eval_all(_profile: Any, jobs: list[dict[str, Any]], _provider: Any, **_kw: Any) -> dict[str, Any]:
        seen_batches.append([j["job_id"] for j in jobs])
        return {
            j["job_id"]: {"overall_score": 4.1, "recommendation": "Apply", "grade": "A"}
            for j in jobs
        }

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _fake_eval_all)
    monkeypatch.setattr("app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: False)

    # Only 2 coins left: batch is capped to 2 and balance floors at 0.
    judgment_wallet.balance = 2
    written = await feed_warm.warm_feed_shortlist(
        repo, object(), "u-cap", job_ids, profile=_sample_profile()  # type: ignore[arg-type]
    )
    assert written == 2
    assert seen_batches == [["j1", "j2"]]
    assert judgment_wallet.balance == 0

    # At 0 coins: writes nothing more and never calls the model.
    written_at_zero = await feed_warm.warm_feed_shortlist(
        repo, object(), "u-cap", ["j3", "j4"], profile=_sample_profile()  # type: ignore[arg-type]
    )
    assert written_at_zero == 0
    assert len(seen_batches) == 1
    assert judgment_wallet.balance == 0


def test_persist_matches_skips_provisional_rows_and_meters_scored_verdicts(judgment_wallet: Any) -> None:
    class _FakeTable:
        def upsert(self, _rows: Any, **_kw: Any) -> Any:
            return self

        def execute(self) -> Any:
            return None

    class _FakeDb:
        def table(self, _name: str) -> _FakeTable:
            return _FakeTable()

    top_jobs = [
        {"job_id": "j1", "overlap_score": 80, "matched_skills": [], "missing_skills": []},
        {"job_id": "j2", "overlap_score": 70, "matched_skills": [], "missing_skills": []},
    ]
    # Provisional write (no evaluations) charges 0.
    llm_ranker.persist_matches(_FakeDb(), "u-batch", date(2026, 12, 7), top_jobs, {}, _sample_profile())
    assert judgment_wallet.balance == 1000

    # Final write with 2 scored verdicts charges 2.
    evals = {
        "j1": {"overall_score": 4.2, "recommendation": "Apply"},
        "j2": {"overall_score": 3.1, "recommendation": "Skip"},
    }
    llm_ranker.persist_matches(_FakeDb(), "u-batch", date(2026, 12, 7), top_jobs, evals, _sample_profile())
    assert judgment_wallet.balance == 998


def test_user_started_judgments_open_coin_shortfall_door_at_zero(
    monkeypatch: pytest.MonkeyPatch,
    judgment_wallet: Any,
) -> None:
    judgment_wallet.balance = 0

    class _Repo:
        def get_cached_match_evals(self, _uid: str, _ids: list[str], **_kw: Any) -> dict[str, Any]:
            return {}

        def get_latest_baseline_id(self, _uid: str) -> int:
            return 1

    monkeypatch.setattr(
        on_demand.targeting,
        "for_ranking",
        lambda _r, _u: type("T", (), {"ranking_profile": lambda self: _sample_profile()})(),
    )
    app.dependency_overrides[get_principal] = lambda: Principal(id="u-zero")
    app.dependency_overrides[get_token_jobs_repository] = lambda: _Repo()
    try:
        with TestClient(app) as client:
            rm = client.post("/jobs/feed/read-more")
            assert rm.status_code == 400
            assert rm.headers.get("X-Myro-Error-Code") == "insufficient_xp"
            assert rm.json()["detail"]["code"] == "insufficient_xp"

            br = client.post("/jobs/job-uncached/brain")
            assert br.status_code == 400
            assert br.headers.get("X-Myro-Error-Code") == "insufficient_xp"
            assert br.json()["detail"]["code"] == "insufficient_xp"
    finally:
        app.dependency_overrides.clear()


def test_published_list_pauses_reading_at_zero_and_keeps_read_more_open(
    monkeypatch: pytest.MonkeyPatch,
    judgment_wallet: Any,
) -> None:
    from app.services.matching import pile as pile_mod

    judgment_wallet.balance = 0
    monkeypatch.setattr(
        "app.services.matching.targeting.for_ranking",
        lambda _r, _u: type("T", (), {"ranking_profile": lambda self: _sample_profile()})(),
    )
    monkeypatch.setattr(
        pile_mod,
        "read",
        lambda _r, _u, _p: pile_mod.Pile(followed=[], rest=["j1", "j2", "j3"], companies=frozenset()),
    )

    class _Repo:
        def get_latest_baseline_id(self, _uid: str) -> int:
            return 1

        def get_candidate_job_ids_for_roles(self, *_a: Any, **_kw: Any) -> list[str]:
            return ["j1", "j2", "j3"]

        def get_user_match_stack(self, _uid: str) -> list[dict[str, Any]]:
            return []

    _cards, judgment = published_list.assemble(_Repo(), "u-zero")
    assert judgment["reading"] is False
    assert judgment["can_read_more"] is True
    assert "out of Myro Coins" in (judgment["notice"] or "")


def test_meter_judged_jobs_migration_contract() -> None:
    sql_path = Path(__file__).resolve().parents[2] / "database/migrations/20261212120000_meter_judged_jobs.sql"
    sql = sql_path.read_text()
    assert "CREATE TABLE IF NOT EXISTS public.judged_job_charges" in sql
    assert "PRIMARY KEY (user_id, job_id, eval_context_hash)" in sql
    assert "CREATE OR REPLACE FUNCTION public.meter_judged_jobs" in sql
    assert "FOR UPDATE" in sql
    assert "ON CONFLICT DO NOTHING" in sql
    assert "LEAST(GREATEST(v_balance, 0)" in sql
    assert "action    = 'judged_jobs'" in sql
    assert "REVOKE EXECUTE ON FUNCTION public.meter_judged_jobs" in sql
    assert "GRANT EXECUTE ON FUNCTION public.meter_judged_jobs" in sql
    assert "NOTIFY pgrst, 'reload schema';" in sql
    assert judgment_meter.unit_price() == 1
