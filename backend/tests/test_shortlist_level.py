"""A shortlisted job carries the level its listing states.

ARCHITECTURE_JUDGE_CRITERIA §1 (2026-12-18): `seniority_compatibility` read
`unknown` on 86% of verdicts while 78% of the judged jobs carried a
`seniority_level`. The three shapers that turn a `jobs` row into the job the
judge and the credibility gate read dropped the level and the stated years, so
`seniority_for_job` saw nothing.
"""
from __future__ import annotations

from typing import Any

from app.services import job_matcher
from app.services.match_credibility import evaluate_credibility
from app.services.matching import candidate_pool, on_demand

_META: dict[str, Any] = {
    "job_id": "j1",
    "job_title": "Strategy Manager",
    "company_name": "Co",
    "job_description": "Lead the strategy office.",
    "seniority_level": "Senior",
    "min_years_experience": 6,
    "max_years_experience": 10,
}


def _carries_level(job: dict[str, Any]) -> None:
    assert job["seniority_level"] == "Senior"
    assert job["min_years_experience"] == 6
    assert job["max_years_experience"] == 10
    assert job["description_full"] == "Lead the strategy office."


def test_the_on_demand_shaper_carries_the_listings_level() -> None:
    _carries_level(on_demand._shape_single_job(_META, [], {}))


def test_the_title_pool_shaper_carries_the_listings_level() -> None:
    pool = candidate_pool.merge_triage_pool([], [_META], pool_size=5)
    _carries_level(pool[0])


def test_the_overlap_shortlist_carries_the_listings_level() -> None:
    skills = [{"job_id": "j1", "is_primary": True, "skills": {"taxonomy_key": key}} for key in ("a", "b", "c")]
    rows = job_matcher.get_top_matches(skills, {"a": 3, "b": 3, "c": 3}, lambda _ids: [_META], top_n=5)
    assert rows, "the fixture job should clear the overlap floor"
    _carries_level(rows[0])


def test_credibility_grades_a_shaped_job_at_level_instead_of_unknown() -> None:
    profile = {"target_seniority": "senior"}
    shaped = on_demand._shape_single_job(_META, [], {})
    # No verdict yet, so the F3 deferral to the brain cannot paper over it.
    credibility = evaluate_credibility(profile, shaped, None, None)
    assert credibility.seniority_compatibility == "compatible"
