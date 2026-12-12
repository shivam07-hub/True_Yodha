"""The judging meter (#68 P4): 1 coin per written verdict, floor 0, never twice on retry.

Every path that writes a verdict to `user_job_matches` (the /market drain,
re-reads, open-a-job, Read more, Myro Search) settles through this one module.
In production the wallet behind the seam is the atomic Postgres RPC
`public.meter_judged_jobs` (migration 20261212120000), which deduplicates by
`(user_id, job_id, eval_context_hash)` and rolls ledger rows up per person per
IST day (`action = 'judged_jobs'`). Tests swap in the in-memory meter in
`tests/conftest.py`.
"""
from __future__ import annotations

import logging
from typing import Any

from app.database import get_supabase_admin
from app.services import xp_service
from app.services.xp_policy import price

logger = logging.getLogger(__name__)


class _SupabaseJudgmentMeter:
    """Service-role Postgres meter (migration 20261212120000)."""

    def balance_of(self, user_id: str) -> int:
        result = (
            get_supabase_admin()
            .table("user_profiles")
            .select("coin_balance")
            .eq("id", user_id)
            .single()
            .execute()
        )
        return int((result.data or {}).get("coin_balance", 0))

    def record(
        self,
        user_id: str,
        job_ids: list[str],
        eval_ctx: str,
        *,
        unit_price: int,
    ) -> dict[str, int]:
        result = get_supabase_admin().rpc("meter_judged_jobs", {
            "p_user_id": user_id,
            "p_job_ids": job_ids,
            "p_eval_ctx": eval_ctx,
            "p_price": unit_price,
        }).execute()
        data = dict(result.data or {})
        return {
            "charged_jobs": int(data.get("charged_jobs") or 0),
            "debited": int(data.get("debited") or 0),
            "balance": int(data.get("balance") or 0),
        }


backend: Any = _SupabaseJudgmentMeter()


def unit_price() -> int:
    return price("judge_jobs")


def balance_of(user_id: str) -> int:
    return int(backend.balance_of(user_id))


def can_judge(user_id: str) -> bool:
    """True when the person holds at least 1 coin to judge a job."""
    return balance_of(user_id) >= unit_price()


def assert_can_judge(user_id: str) -> int:
    """Refuse a user-started judgment when the person has 0 coins (opens the ₹199 door)."""
    cost = unit_price()
    bal = balance_of(user_id)
    if bal < cost:
        raise xp_service.InsufficientXPError(amount=cost, balance=bal, action="judge_jobs")
    return bal


def record(user_id: str, job_ids: list[str], eval_ctx: str = "") -> dict[str, int]:
    """Debit 1 coin per newly written verdict for `(user_id, job_id, eval_ctx)`.

    Idempotent on retry and floored at 0. Returns `{charged_jobs, debited, balance}`.
    """
    clean = list(dict.fromkeys(str(j).strip() for j in job_ids if j and str(j).strip()))
    if not clean:
        return {"charged_jobs": 0, "debited": 0, "balance": balance_of(user_id)}
    out = backend.record(user_id, clean, eval_ctx or "", unit_price=unit_price())
    if out.get("debited", 0) > 0:
        logger.info(
            "metric judge_jobs.metered user=%s charged=%d debited=%d balance=%d",
            user_id, out["charged_jobs"], out["debited"], out["balance"],
        )
    return out
