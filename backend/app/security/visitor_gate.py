"""One free try per visitor per public AI door, then sign-up (#68 P5).

Visitors have no Myro Coins. Each public AI door (`score`, `rewrite`,
`restructure`, `job_search`) grants one delivered try per visitor:
  - Primary key: first-party visitor id (`myro_vid` cookie or
    `X-Myro-Visitor-Id` header — cross-origin web sends the header because
    CORS `allow_credentials=False`).
  - Fallback key: client IP when no valid visitor id is supplied.

Using the visitor id as the primary key lets two different people on shared
college/office Wi-Fi each get their free try, while a second try from the same
visitor (or same IP when cookies are absent) raises `VisitorLimitError`
(`X-Myro-Error-Code: visitor_limit`), which opens the sign-up door on the
client without clearing the first result.

Stored in Redis when `settings.redis_url` is configured (30-day TTL), with an
in-process fallback for local dev and tests.
"""
from __future__ import annotations

import ipaddress
import logging
import re
import time
import uuid
from typing import Any

from fastapi import HTTPException, Request, Response, status

from app.config import settings

_log = logging.getLogger(__name__)

VISITOR_COOKIE = "myro_vid"
VISITOR_HEADER = "X-Myro-Visitor-Id"
VISITOR_LIMIT_CODE = "visitor_limit"
_TTL_SECONDS = 30 * 24 * 3600
_VALID_ID = re.compile(r"^[A-Za-z0-9_-]{12,64}$")

DOOR_MESSAGES: dict[str, str] = {
    "score": "You've used your free CV score preview. Sign up free to keep going.",
    "rewrite": "You've used your free bullet rewrite. Sign up free to rewrite more lines.",
    "restructure": "You've used your free CV restructure preview. Sign up free to keep improving your CV.",
    "job_search": "You've used your free AI job search. Sign up free to search and save jobs.",
}

# In-process store: (door, kind, ident) -> expires_at_monotonic
_memory_used: dict[tuple[str, str, str], float] = {}
_redis_client: Any = None


class VisitorLimitError(HTTPException):
    """Raised when a visitor asks a public AI door for a second free try."""

    CODE = VISITOR_LIMIT_CODE

    def __init__(self, door: str) -> None:
        self.door = door
        self.message = DOOR_MESSAGES.get(
            door,
            "You've used your free preview here. Sign up free to keep going.",
        )
        super().__init__(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"code": self.CODE, "door": door, "message": self.message},
            headers={"X-Myro-Error-Code": self.CODE},
        )


def _get_redis() -> Any:
    global _redis_client
    url = settings.redis_url.strip()
    if not url:
        return None
    if _redis_client is None:
        try:
            import redis

            _redis_client = redis.Redis.from_url(url, socket_connect_timeout=1, socket_timeout=1)
        except Exception as exc:  # noqa: BLE001 — fail soft to in-memory
            _log.warning("visitor_gate: redis unavailable, using memory: %s", exc)
            return None
    return _redis_client


def _valid_ip(raw: str | None) -> str | None:
    if not raw:
        return None
    candidate = raw.strip()
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def client_ip(request: Request) -> str:
    """Resolve the caller's real IP behind Cloudflare / Railway ingress.

    Prefers `CF-Connecting-IP`, then the RIGHT-MOST proxy-appended entry of
    `X-Forwarded-For` (never the spoofable left-most entry), then `X-Real-IP`,
    then `request.client.host`.
    """
    cf_ip = _valid_ip(request.headers.get("cf-connecting-ip"))
    if cf_ip:
        return cf_ip
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        rightmost = _valid_ip(forwarded.split(",")[-1])
        if rightmost:
            return rightmost
    real_ip = _valid_ip(request.headers.get("x-real-ip"))
    if real_ip:
        return real_ip
    return request.client.host if request.client else "unknown"


def visitor_id_from(request: Request) -> str | None:
    """Read a valid visitor id from the header or first-party cookie, if present."""
    for raw in (
        request.headers.get(VISITOR_HEADER),
        request.cookies.get(VISITOR_COOKIE),
    ):
        val = (raw or "").strip()
        if val and _VALID_ID.match(val):
            return val
    return None


def _key(door: str, request: Request, ip: str) -> tuple[str, str, str]:
    vid = visitor_id_from(request)
    if vid is not None:
        return (door, "vid", vid)
    return (door, "ip", (ip or "unknown").strip())


def _redis_key(key: tuple[str, str, str]) -> str:
    door, kind, ident = key
    return f"visitor_door:{door}:{kind}:{ident}"


def _is_used(key: tuple[str, str, str]) -> bool:
    client = _get_redis()
    if client is not None:
        try:
            return bool(client.exists(_redis_key(key)))
        except Exception as exc:  # noqa: BLE001 — fail soft to in-memory
            _log.warning("visitor_gate: redis read failed: %s", exc)
    exp = _memory_used.get(key)
    if exp is None:
        return False
    if exp <= time.monotonic():
        _memory_used.pop(key, None)
        return False
    return True


def _mark_used(key: tuple[str, str, str]) -> None:
    _memory_used[key] = time.monotonic() + _TTL_SECONDS
    client = _get_redis()
    if client is not None:
        try:
            client.set(_redis_key(key), "1", ex=_TTL_SECONDS)
        except Exception as exc:  # noqa: BLE001 — memory fallback already written
            _log.warning("visitor_gate: redis write failed: %s", exc)


def assert_free_try(door: str, request: Request, ip: str) -> None:
    """Refuse a visitor's second try on `door` before any AI runs."""
    if _is_used(_key(door, request, ip)):
        raise VisitorLimitError(door)


def record_free_try(
    door: str,
    request: Request,
    response: Response | None,
    ip: str,
) -> None:
    """Mark `door` consumed after a result was delivered, and stamp the first-party cookie."""
    existing_vid = visitor_id_from(request)
    if existing_vid is not None:
        _mark_used((door, "vid", existing_vid))
        return
    # No visitor id arrived: consume on IP fallback AND mint a first-party cookie
    # for same-origin callers so subsequent tries carry a stable id too.
    _mark_used((door, "ip", (ip or "unknown").strip()))
    if response is not None:
        new_vid = uuid.uuid4().hex
        _mark_used((door, "vid", new_vid))
        response.set_cookie(
            key=VISITOR_COOKIE,
            value=new_vid,
            max_age=_TTL_SECONDS,
            httponly=False,
            samesite="lax",
            secure=settings.is_production,
            path="/",
        )


def reset() -> None:
    """Clear in-memory visitor state (tests only)."""
    _memory_used.clear()
