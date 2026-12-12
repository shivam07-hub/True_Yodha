"""Reciprocal-rank fusion for the Pile (#75 T3, Decision 5).

Pure function of two ranks — Title rank and Meaning rank — so the order is
100% deterministic, unit-testable on fixture corpora, and replayable against
stored verdicts (`scripts/pile_order_replay.py`).

Decision 5 (signed off 2026-12-13):
- Reciprocal-rank fusion of title rank and meaning rank (`k = 60` default).
- A job with no meaning vector takes its title rank alone (scaled onto the
  same weight budget when `NO_VECTOR_TITLE_SCALE` is used, or raw title RRF;
  the T3 replay proves which setting wins on 10+ real directions).
- Ties: a real description (`has_jd`), then freshness (`last_verified_live_at`),
  then `job_id` ascending.
- Only `k` and the weights may be tuned by replay; nothing else may change.
"""
from __future__ import annotations

from dataclasses import dataclass

from app.services.matching.pile import TitleScanHit

#: RRF smoothing constant tuned by T3 replay across 15 real directions (Decision 5).
FUSION_K = 100

#: Relative weights tuned by T3 replay across 15 real directions (Decision 5).
TITLE_WEIGHT = 1.0
MEANING_WEIGHT = 1.5

#: Unvectorized jobs take their title rank alone (`title_weight / (k + title_rank)`),
#: never artificially doubled onto the combined weight budget (proven by T3 replay).
SCALE_UNVECTORIZED = False


@dataclass(frozen=True)
class FusedHit:
    job_id: str
    company_name: str
    title_rank: int
    meaning_rank: int | None
    fused_score: float
    has_jd: bool
    last_verified_live_at: str | None


def fuse_ranks(
    hits: list[TitleScanHit],
    meaning_ranks: dict[str, int],
    *,
    k: int = FUSION_K,
    title_weight: float = TITLE_WEIGHT,
    meaning_weight: float = MEANING_WEIGHT,
    scale_unvectorized: bool = SCALE_UNVECTORIZED,
) -> list[FusedHit]:
    """Fuse Title rank and Meaning rank via Reciprocal-Rank Fusion.

    - Vectorized hit (`job_id in meaning_ranks`):
      `title_weight / (k + title_rank) + meaning_weight / (k + meaning_rank)`
    - Non-vectorized hit (`job_id not in meaning_ranks`):
      takes its title rank alone. With `scale_unvectorized=True`, it receives
      `(title_weight + meaning_weight) / (k + title_rank)` so a strong
      title-only or unembedded Workday role stays competitive at its title
      rank while real-description vectorized ties still win via `has_jd`.
    - Ties break on: real description (`has_jd`), then freshness
      (`last_verified_live_at` desc), then `job_id` asc.
    """
    if not hits:
        return []

    fused: list[FusedHit] = []
    total_w = float(title_weight) + float(meaning_weight)
    for idx, hit in enumerate(hits, start=1):
        t_rank = hit.title_rank if hit.title_rank > 0 else idx
        m_rank = meaning_ranks.get(hit.job_id)
        if m_rank is not None and m_rank > 0:
            score = (float(title_weight) / (k + t_rank)) + (float(meaning_weight) / (k + m_rank))
        else:
            w = total_w if scale_unvectorized else float(title_weight)
            score = w / (k + t_rank)
        fused.append(
            FusedHit(
                job_id=hit.job_id,
                company_name=hit.company_name,
                title_rank=t_rank,
                meaning_rank=m_rank if (m_rank is not None and m_rank > 0) else None,
                fused_score=score,
                has_jd=hit.has_jd,
                last_verified_live_at=hit.last_verified_live_at,
            )
        )

    # Timsort stability: pre-sort by job_id asc for deterministic full-tie order.
    fused.sort(key=lambda item: item.job_id)
    fused.sort(
        key=lambda item: (
            round(item.fused_score, 12),
            1 if item.has_jd else 0,
            item.last_verified_live_at or "",
        ),
        reverse=True,
    )
    return fused


# ── Replay evaluation metrics (pure, shared by replay harness and tests) ─────


def precision_at_k(ordered_ids: list[str], judged_good: set[str], judged_all: set[str], k: int) -> float | None:
    """Share of the first `k` JUDGED roles in `ordered_ids` that clear 3.5."""
    judged_in_order = [jid for jid in ordered_ids if jid in judged_all][:k]
    if not judged_in_order:
        return None
    hits = sum(1 for jid in judged_in_order if jid in judged_good)
    return hits / len(judged_in_order)


def recall_at_k(ordered_ids: list[str], judged_good: set[str], k: int) -> float | None:
    """Share of known 3.5+ roles that land inside the first `k` positions of `ordered_ids`."""
    if not judged_good:
        return None
    top_k = set(ordered_ids[:k])
    hits = sum(1 for jid in judged_good if jid in top_k)
    return hits / len(judged_good)
