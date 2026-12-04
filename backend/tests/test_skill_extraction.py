"""Stage A extraction. Every precision case here is a real prod string."""

from __future__ import annotations

from app.services import skill_gate
from app.services.skill_extraction import (
    ExtractedSkill,
    explain_tags,
    extract_skills,
    merge_zones,
    normalize_skill_label,
    suggest_skills,
)


def _keys(skills: list[ExtractedSkill]) -> list[str]:
    return [s.taxonomy_key for s in skills]


def test_a_job_with_a_real_description_always_yields_skills() -> None:
    # The invariant this module exists for: no job without skills. 6,252 prod
    # jobs had none while averaging 3,572 chars of description.
    found = extract_skills(
        "Senior Data Engineer",
        "Requirements:\nStrong Python and SQL. Experience with Apache Airflow.",
    )
    assert found
    assert "Python (Programming Language)" in _keys(found)


def test_must_have_zone_outranks_body_mentions() -> None:
    found = extract_skills(
        "Data Engineer",
        "About us: we love Tableau here.\n\nRequirements:\nStrong Python.",
    )
    zones = {s.taxonomy_key: s.zone for s in found}
    assert zones.get("Python (Programming Language)") == "must_have"
    assert zones.get("Tableau (Business Intelligence Software)") == "mentioned"


def test_preferred_heading_beats_must_have_on_the_same_line() -> None:
    # "Preferred qualifications" matches both patterns; the weaker claim wins,
    # or every optional block reads as a gate.
    found = extract_skills("Analyst", "Preferred qualifications:\nKnowledge of Tableau.")
    zones = {s.taxonomy_key: s.zone for s in found}
    assert zones.get("Tableau (Business Intelligence Software)") == "preferred"


def test_a_heading_does_not_claim_the_whole_document() -> None:
    # Prod: one "Requirements" line near the top made every skill in the
    # posting a gate. A blank line ends the block.
    body = "Requirements:\nStrong Python.\n\nAbout the team:\nWe use Tableau daily."
    zones = {s.taxonomy_key: s.zone for s in extract_skills("Engineer", body)}
    assert zones.get("Python (Programming Language)") == "must_have"
    assert zones.get("Tableau (Business Intelligence Software)") == "mentioned"


def test_hyphenated_compound_does_not_invent_a_phrase_skill() -> None:
    # Prod string: "flexible work-life support" produced the skill
    # "Life Support" on accounting and QA roles, because dropping the hyphen
    # glues `life` to `support` into a phrase the posting never wrote.
    found = extract_skills(
        "Senior Associate",
        "You'll benefit from inclusive development opportunities, flexible work-life support, paid volunteer days.",
    )
    assert "Life Support" not in _keys(found)


def test_lowercase_common_word_does_not_match_a_parenthesised_skill() -> None:
    # Prod: bare-form matching put "Tracking (Commercial Airline Flight)" and
    # "Scheme (Programming Language)" on a software role. Document frequency
    # cannot separate these — `python` is MORE common than `tracking` — so the
    # bare form is matched case-sensitively.
    found = _keys(
        extract_skills(
            "Software Engineer",
            "You will be tracking delivery progress and designing a scheme to track rollout.",
        )
    )
    assert "Tracking (Commercial Airline Flight)" not in found
    assert "Scheme (Programming Language)" not in found


def test_capitalised_proper_noun_still_matches_its_parenthesised_skill() -> None:
    # The other side of the same rule: case is the signal, so a posting that
    # writes the proper noun must still resolve.
    found = _keys(extract_skills("Engineer", "Requirements:\nWe write Python every day."))
    assert "Python (Programming Language)" in found


def test_longest_skill_claims_the_span() -> None:
    # Prod: "Business Transformation" also produced "Transformation (Genetics)"
    # on consulting roles. A longer name owns its words.
    found = _keys(
        extract_skills("Director", "Requirements:\nLead Change Management Strategy across the portfolio.")
    )
    assert "Change Management Strategy" in found
    assert "Change Management" not in found


def test_limit_applies_per_zone_not_in_total() -> None:
    body = "Requirements:\n" + ", ".join(["Python", "Java", "Tableau", "Salesforce"])
    found = extract_skills("Engineer", body, limit=2)
    assert len([s for s in found if s.zone == "must_have"]) <= 2


def test_empty_text_yields_nothing_rather_than_raising() -> None:
    assert extract_skills("", "") == []


def test_merge_zones_keeps_the_strongest_claim_once() -> None:
    # job_skills is UNIQUE (job_id, skill_id); a duplicate inside one upsert
    # batch is a Postgres error, not a silent dedupe.
    merged = merge_zones(
        [
            ExtractedSkill("Python (Programming Language)", "mentioned", 2, 0.68),
            ExtractedSkill("Python (Programming Language)", "must_have", 4, 0.82),
        ]
    )
    assert len(merged) == 1
    assert merged[0].zone == "must_have"


def test_suggest_skills_keeps_the_extension_preview_shape() -> None:
    preview = suggest_skills("Data Engineer", "Requirements:\nStrong Python.\n\nWe also use Tableau.")
    assert {"primary_skills", "secondary_skills", "emerging_skills"} == set(preview)
    assert all("taxonomy_key" in row and "confidence" in row for row in preview["primary_skills"])


def test_normalize_preserves_technical_tokens_and_hyphens() -> None:
    assert normalize_skill_label("  Node.js / C++  ") == "node.js c++"
    assert normalize_skill_label("E-Commerce") == "e-commerce"


# --- #60, 2026-12-04: the controlled vocabulary per job ---------------------

# Real prod text, Zinnov "Engagement Manager - Services & PE" (job 4314128009).
# The judge said 4.2/5 Apply; the card said 0 of 8 skills, because Stage A kept
# a genetics skill, an SEO tool and "Automotive Manufacturing" and threw away
# Private Equity and Due Diligence.
_ZINNOV_TITLE = "Engagement Manager - Services & PE"
_ZINNOV_TEXT = (
    "With 450+ professionals across 10 global offices, we work across industries including "
    "Digital Services, ER&D, Enterprise Software, Semiconductors, Healthcare, BFSI, Automotive, "
    "Media & Telecom, and Private Equity. Transformation and performance work including "
    "profitability improvement and post-merger integration / 100-day plans. As an Engagement "
    "Manager you will work closely with the Management Team on practice development and project "
    "delivery across the technology domain, TMT, Automotive, Manufacturing, Telecom, Semiconductor "
    "and/or other domains. Qualifications & Experience Bachelor's degree (Engineering) from a "
    "top-tier university with an MBA. Strong communication skills. Plus At Least One Of The "
    "Following Due Diligence. Commercial Due Diligence (CDD), sell-side or buy-side diligence. "
    "Merger Integration. Post-merger integration, 100-day planning, or post-merger improvement. "
    "Implementation / Transformation. Large-scale transformation or implementation programmes. "
    "International experience will be an added advantage."
)


def test_zinnov_keeps_the_deal_skills_and_loses_the_collisions() -> None:
    found = _keys(extract_skills(_ZINNOV_TITLE, _ZINNOV_TEXT, industry="unknown"))
    assert "Private Equity" in found
    assert "Due Diligence" in found
    assert "Transformation (Genetics)" not in found
    assert "International (SEO Software)" not in found
    assert "Automotive Manufacturing" not in found


def test_a_comma_ends_a_phrase() -> None:
    # "TMT, Automotive, Manufacturing, Telecom" is a list of industries; read
    # with the commas erased it was the full name "Automotive Manufacturing".
    found = _keys(extract_skills("Manager", "We serve TMT, Automotive, Manufacturing, Telecom clients."))
    assert "Automotive Manufacturing" not in found


def test_a_taxonomy_name_with_a_comma_still_matches_its_own_text() -> None:
    found = _keys(
        extract_skills("HR Business Partner", "Lead Diversity, Equity, and Inclusion Policy Development for the region.")
    )
    assert "Diversity, Equity, and Inclusion Policy Development" in found


def test_a_slash_is_not_a_boundary() -> None:
    assert "CI/CD" in _keys(extract_skills("Engineer", "We ship through CI/CD pipelines daily."))


def test_normalize_turns_every_boundary_into_one_comma() -> None:
    assert normalize_skill_label("TMT; Automotive | Telecom") == "tmt , automotive , telecom"


def test_a_one_line_posting_still_has_a_requirements_section() -> None:
    # 79% of live descriptions have no line break. Read line by line, one
    # "a plus" anywhere made every skill in the posting optional.
    body = (
        "About us: we build data products. Requirements: Strong Python and SQL. "
        "Experience with Apache Airflow. Knowledge of Tableau is a plus."
    )
    zones = {r.taxonomy_key: r.zone for r in explain_tags("Data Engineer", body)}
    assert zones["Python (Programming Language)"] == "must_have"
    assert zones["Apache Airflow"] == "must_have"
    assert zones["Tableau (Business Intelligence Software)"] == "preferred"


def test_taking_advantage_of_something_is_not_a_preference() -> None:
    body = "By taking advantage of all structured data, we help banks. Requirements: Strong Python."
    zones = {r.taxonomy_key: r.zone for r in explain_tags("Data Engineer", body)}
    assert zones["Python (Programming Language)"] == "must_have"


def test_an_ordinary_word_never_stands_for_a_qualified_skill() -> None:
    receipts = {r.taxonomy_key: r for r in explain_tags("Consultant", "Transformation and performance work.")}
    assert receipts["Transformation (Genetics)"].verdict == "ambiguous_word"


def test_a_proper_noun_bare_form_is_full_evidence() -> None:
    receipts = {r.taxonomy_key: r for r in explain_tags("Data Engineer", "Requirements: Strong Python.")}
    assert receipts["Python (Programming Language)"].matched_as == "bare"
    assert receipts["Python (Programming Language)"].kept


def _gate(monkeypatch) -> None:
    # The live table is Shivam's to approve and edit; these tests hold the rule.
    monkeypatch.setattr(skill_gate, "TABLE_APPROVED_ON", "2026-12-04")
    monkeypatch.setattr(skill_gate, "_industry_l1", lambda: {"BFSI": frozenset({"Finance", "Sales", "Business"})})
    monkeypatch.setattr(
        skill_gate, "_function_l1", lambda: {"Data & Analytics": frozenset({"Information Technology", "Analysis"})}
    )


def test_a_bank_still_hires_engineers(monkeypatch) -> None:
    _gate(monkeypatch)
    # Industry alone would drop Python at BFSI; the title's role brings it.
    found = _keys(
        extract_skills("Data Engineer", "Requirements: Strong Python and SQL.", industry="BFSI")
    )
    assert "Python (Programming Language)" in found


def test_a_skill_outside_the_jobs_domains_is_dropped(monkeypatch) -> None:
    _gate(monkeypatch)
    receipts = {
        r.taxonomy_key: r.verdict
        for r in explain_tags(
            "Relationship Manager",
            "Serve hospital clients. Knowledge of Oncology products helps. Sell Loans and Banking Products.",
            industry="BFSI",
        )
    }
    assert receipts["Oncology"] == "outside_gate"
    assert receipts["Loans"] == "kept"


def test_a_generic_skill_needs_the_title_or_the_requirements() -> None:
    body = "We value clear communication. Requirements: Strong Python."
    receipts = {r.taxonomy_key: r.verdict for r in explain_tags("Data Engineer", body)}
    assert receipts["Communication"] == "generic"

    body = "Requirements: Strong Python and clear communication."
    receipts = {r.taxonomy_key: r.verdict for r in explain_tags("Data Engineer", body)}
    assert receipts["Communication"] == "kept"


def test_a_generic_skill_stands_when_it_is_all_the_job_names() -> None:
    receipts = {r.taxonomy_key: r.verdict for r in explain_tags("Associate", "We value clear communication.")}
    assert receipts["Communication"] == "kept"


def test_evidence_not_name_length_decides_the_cap() -> None:
    # One slot: the skill the title names beats a longer name in the body.
    body = "Requirements: Python. Experience with Microsoft Power Platform."
    found = _keys(extract_skills("Python Developer", body, limit=1))
    assert found == ["Python (Programming Language)"]


def test_extract_skills_is_the_kept_receipts() -> None:
    receipts = explain_tags(_ZINNOV_TITLE, _ZINNOV_TEXT, industry="unknown")
    assert {r.taxonomy_key for r in receipts if r.kept} == set(
        _keys(extract_skills(_ZINNOV_TITLE, _ZINNOV_TEXT, industry="unknown"))
    )
