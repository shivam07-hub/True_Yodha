"""Legacy refund helper for any in-flight pre-P4 Job Refresh tickets.

The upfront flat Match Run charge was removed in #68 P4 (every verdict written
meters 1 coin through `judgment_meter`); `refund` stays only so any ticket
already carrying `xp_charged > 0` across a rolling deploy still refunds cleanly.
"""

from __future__ import annotations

import logging

from app.services import xp_service

_log = logging.getLogger(__name__)


async def refund(user_id: str, amount: int) -> int | None:
    """Credit XP back. Logs + swallows errors — refund failure must never mask
    the original compute error the caller is about to surface."""
    if amount <= 0:
        return None
    try:
        # Negative spend = credit. spend_xp_to_floor never under-credits.
        return await xp_service.spend_xp_to_floor(
            user_id, -amount, "refresh_matches_refund"
        )
    except Exception as exc:
        _log.error(
            "Refund failed for user=%s amount=%d: %s", user_id, amount, exc, exc_info=True
        )
        return None
