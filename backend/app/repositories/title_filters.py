"""Persistence for per-direction Title Filters (`public.direction_title_filters`).

One row per `(user_id, track_key)` where `track_key = coalesce(track_id, 0)`.
Track 1 (the profile direction) carries `track_id IS NULL` (`track_key = 0`);
additional searches (`job_tracks`) carry their `track_id`.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from supabase import Client


class TitleFiltersRepository:
    def __init__(self, db: Client) -> None:
        self._db = db

    def get(self, user_id: str, *, track_id: int | None = None) -> dict[str, Any] | None:
        track_key = int(track_id) if track_id is not None else 0
        rows = (
            self._db.table("direction_title_filters")
            .select(
                "user_id, track_id, track_key, direction_hash, "
                "positive, negative, seniority_boost, source, model, updated_at"
            )
            .eq("user_id", user_id)
            .eq("track_key", track_key)
            .limit(1)
            .execute()
        ).data or []
        return rows[0] if rows else None

    def upsert(
        self,
        user_id: str,
        *,
        direction_hash: str,
        positive: list[str],
        negative: list[str],
        seniority_boost: list[str],
        source: str,
        model: str | None = None,
        track_id: int | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "user_id": user_id,
            "track_id": track_id,
            "direction_hash": direction_hash,
            "positive": list(positive),
            "negative": list(negative),
            "seniority_boost": list(seniority_boost),
            "source": source,
            "model": model,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        result = (
            self._db.table("direction_title_filters")
            .upsert(payload, on_conflict="user_id,track_key")
            .execute()
        )
        rows = result.data or []
        return rows[0] if rows else payload

    def saved_job_titles(self, user_id: str, *, limit: int = 20) -> list[str]:
        """Recent saved-job titles for Decision 4 (AI draft examples only;
        never raw search words)."""
        apps = (
            self._db.table("job_applications")
            .select("job_id")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        ).data or []
        ids = [str(r["job_id"]) for r in apps if r.get("job_id")]
        if not ids:
            return []
        jobs = (
            self._db.table("jobs")
            .select("job_id, job_title")
            .in_("job_id", ids)
            .execute()
        ).data or []
        by_id = {str(r["job_id"]): str(r.get("job_title") or "").strip() for r in jobs}
        seen: set[str] = set()
        out: list[str] = []
        for job_id in ids:
            title = by_id.get(job_id, "")
            key = title.casefold()
            if title and key not in seen:
                seen.add(key)
                out.append(title)
        return out
