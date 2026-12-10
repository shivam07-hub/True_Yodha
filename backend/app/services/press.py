"""One module charges every AI press (#68 J1, DECISIONS ENG8).

A press is one deliberate AI act by the person: Tailor, a rewrite, reach-out,
filing answers, the prep brief, a counted Mentor turn. A route asks this module
twice: `admit` before any AI runs (refuses only when the press would cost coins
the person does not hold), and `settle` once the result exists (CONTEXT.md "Coin
balance", rule 1). A write that fails after `settle` calls `refund`.

On a job, presses count on that job's pass (CONTEXT.md "Job Pass"): the first
press that delivers opens it for `JOB_PASS_COINS`, the next `JOB_PASS_PRESSES - 1`
ride on it free, and the press after that opens the next pass. Off a job (the
Main CV's own edits, Mentor on Skills, a persona refresh) a press costs its own
price from `xp_policy.AI_PRICES`.

Routes never build a charge key or an out-of-coins message: both live here.
The wallet behind the seam is Postgres (`settle_job_press` locks the person's
row, so two doors settling one job at once open one pass); tests swap in the
in-memory wallet from conftest.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import uuid4

from app.database import get_supabase_admin
from app.services import xp_service
from app.services.xp_policy import AI_PRICES, JOB_PASS_COINS, JOB_PASS_PRESSES, price

_PRESS = 1  # every press weighs one; a Mentor turn is counted once per 10 messages by its route


@dataclass(frozen=True)
class Ticket:
    """An admitted press: what it is, whose, and on which job (None off a job)."""
    user_id: str
    action: str
    job_id: str | None


@dataclass(frozen=True)
class Settled:
    """A settled press. `balance` is `new_coin_balance`: present only when coins moved."""
    ticket: Ticket
    coins: int
    balance: int | None
    pass_id: int | None = None
    opened: bool = False
    ref_id: str | None = None


class _SupabaseWallet:
    """The wallet in Postgres: service-role RPCs only (migration 20261210100000)."""

    async def balance(self, user_id: str) -> int:
        return await xp_service.get_xp_balance(user_id)

    async def job_press_cost(self, user_id: str, job_id: str) -> int:
        result = get_supabase_admin().rpc("job_press_cost", {
            "p_user_id": user_id, "p_job_id": job_id, "p_weight": _PRESS,
            "p_price": JOB_PASS_COINS, "p_limit": JOB_PASS_PRESSES,
        }).execute()
        return int(result.data)

    async def settle_job_press(self, user_id: str, job_id: str) -> dict[str, Any]:
        result = get_supabase_admin().rpc("settle_job_press", {
            "p_user_id": user_id, "p_job_id": job_id, "p_weight": _PRESS,
            "p_price": JOB_PASS_COINS, "p_limit": JOB_PASS_PRESSES,
        }).execute()
        return dict(result.data)

    async def unsettle_job_press(self, user_id: str, pass_id: int, opened: bool, reason: str) -> int | None:
        result = get_supabase_admin().rpc("unsettle_job_press", {
            "p_user_id": user_id, "p_pass_id": pass_id, "p_weight": _PRESS,
            "p_opened": opened, "p_reason": reason,
        }).execute()
        return None if result.data is None else int(result.data)

    async def charge(self, user_id: str, amount: int, action: str, ref_id: str) -> int:
        return await xp_service.charge_or_raise(user_id, amount, action, ref_table="press", ref_id=ref_id)

    async def refund(self, user_id: str, amount: int, action: str, reason: str, ref_id: str) -> int:
        return await xp_service.refund(user_id, amount, action, reason, ref_table="press", ref_id=ref_id)


wallet: Any = _SupabaseWallet()


def _on_job(action: str, job_id: str | None) -> bool:
    row = AI_PRICES[action]
    if job_id is None:
        return False
    if row.job_pass != "press":
        raise ValueError(f"{action} is not a press a job's pass counts (AI_PRICES job_pass)")
    return True


async def admit(user_id: str, action: str, *, job_id: str | None = None) -> Ticket:
    """Refuse a press the person cannot pay for, before any AI runs."""
    ticket = Ticket(user_id=user_id, action=action, job_id=job_id or None)
    if _on_job(action, ticket.job_id):
        cost = await wallet.job_press_cost(user_id, ticket.job_id)
    else:
        cost = price(action)
    if cost:
        balance = await wallet.balance(user_id)
        if balance < cost:
            raise xp_service.InsufficientXPError(amount=cost, balance=balance, action=action)
    return ticket


async def settle(ticket: Ticket) -> Settled:
    """Charge for a press whose result exists: count it on the job's pass, or charge its price."""
    if ticket.job_id is not None:
        out = await wallet.settle_job_press(ticket.user_id, ticket.job_id)
        if out.get("refused"):
            raise xp_service.InsufficientXPError(
                amount=JOB_PASS_COINS, balance=int(out["balance"]), action=ticket.action,
            )
        charged = int(out["charged"])
        return Settled(
            ticket=ticket, coins=charged,
            balance=int(out["balance"]) if charged else None,
            pass_id=int(out["pass_id"]), opened=bool(out["opened"]),
        )
    amount = price(ticket.action)
    ref_id = uuid4().hex
    balance = await wallet.charge(ticket.user_id, amount, ticket.action, ref_id)
    return Settled(ticket=ticket, coins=amount, balance=balance, ref_id=ref_id)


async def refund(settled: Settled, reason: str) -> int | None:
    """Undo a settled press whose write failed. Returns the balance when coins moved back."""
    ticket = settled.ticket
    if settled.pass_id is not None:
        return await wallet.unsettle_job_press(ticket.user_id, settled.pass_id, settled.opened, reason)
    if not settled.coins or settled.ref_id is None:
        return None
    return await wallet.refund(ticket.user_id, settled.coins, ticket.action, reason, settled.ref_id)
