"""CandidatePool — the seam that decides WHICH jobs reach the brain.

Unions the deterministic selectors so a role-right job reaches the strong-model triage
regardless of how it was found:

  * skill-overlap — ``get_candidate_job_ids_for_skills`` + ``get_top_matches`` scoring
  * the Pile      — ``pile_ids`` from ``matching.pile`` (``title_scan`` + RRF fusion,
    #75 §6.5): the same ordered Pile that `/market`'s drain reads.
"""
from __future__ import annotations

import logging
from typing import Any

from app.services import job_matcher
from app.services.job_eligibility import job_is_eligible

logger = logging.getLogger(__name__)

# A title-matched candidate reserves up to this share of the triage pool, so a large
# overlap set can never starve the role-right jobs the overlap selector missed — the
# whole reason the title selector exists.
TITLE_RESERVE_RATIO = 0.5


def _shape_title_only(meta: dict[str, Any]) -> dict[str, Any]:
    """A title-matched, overlap-poor job as a triage-pool member — the SAME shape a
    ``get_top_matches`` row has, so the brain treats it identically. overlap_score is
    0.0: this job was selected by its title, and the brain (not overlap) judges it."""
    return {
        "job_id": meta["job_id"],
        "title": meta.get("job_title") or "",
        "company": meta.get("company_name"),
        "location": meta.get("location"),
        "location_city": meta.get("location_city"),
        "location_country": meta.get("location_country"),
        "location_mode": meta.get("location_mode"),
        "industry": meta.get("industry"),
        "apply_url": meta.get("apply_url"),
        "description": (meta.get("job_description") or "")[:800],
        **job_matcher.listing_fields(meta),
        "overlap_score": 0.0,
        "matched_skills": [],
        "missing_skills": [],
    }


def merge_triage_pool(
    overlap_jobs: list[dict[str, Any]],
    title_only_metas: list[dict[str, Any]],
    *,
    pool_size: int,
) -> list[dict[str, Any]]:
    """Merge overlap-scored jobs with title-only candidates into one capped pool.

    Title-only candidates not already in the overlap set are guaranteed up to
    ``TITLE_RESERVE_RATIO`` of the pool, so a role-right, overlap-poor job always
    reaches the brain. Overlap jobs (the strongest deterministic signal) fill the rest.
    Dedupe is by job_id — a job selected by BOTH stays as its richer overlap row.
    """
    if pool_size <= 0:
        return []
    have = {j["job_id"] for j in overlap_jobs}
    extras = [
        _shape_title_only(m)
        for m in title_only_metas
        if m.get("job_id") and m["job_id"] not in have
    ]
    if not extras:
        return overlap_jobs[:pool_size]
    reserve = min(len(extras), int(pool_size * TITLE_RESERVE_RATIO))
    overlap_slots = max(0, pool_size - reserve)
    return overlap_jobs[:overlap_slots] + extras[:reserve]


def assemble(
    repo: Any,
    overlap_jobs: list[dict[str, Any]],
    *,
    pile_ids: list[str] | None = None,
    pool_size: int,
    exclude_ids: set[str] | None = None,
    eligibility_profile: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Union the caller's overlap-scored jobs with the Pile (#75 §6.5).

    `pile_ids` comes from `pile.ensure_for_worker`, so Match Run reads the exact
    same fused Pile as `/market`. Fails open if `pile_ids` is empty.
    """
    title_ids = list(pile_ids or [])
    if not title_ids:
        return overlap_jobs[:pool_size]
    have = {j["job_id"] for j in overlap_jobs}
    if exclude_ids:
        have = have | exclude_ids
    title_only_ids = [jid for jid in title_ids if jid not in have]
    title_metas = repo.get_jobs_by_ids(title_only_ids) if title_only_ids else []
    if eligibility_profile is not None:
        title_metas = [job for job in title_metas if job_is_eligible(eligibility_profile, job)]
    return merge_triage_pool(overlap_jobs, title_metas, pool_size=pool_size)
