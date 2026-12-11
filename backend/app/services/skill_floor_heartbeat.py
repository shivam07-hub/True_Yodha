"""Dead-man heartbeat for the skill floor.

A job with no skills reaches no user. That failure is silent by construction:
every gate stays green, the API answers 200, and the only visible symptom is
matches that quietly do not exist. It ran for four months and 6,252 jobs.

This lives in the web process on purpose. The enrichment worker cannot report
that the enrichment worker is not running — a metric emitted BY a process can
only ever describe the runs that happened. The web app is the always-up process,
so it is the one that can notice an absence.
"""

from __future__ import annotations

import asyncio
import logging
import time

logger = logging.getLogger(__name__)

# The count itself is ~7ms (the stall set alone, index-only), so the interval is
# about alert fatigue, not cost. Do not shorten it to "get faster
# alerts" — a rising floor gap is a pipeline fault, and a pipeline fault does not
# become more actionable by being reported twelve times an hour.
HEARTBEAT_SECONDS = 6 * 60 * 60

# Alert on the STALL: a job with no floor that has never been ATTEMPTED means
# the pipeline is not running, which is the absence-of-signal this exists to
# catch. A job Stage A tried and found no taxonomy skill in is NOT waiting on
# anything. Stage B, the judgment pass this comment said would clear it, only
# ever re-read jobs that already had a floor, last ran 2026-08-07, and was
# retired on 2026-12-11. The set was called "waiting on Stage B" from 2026-08
# to 2026-12-11, and it was counted three times (4,827 on 10-03,
# 4,279 placeholder descriptions on 10-20, 14,920 on 12-05) and filed each time
# as a backlog someone would clear. 13,970 live on 2026-12-11: 9,355 carry no
# description at all, 4,615 have text with no taxonomy skill. What hid them from
# people was the pile reading only families; it reads titles since #74, and a job
# with no description is judged on its title (`llm_ranker.TITLE_ONLY_JD`).
ALERT_ABOVE_AWAITING = 100

# One incident, shared by every production replica. A persistent stall earns at
# most one reminder per day; clearing it earns one recovery receipt.
INCIDENT_REMINDER_SECONDS = 24 * 60 * 60
_INCIDENT_TTL_SECONDS = 35 * 24 * 60 * 60
_INCIDENT_KEY = "ops:incident:skill_floor"
_local_incident_state: dict[str, float | str] = {"state": "closed", "last_alert_at": 0}

_TRANSITION_LUA = """
local state = redis.call('HGET', KEYS[1], 'state')
local last_alert = tonumber(redis.call('HGET', KEYS[1], 'last_alert_at') or '0')
local active = ARGV[1] == '1'
local now = tonumber(ARGV[2])
local reminder = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
if active then
    if state ~= 'open' then
        redis.call('HSET', KEYS[1], 'state', 'open', 'last_alert_at', now)
        redis.call('EXPIRE', KEYS[1], ttl)
        return 'opened'
    end
    if now - last_alert >= reminder then
        redis.call('HSET', KEYS[1], 'last_alert_at', now)
        redis.call('EXPIRE', KEYS[1], ttl)
        return 'reminder'
    end
    return 'quiet'
end
if state == 'open' then
    redis.call('HSET', KEYS[1], 'state', 'closed', 'recovered_at', now)
    redis.call('EXPIRE', KEYS[1], ttl)
    return 'recovered'
end
return 'quiet'
"""


def _owns_alerts() -> bool:
    """Only prod pages; a laptop reads the same DB and must not page it twice."""
    from app.config import settings

    return settings.is_production


def _local_transition(active: bool, now: int) -> str:
    state = str(_local_incident_state.get("state") or "closed")
    last_alert = int(_local_incident_state.get("last_alert_at") or 0)
    if active:
        if state != "open":
            _local_incident_state.update(state="open", last_alert_at=now)
            return "opened"
        if now - last_alert >= INCIDENT_REMINDER_SECONDS:
            _local_incident_state["last_alert_at"] = now
            return "reminder"
        return "quiet"
    if state == "open":
        _local_incident_state.update(state="closed", recovered_at=now)
        return "recovered"
    return "quiet"


def _incident_transition(active: bool, *, now: float | None = None) -> str:
    """Atomically move the shared incident and return the one action to take."""
    from app.config import settings

    timestamp = int(time.time() if now is None else now)
    redis_url = settings.redis_url.strip()
    if not redis_url:
        return _local_transition(active, timestamp)
    try:
        from redis import Redis

        action = Redis.from_url(redis_url, decode_responses=True).eval(
            _TRANSITION_LUA,
            1,
            _INCIDENT_KEY,
            "1" if active else "0",
            timestamp,
            INCIDENT_REMINDER_SECONDS,
            _INCIDENT_TTL_SECONDS,
        )
        return str(action)
    except Exception as exc:  # noqa: BLE001 — monitoring must not take down the API
        logger.warning(
            "metric skill_floor.incident_state_unavailable exc=%s",
            exc.__class__.__name__,
        )
        return "unavailable"


def check_once() -> int:
    """Count the stall; open a dead-man Notice when Stage A is not moving."""
    from app.database import get_supabase_admin_batch
    from app.services import skill_floor

    awaiting = skill_floor.count_awaiting_stage_a(get_supabase_admin_batch())
    logger.info("metric skill_floor.awaiting awaiting_stage_a=%d", awaiting)
    if not _owns_alerts():
        logger.info(
            "metric skill_floor.alert_skipped reason=non_prod awaiting_stage_a=%d",
            awaiting,
        )
        return awaiting

    active = awaiting >= ALERT_ABOVE_AWAITING
    action = _incident_transition(active)
    if active and action in {"opened", "reminder"}:
        logger.warning(
            "metric skill_floor.alert_fired action=%s awaiting_stage_a=%d",
            action,
            awaiting,
        )
        from app.notice import Sighting, observe

        observe(Sighting.dead_man(belt="skill_floor"))
    elif not active and action == "recovered":
        logger.info("metric skill_floor.alert_recovered awaiting_stage_a=%d", awaiting)
    return awaiting


async def run_forever() -> None:  # pragma: no cover — the loop itself is the schedule
    """Heartbeat loop. A failed check must never take the web process with it."""
    while True:
        try:
            await asyncio.to_thread(check_once)
        except Exception:
            logger.exception("skill floor heartbeat failed")
        await asyncio.sleep(HEARTBEAT_SECONDS)
