"""Per-IP ceilings for anonymous, unauthenticated actions.

One limiter, one table of ceilings. It was private to `routers/public.py` until
the partner consent screen needed the same protection; two copies of a limiter
means two tables of ceilings that drift, and the second one is always the one
nobody remembers to tune.

In-memory and therefore per-PROCESS: this is a courtesy ceiling on abuse of free
work, not an authentication control. The credential-bearing surfaces use the
Redis-backed limiters in `auth_rate_limit` and `partner_auth`, which hold across
processes and fail closed in production.
"""
from __future__ import annotations

import logging
import time
from collections import deque
from typing import Any

from fastapi import HTTPException, status

from app.config import settings

_log = logging.getLogger(__name__)

WINDOW_SECONDS = 3600.0

MAX_PER_WINDOW = {
    "score": 5,
    "rewrite": 6,
    "restructure": 2,
    "job_search": 12,
    "download_event": 10,
    "export": 10,
    # The consent screen. Reading context is cheap and a user may reload it;
    # asking us to send mail is not, so it is held much tighter.
    "partner_connect_context": 30,
    "partner_connect_email": 3,
    # The recruiter's live match count. Debounced as she types, two numbers
    # back, no rows — generous, but a ceiling on someone sweeping cities.
    "intern_reach": 120,
}

# Short burst windows on top of the hourly ceiling. The hourly limit alone let a
# single tab hammer rewrite/score for a minute (landing playground loops) and
# saturate the shared LLM lane before the hour bucket filled.
BURST_LIMITS: dict[str, tuple[float, int]] = {
    "score": (60.0, 2),
    "rewrite": (60.0, 3),
    "restructure": (60.0, 1),
}

MESSAGES = {
    "score": "You've previewed a few CVs already. Sign up to keep scoring.",
    "rewrite": "You've polished a lot of bullets. Sign up to keep improving your CV.",
    "restructure": "You've restructured this CV a couple of times. Sign up to keep going.",
    "job_search": "You've run a lot of searches. Sign up to save jobs and see your fit.",
    "export": "You've downloaded a few CVs already. Sign up to save and keep working.",
    "partner_connect_context": "Too many attempts. Wait a moment and reload.",
    "partner_connect_email": "We've already sent a link. Check your inbox, including spam.",
    "intern_reach": "Too many lookups. Wait a moment.",
}

_hits: dict[tuple[str, str], deque[float]] = {}
_burst_hits: dict[tuple[str, str], deque[float]] = {}
_redis_client: Any = None
_redis_url_cached: str = ""


def _get_redis() -> Any:
    global _redis_client, _redis_url_cached
    url = settings.redis_url.strip()
    if not url:
        return None
    if _redis_client is None or _redis_url_cached != url:
        try:
            import redis

            _redis_client = redis.Redis.from_url(url, socket_connect_timeout=0.5, socket_timeout=0.5)
            _redis_url_cached = url
        except Exception as exc:  # noqa: BLE001 — fail soft to memory
            _log.warning("anon_rate_limit: redis unavailable, using memory: %s", exc)
            return None
    return _redis_client


def _enforce_redis_window(client: Any, key: str, window_seconds: float, limit: int, action: str) -> bool:
    """Return True if Redis handled the check (or raised 429), False on Redis error."""
    try:
        count = int(client.incr(key))
        if count == 1:
            client.expire(key, max(1, int(round(window_seconds))))
    except Exception as exc:  # noqa: BLE001 — fall back to in-memory deque
        _log.debug("anon_rate_limit: redis incr failed (%s)", exc)
        return False
    if count > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=MESSAGES.get(action, "Too many requests. Sign up to keep going."),
        )
    return True


def enforce_anon_rate(action: str, ip: str) -> None:
    """Raise 429 when `ip` has exceeded this action's hourly or burst ceiling."""
    norm_ip = (ip or "unknown").strip()
    client = _get_redis()
    burst = BURST_LIMITS.get(action)
    limit = MAX_PER_WINDOW.get(action, 5)

    if client is not None:
        burst_ok = True
        if burst is not None:
            b_window, b_limit = burst
            burst_ok = _enforce_redis_window(
                client, f"anon_rate:burst:{action}:{norm_ip}", b_window, b_limit, action
            )
        hour_ok = _enforce_redis_window(
            client, f"anon_rate:hour:{action}:{norm_ip}", WINDOW_SECONDS, limit, action
        )
        if burst_ok and hour_ok:
            return

    now = time.monotonic()
    if burst is not None:
        window, b_limit = burst
        burst_hits = _burst_hits.setdefault((action, norm_ip), deque())
        while burst_hits and now - burst_hits[0] > window:
            burst_hits.popleft()
        if len(burst_hits) >= b_limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=MESSAGES.get(action, "Too many requests. Sign up to keep going."),
            )
        burst_hits.append(now)

    hits = _hits.setdefault((action, norm_ip), deque())
    while hits and now - hits[0] > WINDOW_SECONDS:
        hits.popleft()
    if len(hits) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=MESSAGES.get(action, "Too many requests. Sign up to keep going."),
        )
    hits.append(now)


def reset() -> None:
    """Drop every counter. For tests — the window is an hour, so a suite that
    shares a process would otherwise leak one test's hits into the next."""
    _hits.clear()
    _burst_hits.clear()
