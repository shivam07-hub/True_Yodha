"""Career Band + seniority boundary tests.

The gates are intentionally pure: feed and Career Ops use the same decision
without allowing an LLM, client filter, or unavailable source field to widen it.
"""
from __future__ import annotations

from app.services import role_function
from app.services.job_eligibility import (
    band_for_function,
    career_band_for_job,
    career_band_for_profile,
    career_bands_for_profile,
    job_is_eligible,
)


def test_product_designer_uses_design_band_over_product_domain() -> None:
    assert career_band_for_job({
        "job_title": "Product Designer",
        "role_domain": "Product Management",
    }) == "design_creative"


def test_policy_researcher_maps_to_research_people_public_impact() -> None:
    assert career_band_for_job({
        "job_title": "Policy Research Associate",
        "role_domain": "Research & Science",
    }) == "research_people_public_impact"


def test_profile_band_derives_from_target_role_titles() -> None:
    assert career_band_for_profile({
        "target_role_titles": ["Public Policy Research Associate"],
    }) == "research_people_public_impact"


def test_a_taxonomy_label_is_not_run_through_job_title_regexes() -> None:
    """A family name is not a job title. The title regexes read
    "Artificial Intelligence and Machine Learning (AI/ML)" as engineering
    because the words "ai" and "machine learning" appear in the label."""
    label = "Artificial Intelligence and Machine Learning (AI/ML)"
    assert career_band_for_job({"job_title": label}) == "engineering_data"
    assert career_bands_for_profile({
        "target_roles": [label],
        "target_role_titles": [label],
        "target_role_title": label,
    }) == []
    assert career_bands_for_profile({
        "target_roles": [label],
        "target_role_titles": ["Policy Research Associate"],
    }) == ["research_people_public_impact"]


def test_entry_level_ma_never_receives_vp_or_business_role() -> None:
    profile = {
        "target_career_band": "research_people_public_impact",
        "target_seniority": "entry",
    }
    assert not job_is_eligible(profile, {
        "job_title": "Vice President, Corporate Strategy",
        "role_domain": "Strategy & Consulting",
        "seniority_level": "executive",
        "min_years_experience": 10,
    })


def test_entry_level_ma_receives_entry_policy_research_role() -> None:
    profile = {
        "target_career_band": "research_people_public_impact",
        "target_seniority": "entry",
    }
    assert job_is_eligible(profile, {
        "job_title": "Graduate Policy Research Associate",
        "role_domain": "Research & Science",
        "seniority_level": "entry",
        "min_years_experience": 0,
    })


def test_cross_band_is_only_admitted_after_explicit_exploration() -> None:
    profile = {
        "target_career_band": "research_people_public_impact",
        "explored_career_bands": ["business_product_operations"],
        "target_seniority": "entry",
    }
    business_job = {
        "job_title": "Graduate Business Analyst",
        "role_domain": "Strategy & Consulting",
        "seniority_level": "entry",
    }
    assert job_is_eligible(profile, business_job)


def test_second_target_role_is_an_explicit_cross_band_request() -> None:
    profile = {
        "target_role_titles": ["Policy Research Associate", "Product Manager"],
        "target_seniority": "entry",
    }
    assert job_is_eligible(profile, {
        "job_title": "Graduate Product Analyst",
        "role_domain": "Product Management",
        "seniority_level": "entry",
    })


def test_a_stated_range_is_not_widened_by_stretch() -> None:
    """Entry is [0, 2]. A posting that asks for 3 years does not overlap it,
    and include_stretch cannot put the next band back in front of that range."""
    profile = {
        "target_career_band": "research_people_public_impact",
        "target_seniority": "entry",
    }
    mid = {
        "job_title": "Policy Researcher",
        "role_domain": "Research & Science",
        "seniority_level": "mid",
        "min_years_experience": 3,
    }
    senior = {
        "job_title": "Senior Policy Researcher",
        "role_domain": "Research & Science",
        "seniority_level": "senior",
        "min_years_experience": 5,
    }
    assert not job_is_eligible(profile, mid)
    assert not job_is_eligible(profile, mid, include_stretch=True)
    assert not job_is_eligible(profile, senior, include_stretch=True)


def test_legacy_any_is_the_open_span_not_the_entry_band() -> None:
    """No readable band is [0, 40], matching candidates_for_user. An executive
    posting is not rejected for sitting above entry, because there is no entry
    to sit above. The career band still holds."""
    profile = {
        "target_career_band": "research_people_public_impact",
        "target_seniority": "any",
    }
    executive = {
        "job_title": "Vice President, Public Policy",
        "role_domain": "Research & Science",
        "seniority_level": "executive",
    }
    entry = {
        "job_title": "Graduate Policy Research Associate",
        "role_domain": "Research & Science",
        "seniority_level": "entry",
    }
    outside = {
        "job_title": "Software Engineer",
        "role_domain": "Software Engineering",
        "seniority_level": "entry",
    }
    assert job_is_eligible(profile, executive)
    assert job_is_eligible(profile, entry)
    assert not job_is_eligible(profile, outside)


# One title reader (#60): a Career Band is the band of the title's role function.

def test_every_function_has_a_career_band() -> None:
    # A Career Band is the band of the function; a function without one would
    # put its jobs in no one's feed.
    for function in role_function.FUNCTIONS:
        assert band_for_function(function), function


def test_a_job_with_no_stored_band_takes_its_titles_band() -> None:
    assert career_band_for_job({"job_title": "Graphic Designer"}) == "design_creative"
    assert career_band_for_job({"job_title": "Branch Relationship Officer"}) == "business_product_operations"
    assert career_band_for_job({"job_title": "Public Policy Analyst"}) == "research_people_public_impact"
