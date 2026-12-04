"""Posting Sections: which parts of a posting are about the job. Text in, kinds out.

Every case is a real prod string (2026-12-04/05) or the template it came from.
"""

from __future__ import annotations

from app.services.posting_sections import read_posting


def _kinds(text: str) -> list[tuple[str, str]]:
    return [(section.kind, section.text) for section in read_posting(text)]


def _kind_of(text: str, fragment: str) -> str:
    return next(section.kind for section in read_posting(text) if fragment in section.text)


# Accenture's flattened template: the heading runs straight on from the text
# before it, and "What would you do?" is not written in Title Case.
_ACCENTURE = (
    "Skill required: Content Moderation Designation: Trust & Safety Analyst Qualifications: Any "
    "Graduation Language - Ability: Marwari - Elementary About Accenture Accenture is a global "
    "professional services company with leading capabilities in digital, cloud and security.Combining "
    "unmatched experience, we offer Strategy and Consulting, Technology and Operations services. "
    "What would you do? You will review content using Python."
)


def test_an_about_heading_run_into_the_text_is_still_the_employers() -> None:
    assert _kind_of(_ACCENTURE, "About Accenture") == "company"
    assert _kind_of(_ACCENTURE, "we offer Strategy and Consulting") == "company"


def test_the_employers_claim_ends_at_the_role_heading_in_any_case() -> None:
    assert _kind_of(_ACCENTURE, "What would you do") == "role"
    assert _kind_of(_ACCENTURE, "You will review content using Python") == "role"


def test_a_sentence_to_the_candidate_ends_the_employers_claim() -> None:
    text = "About Us\nWe build payments. We serve banks.\nYou will own our Kafka pipelines."
    assert _kind_of(text, "You will own") == "role"


def test_an_id_line_is_not_text() -> None:
    # "Requisition" was a skill on 514 of 8,699 sampled jobs, every one from this.
    text = "Requisition Id 1755790 Build models in Python. Job ID: R-12345"
    joined = " ".join(section.text for section in read_posting(text))
    assert "Requisition" not in joined
    assert "R-12345" not in joined
    assert "Build models in Python" in joined


def test_an_equal_opportunity_line_is_the_employers_wherever_it_sits() -> None:
    text = "Requirements: Strong SQL. We consider applicants without regard to disability."
    assert _kind_of(text, "without regard to") == "company"
    assert _kind_of(text, "Strong SQL") == "requirements"


def test_the_employer_describing_itself_is_the_employers() -> None:
    for sentence in (
        "Zinnov is a global management consulting firm that helps organizations.",
        "As a global leader in assurance, tax, transaction and consulting services, we build trust.",
        "We're a fintech company building payments for India.",
        "Founded in 2010, Groww serves 10 million investors.",
    ):
        assert _kinds(sentence)[0][0] == "company", sentence


def test_the_roles_own_voice_is_not_the_employers() -> None:
    for sentence in (
        "We are looking for a Data Engineer to join our platform company.",
        "The Data Engineer is a key member of our platform team.",
        "You will build our lending platform.",
    ):
        assert _kinds(sentence)[0][0] == "role", sentence


def test_work_that_names_a_heading_word_is_not_a_heading() -> None:
    assert _kinds("Lead Diversity, Equity, and Inclusion Policy Development.")[0][0] == "role"


def test_a_one_line_posting_keeps_its_requirements_and_preferences() -> None:
    text = "About the team: we build data products. Requirements: Strong Python. Tableau is a plus."
    assert _kind_of(text, "we build data products") == "role"
    assert _kind_of(text, "Strong Python") == "requirements"
    assert _kind_of(text, "Tableau is a plus") == "preferred"


def test_preferred_qualifications_is_optional_not_a_gate() -> None:
    assert _kind_of("Preferred qualifications:\nKnowledge of Tableau.", "Tableau") == "preferred"


def test_a_blank_line_ends_a_heading_claim() -> None:
    text = "Requirements:\nStrong Python.\n\nAbout the team:\nWe use Tableau daily."
    assert _kind_of(text, "Tableau") == "role"


def test_taking_advantage_of_something_is_not_a_preference() -> None:
    assert _kinds("By taking advantage of structured data, we help banks.")[0][0] != "preferred"
