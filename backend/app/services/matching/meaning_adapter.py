"""Swappable Meaning Adapter seam for the Pile (#75 §6.4, T3).

Two adapters behind one small protocol so the Pile never knows which model
embedded the jobs or where the query vector came from:

1. `AnchorCentroidAdapter` (default in production/workers):
   Computes a normalized centroid inside Postgres (`public.meaning_rank_from_anchors`)
   from the `nomic-embed-text-v1.5` vectors of the top live title-matching jobs
   in `private.job_embeddings`, then ranks every vectorized candidate in the
   Title Scan against that centroid. Zero external API cost, zero label leakage,
   works 24/7 on Railway in the exact same vector space as `private.job_embeddings`.
2. `NomicQueryAdapter` (laptop LM Studio `nomic-embed-text-v1.5` or precomputed
   query vector):
   Embeds the direction query (`search_query: ...`) through LM Studio when
   configured and calls `public.meaning_rank_candidates`. A future hosted model
   adapter drops in behind the exact same `MeaningAdapter` protocol without
   touching `pile.py`.

Both adapters are fail-soft: if vectors or the embedding endpoint are
unavailable, they return `{}` so the Pile degrades cleanly to Title Rank alone.
"""
from __future__ import annotations

import logging
import os
from typing import Any, Protocol

from app.services import direction
from app.services.matching.pile import TitleScanHit

logger = logging.getLogger(__name__)

#: How many top title-matching jobs form the direction anchor centroid.
DEFAULT_ANCHOR_COUNT = 25

#: Batch size for RPC calls so large candidate pools never blow URL/payload limits.
_CANDIDATE_CHUNK = 2500


class MeaningAdapter(Protocol):
    name: str

    def rank_candidates(
        self,
        db: Any,
        profile: dict[str, Any],
        hits: list[TitleScanHit],
        *,
        anchor_ids: list[str] | None = None,
    ) -> dict[str, int]:
        """Return `{job_id: 1-based meaning_rank}` for vectorized hits, or `{}`."""
        ...


def build_direction_query_text(profile: dict[str, Any]) -> str:
    """Query text matching the scraper's `nomic-embed-text-v1.5` query prefix."""
    aim = direction.of(profile)
    parts: list[str] = []
    if aim.titles:
        parts.append("Target roles: " + ", ".join(aim.titles))
    elif aim.families:
        parts.append("Target roles: " + ", ".join(aim.families))
    if aim.level:
        parts.append(f"Seniority: {aim.level}")
    known = [str(f).strip() for f in (profile.get("known_facts") or []) if str(f).strip()][:5]
    if known:
        parts.append("Goals: " + "; ".join(known))
    body = ". ".join(parts).strip()
    return f"search_query: {body}" if body else ""


def _rows_to_ranks(rows: list[dict[str, Any]]) -> dict[str, int]:
    """Convert `(job_id, similarity)` rows from one or more chunks into dense 1-based ranks."""
    scored: dict[str, float] = {}
    for row in rows:
        jid = str(row.get("job_id") or "")
        if not jid:
            continue
        try:
            sim = float(row.get("similarity"))
        except (TypeError, ValueError):
            continue
        if jid not in scored or sim > scored[jid]:
            scored[jid] = sim
    ordered = sorted(scored.items(), key=lambda kv: (-kv[1], kv[0]))
    return {jid: idx for idx, (jid, _sim) in enumerate(ordered, start=1)}


class AnchorCentroidAdapter:
    """Default adapter: ranks candidates against the centroid of top title anchors
    directly inside Postgres (`public.meaning_rank_from_anchors`)."""

    name = "anchor_centroid"

    def __init__(self, *, anchor_count: int = DEFAULT_ANCHOR_COUNT) -> None:
        self._anchor_count = max(1, int(anchor_count))

    def rank_candidates(
        self,
        db: Any,
        profile: dict[str, Any],  # noqa: ARG002
        hits: list[TitleScanHit],
        *,
        anchor_ids: list[str] | None = None,
    ) -> dict[str, int]:
        if not hits:
            return {}
        anchors = (
            [str(a) for a in anchor_ids if a][: self._anchor_count]
            if anchor_ids is not None
            else [h.job_id for h in hits if h.has_jd][: self._anchor_count] or [h.job_id for h in hits[: self._anchor_count]]
        )
        if not anchors:
            return {}
        cand_ids = [h.job_id for h in hits]
        all_rows: list[dict[str, Any]] = []
        try:
            for start in range(0, len(cand_ids), _CANDIDATE_CHUNK):
                chunk = cand_ids[start : start + _CANDIDATE_CHUNK]
                rows = (
                    db.rpc(
                        "meaning_rank_from_anchors",
                        {"p_anchor_job_ids": anchors, "p_candidate_job_ids": chunk},
                    )
                    .execute()
                    .data
                    or []
                )
                all_rows.extend(rows)
        except Exception as exc:  # noqa: BLE001 — fail-soft to title rank alone
            logger.warning("metric pile.meaning_adapter_failed adapter=%s reason=%s", self.name, exc.__class__.__name__)
            return {}
        return _rows_to_ranks(all_rows)


class NomicQueryAdapter:
    """Adapter for an explicit `nomic-embed-text-v1.5` query vector (from LM Studio
    on the laptop or a precomputed vector). Fails soft to `{}` when unreachable."""

    name = "nomic_query"

    def __init__(
        self,
        *,
        base_url: str | None = None,
        model: str = "text-embedding-nomic-embed-text-v1.5",
        query_vector: list[float] | None = None,
        timeout_seconds: float = 5.0,
    ) -> None:
        self._base_url = (base_url or os.getenv("LM_STUDIO_EMBED_URL") or "").strip().rstrip("/")
        self._model = model
        self._query_vector = query_vector
        self._timeout = timeout_seconds

    def _embed_query(self, text: str) -> list[float] | None:
        if self._query_vector is not None:
            return self._query_vector
        if not self._base_url or not text:
            return None
        try:
            import httpx

            resp = httpx.post(
                f"{self._base_url}/embeddings",
                json={"model": self._model, "input": text},
                timeout=self._timeout,
            )
            resp.raise_for_status()
            data = resp.json().get("data") or []
            vec = data[0].get("embedding") if data else None
            if isinstance(vec, list) and len(vec) == 768:
                return [float(x) for x in vec]
        except Exception as exc:  # noqa: BLE001 — laptop endpoint optional
            logger.warning("metric pile.nomic_embed_unavailable reason=%s", exc.__class__.__name__)
        return None

    def rank_candidates(
        self,
        db: Any,
        profile: dict[str, Any],
        hits: list[TitleScanHit],
        *,
        anchor_ids: list[str] | None = None,  # noqa: ARG002
    ) -> dict[str, int]:
        if not hits:
            return {}
        vec = self._embed_query(build_direction_query_text(profile))
        if not vec:
            return {}
        literal = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
        cand_ids = [h.job_id for h in hits]
        all_rows: list[dict[str, Any]] = []
        try:
            for start in range(0, len(cand_ids), _CANDIDATE_CHUNK):
                chunk = cand_ids[start : start + _CANDIDATE_CHUNK]
                rows = (
                    db.rpc(
                        "meaning_rank_candidates",
                        {"p_query_embedding": literal, "p_job_ids": chunk},
                    )
                    .execute()
                    .data
                    or []
                )
                all_rows.extend(rows)
        except Exception as exc:  # noqa: BLE001 — fail-soft to title rank alone
            logger.warning("metric pile.meaning_adapter_failed adapter=%s reason=%s", self.name, exc.__class__.__name__)
            return {}
        return _rows_to_ranks(all_rows)


def default_adapter() -> MeaningAdapter:
    """Return the active production MeaningAdapter."""
    if os.getenv("LM_STUDIO_EMBED_URL"):
        return NomicQueryAdapter()
    return AnchorCentroidAdapter()
