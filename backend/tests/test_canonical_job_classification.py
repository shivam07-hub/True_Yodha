"""Interface proofs for the Canonical Job Classification seam (2026-12-13).

Stage A deterministically derives `role_function` from each job title and
`settle_skill_floor_claims` atomically stamps both `jobs.role_function` and its
canonical `jobs.career_band` (`career_band_for_role_function`). Legacy LLM
`role_domain` is retired from disagreement alerting.
"""

from __future__ import annotations

import pytest

from app.services import job_eligibility, label_disagreements, role_function

NOTICE_CAUSE_KEY = "disagreement:role_domain"
NOTICE_CAUSE_KEY = "disagreement:career_band"
NOTICE_CAUSE_KEY = "disagreement:career_band_unstored"


def test_every_deterministic_role_function_maps_to_a_canonical_career_band() -> None:
    """No Stage A role_function may ever leave jobs.career_band unmapped."""
    assert len(role_function.FUNCTIONS) == 17
    for fn in role_function.FUNCTIONS:
        band = job_eligibility.band_for_function(fn)
        assert band in job_eligibility.CAREER_BANDS, f"unmapped role_function: {fn}"


@pytest.mark.parametrize(
    ("title", "expected_fn", "expected_band"),
    [
        ("Senior Software Engineer", "Software Engineering", "engineering_data"),
        ("Data Scientist", "Data & Analytics", "engineering_data"),
        ("Product Designer", "Design & Creative", "design_creative"),
        ("Product Manager", "Product Management", "business_product_operations"),
        ("HR Business Partner", "HR & People", "research_people_public_impact"),
        ("Risk & Compliance Analyst", "Risk & Compliance", "business_product_operations"),
    ],
)
def test_canonical_band_matches_between_stamped_column_and_title_derivation(
    title: str, expected_fn: str, expected_band: str
) -> None:
    fn = role_function.for_title(title)
    assert fn == expected_fn
    canonical_band = job_eligibility.band_for_function(fn)
    assert canonical_band == expected_band
    assert job_eligibility.career_band_for_job({"job_title": title}) == expected_band
    assert (
        job_eligibility.career_band_for_job({"job_title": title, "career_band": canonical_band})
        == expected_band
    )


def test_legacy_role_domain_is_retired_from_disagreement_alerting() -> None:
    assert "role_domain" not in label_disagreements.FACTS
    found = label_disagreements.count(
        [
            {
                "role_function": "Software Engineering",
                "career_band": "engineering_data",
                "role_domain": "Finance",
                "industry_unknown": False,
                "jobs": 500,
            }
        ]
    )
    assert set(found) == {"career_band", "career_band_unstored", "industry"}
    assert found["career_band"].disagreeing == 0
    assert found["career_band_unstored"].disagreeing == 0
    assert found["industry"].disagreeing == 0
