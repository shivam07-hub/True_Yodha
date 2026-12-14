"""User-scoped ActiveWork ledger — makes every Background Job visible in the top strip.

Whenever a user-initiated Background Job runs on a Work Lane (`background.dispatch`),
`track(user_id, job_type)` records it in Redis (with a 15-min TTL backstop against
SIGKILL) or in-process memory locally, and removes it on exit. `list_for_user`
merges those active entries with any live `JobRefresh` ticket (`progress_done`,
`progress_total`, latest `revealed` role) in <2ms with zero Postgres queries.
"""
from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from app.config import settings

_log = logging.getLogger(__name__)

_ENTRY_TTL_SECONDS = 15 * 60

# job_type -> (kind, title, detail, href)
USER_VISIBLE_JOBS: dict[str, tuple[str, str, str, str]] = {
    "cv_upload_analysis": (
        "cv_upload",
        "Reading your CV",
        "Extracting skills and experience",
        "/cv",
    ),
    "cv_structured_enrich": (
        "cv_structure",
        "Structuring your CV",
        "Formatting sections and bullets for Tailor",
        "/cv",
    ),
    "provisional_baseline_score": (
        "score",
        "Calculating your Myro Score",
        "Benchmarking your skills against live openings",
        "/market",
    ),
    "onboarding_target_refresh": (
        "direction",
        "Preparing your role pile",
        "Matching live verified titles to your direction",
        "/market",
    ),
    "job_refresh": (
        "job_refresh",
        "Running Myro Search",
        "Evaluating live roles against your CV",
        "/market",
    ),
    "feed_warm": (
        "feed_warm",
        "Evaluating next roles",
        "Scoring additional openings from your pile",
        "/market",
    ),
    "job_brain_eval": (
        "job_eval",
        "Checking role fit",
        "Evaluating this opening against your CV",
        "/market",
    ),
    "draft_title_filter": (
        "title_filter",
        "Tuning your role filter",
        "Scanning live titles for your direction",
        "/market",
    ),
    "story_ingest": (
        "story_ingest",
        "Indexing your CV stories",
        "Preparing achievements for Tailor & Prep",
        "/cv",
    ),
    "certificate_to_cv": (
        "certificate",
        "Adding certificate to CV",
        "Extracting verified skills",
        "/cv",
    ),
    "skill_retag": (
        "skill_retag",
        "Updating CV skill levels",
        "Re-scoring edited bullets",
        "/cv",
    ),
}

_local_lock = threading.Lock()
# user_id -> {token -> entry_dict}
_local_entries: dict[str, dict[str, dict[str, Any]]] = {}
_redis_client: Any = None
_redis_url_cached: str = ""


def _get_redis() -> Any:
    global _redis_client, _redis_url_cached
    url = settings.redis_url.strip()
    if not url:
        return None
    if _redis_client is None or _redis_url_cached != url:
        try:
            from redis import Redis

            _redis_client = Redis.from_url(
                url,
                decode_responses=True,
                socket_connect_timeout=0.3,
                socket_timeout=0.3,
            )
            _redis_url_cached = url
        except Exception as exc:  # noqa: BLE001 — fail soft to local memory
            _log.debug("active_work: redis unavailable: %s", exc)
            return None
    return _redis_client


def _hash_key(user_id: str) -> str:
    return f"active_work:user:{user_id}"


@contextmanager
def track(user_id: str | None, job_type: str) -> Iterator[None]:
    """Record a running user-visible Background Job until it finishes."""
    spec = USER_VISIBLE_JOBS.get(job_type)
    uid = (str(user_id) if user_id else "").strip()
    if not uid or spec is None:
        yield
        return

    kind, title, detail, href = spec
    token = f"{job_type}:{uuid.uuid4().hex[:10]}"
    now = time.time()
    entry: dict[str, Any] = {
        "id": token,
        "job_type": job_type,
        "kind": kind,
        "title": title,
        "detail": detail,
        "href": href,
        "started_at": now,
    }
    conn = _get_redis()
    if conn is not None:
        try:
            hkey = _hash_key(uid)
            conn.hset(hkey, token, json.dumps(entry))
            conn.expire(hkey, _ENTRY_TTL_SECONDS)
        except Exception:
            pass
    with _local_lock:
        _local_entries.setdefault(uid, {})[token] = entry

    try:
        yield
    finally:
        if conn is not None:
            try:
                conn.hdel(_hash_key(uid), token)
            except Exception:
                pass
        with _local_lock:
            bucket = _local_entries.get(uid)
            if bucket is not None:
                bucket.pop(token, None)
                if not bucket:
                    _local_entries.pop(uid, None)


def _format_revealed_tail(revealed: list[dict[str, Any]]) -> str | None:
    for item in reversed(revealed or []):
        if not isinstance(item, dict):
            continue
        parts = [
            str(item.get("company") or "").strip(),
            str(item.get("title") or "").strip(),
        ]
        joined = " · ".join(p for p in parts if p)
        if joined:
            return joined
    return None


def list_for_user(user_id: str) -> list[dict[str, Any]]:
    """Return active background work items for `user_id` (0 Postgres queries)."""
    uid = (user_id or "").strip()
    if not uid:
        return []

    now = time.time()
    by_kind: dict[str, dict[str, Any]] = {}

    conn = _get_redis()
    raw_entries: list[dict[str, Any]] = []
    if conn is not None:
        try:
            hmap = conn.hgetall(_hash_key(uid)) or {}
            for field_key, raw_json in hmap.items():
                try:
                    parsed = json.loads(raw_json)
                except Exception:
                    continue
                if now - float(parsed.get("started_at") or 0) > _ENTRY_TTL_SECONDS:
                    try:
                        conn.hdel(_hash_key(uid), field_key)
                    except Exception:
                        pass
                    continue
                raw_entries.append(parsed)
        except Exception:
            raw_entries = []

    if not raw_entries:
        with _local_lock:
            bucket = dict(_local_entries.get(uid) or {})
        for tok, entry in bucket.items():
            if now - float(entry.get("started_at") or 0) > _ENTRY_TTL_SECONDS:
                with _local_lock:
                    (_local_entries.get(uid) or {}).pop(tok, None)
                continue
            raw_entries.append(dict(entry))

    for entry in raw_entries:
        kind = str(entry.get("kind") or entry.get("job_type") or "")
        if kind and kind not in by_kind:
            by_kind[kind] = {
                "kind": kind,
                "job_type": str(entry.get("job_type") or ""),
                "title": str(entry.get("title") or "Working for you"),
                "detail": str(entry.get("detail") or ""),
                "href": str(entry.get("href") or "/market"),
                "done": None,
                "total": None,
                "latest": None,
                "ticket_id": None,
            }

    # Merge live JobRefresh progress (covers both queued and per-job computing reveals).
    from app.services.job_refresh._dispatch import read_live_state

    live_refresh = read_live_state(uid)
    if live_refresh is not None:
        latest = _format_revealed_tail(live_refresh.revealed)
        by_kind["job_refresh"] = {
            "kind": "job_refresh",
            "job_type": "job_refresh",
            "title": (
                "Queued for Myro Search"
                if live_refresh.state == "queued"
                else "Running Myro Search"
            ),
            "detail": live_refresh.progress_label or "Evaluating roles against your CV",
            "href": "/market",
            "done": live_refresh.progress_done,
            "total": live_refresh.progress_total,
            "latest": latest,
            "ticket_id": live_refresh.ticket_id,
        }

    # Priority order: Myro Search -> CV upload/structure -> single-job eval -> others
    priority = {
        "job_refresh": 0,
        "cv_upload": 1,
        "cv_structure": 2,
        "job_eval": 3,
        "feed_warm": 4,
        "direction": 5,
        "score": 6,
        "title_filter": 7,
        "story_ingest": 8,
    }
    items = list(by_kind.values())
    items.sort(key=lambda item: priority.get(str(item["kind"]), 99))
    return items


def clear_local() -> None:
    with _local_lock:
        _local_entries.clear()
