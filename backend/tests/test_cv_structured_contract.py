import json
from pathlib import Path

import pytest
from fastapi import HTTPException

from app.repositories.cv import CVVersionsRepository
from app.routers.cv.structured import CVStructuredResponse
from app.services import cv_parser, cv_section_order
from app.services.cv_structured_shape import (
    _CONTENT_SECTIONS,
    CONTRACT_KEYS,
    OPTIONAL_ADDITIVE_DEFAULTS,
    StructuredWriteRejected,
    prepare_structured_for_write,
)

SHARED_CONTRACT = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend" / "lib" / "cv" / "structured-contract.json")
    .read_text(encoding="utf-8")
)


def _minimal_payload() -> dict:
    return {
        "summary": None,
        "education": [],
        "experience": [],
        "projects": [],
        "skills_line": None,
        "certs": [],
    }


def test_legacy_structured_payload_gets_empty_contact_block() -> None:
    structured = CVStructuredResponse(**_minimal_payload())

    assert structured.contact.model_dump() == {
        "name": "",
        "title": "",
        "email": "",
        "phone": "",
        "location": "",
        "linkedin": "",
    }


def test_contact_round_trips_independently_of_account_profile() -> None:
    structured = CVStructuredResponse(
        **_minimal_payload(),
        contact={
            "name": "Ada Lovelace",
            "title": "Engineer",
            "email": "cv@example.com",
            "phone": "+44 20 0000 0000",
            "location": "London",
            "linkedin": "linkedin.com/in/ada",
        },
    )

    assert structured.model_dump()["contact"]["email"] == "cv@example.com"


# ── The contact-only row (2026-04-18 → 05-01, 6 users) ───────────────────────
# `scripts/repair_cv_contact.py` filled `contact` on rows whose `cv_structured`
# was NULL, producing `{"contact": {...}}`. NULL was a self-healing state; the
# 1-key dict was truthy, so the rebuild was skipped and the payload went into a
# 7-field response model. Every CV page load and every download 500'd, for a
# week, with `body_text` intact in the same row.


def test_partial_row_normalizes_instead_of_exploding() -> None:
    """The exact production payload must produce a renderable response, not a 500."""
    poisoned = {"contact": {"name": "ANURAAG KUMAR", "phone": "9…49125", "location": ""}}

    normalized = cv_parser.normalize_structured(poisoned)

    CVStructuredResponse(**normalized)  # would raise 6 validation errors unnormalized
    assert normalized["contact"]["name"] == "ANURAAG KUMAR"
    assert normalized["education"] == []
    assert normalized["summary"] is None


def test_contact_only_row_is_not_content_so_the_rebuild_runs() -> None:
    """`has_content` is the gate that `if structured:` should always have been."""
    assert cv_parser.has_content({"contact": {"name": "ANURAAG KUMAR"}}) is False
    assert cv_parser.has_content(cv_parser.normalize_structured({})) is False
    assert cv_parser.has_content(None) is False
    assert cv_parser.has_content({**_minimal_payload(), "certs": ["AWS SAA"]}) is True


def test_normalize_survives_junk_without_raising() -> None:
    for junk in ({"education": "not a list"}, {"experience": [None, 3]}, {"certs": {}}):
        normalized = cv_parser.normalize_structured(junk)
        CVStructuredResponse(**normalized)
    assert cv_parser.normalize_structured(None) is None
    assert cv_parser.normalize_structured("nope") is None


def test_write_seam_rejects_a_partial_payload() -> None:
    """No writer may persist half a payload — that is what made this permanent."""
    with pytest.raises(HTTPException) as exc:
        CVVersionsRepository._prepare_structured({"contact": {}}, seam="test", allow_empty=True)
    assert exc.value.status_code == 500

    # Absent stays legal where layout is a later write (a new upload): NULL / {}
    # is the "not formatted yet" state the forward pass heals.
    assert CVVersionsRepository._prepare_structured({}, seam="test", allow_empty=True) == {}
    assert CVVersionsRepository._prepare_structured(None, seam="test", allow_empty=True) == {}


def test_write_seam_refuses_to_replace_a_cv_with_an_empty_one() -> None:
    """A complete payload with nothing in it would overwrite a real CV, and the
    `body_text` rendered from it, with nothing. 12 job documents on prod were
    minted this way from baselines whose layout never arrived (2026-12-19)."""
    empty_shell = CVStructuredResponse(**_minimal_payload()).model_dump()
    for seam_input in (empty_shell, {}, None):
        with pytest.raises(HTTPException) as exc:
            CVVersionsRepository._prepare_structured(seam_input, seam="test", allow_empty=False)
        assert exc.value.status_code == 409

    with pytest.raises(StructuredWriteRejected) as rejected:
        prepare_structured_for_write(empty_shell, allow_empty=False)
    assert rejected.value.reason == "empty_content"

    real = {**empty_shell, "certs": ["AWS SAA"]}
    assert prepare_structured_for_write(real, allow_empty=False) == real


def test_a_writer_that_predates_a_new_section_still_saves() -> None:
    """An open tab from before `achievements` shipped sends the older keys. That
    is a valid CV, not a corrupt one: fill the new section, keep everything else."""
    older_client = {
        "contact": {"name": "Ada"},
        **_minimal_payload(),
        "summary": "Engineer who ships.",
    }
    assert "achievements" not in older_client

    prepared = prepare_structured_for_write(older_client, allow_empty=False)

    assert prepared["achievements"] == []
    assert prepared["summary"] == "Engineer who ships."
    assert prepared["contact"] == {"name": "Ada"}


def test_the_contract_is_one_definition_in_both_languages() -> None:
    """`structured-contract.json` is read by this test and by
    `frontend/tests/cv-structured-contract.test.ts`. A section added on one side
    only fails here (or there) instead of on a user's CV."""
    assert set(SHARED_CONTRACT["contractKeys"]) == CONTRACT_KEYS
    assert list(SHARED_CONTRACT["contentSections"]) == list(_CONTENT_SECTIONS)
    assert set(SHARED_CONTRACT["optionalAdditiveKeys"]) == set(OPTIONAL_ADDITIVE_DEFAULTS)
    content_keys = {k for k in cv_section_order.SECTION_KEYS if k != "contact"}
    assert content_keys <= CONTRACT_KEYS


def test_one_contract_shared_by_the_model_the_shape_module_and_the_parser() -> None:
    """Three layers, one definition. Drift fails here rather than in production."""
    assert CONTRACT_KEYS == set(CVStructuredResponse.model_fields)
    assert CONTRACT_KEYS == set(cv_parser.normalize_structured({}))
    assert cv_parser.CONTRACT_KEYS is CONTRACT_KEYS


def test_reading_a_cv_never_edits_it() -> None:
    """Ingest hygiene (trim, 300-char bullet cap) belongs to what ENTERS the
    system. Applying it on read would silently shorten a bullet the user typed in
    the CV editor, which enforces no such cap."""
    long_bullet = "x" * 500
    stored = {
        **_minimal_payload(),
        "summary": "  Leading with a space.  ",
        "experience": [{"company": "Cap ", "role": "BDM", "dates": "", "location": "",
                        "bullets": [long_bullet]}],
    }

    normalized = cv_parser.normalize_structured(stored)

    assert normalized["experience"][0]["bullets"] == [long_bullet]
    assert normalized["experience"][0]["company"] == "Cap "
    assert normalized["summary"] == "  Leading with a space.  "


def test_llm_output_is_still_trimmed_and_capped_on_the_way_in() -> None:
    ingested = cv_parser._validate_structured({
        "summary": "  Trim me.  ",
        "experience": [{"company": " Cap ", "role": "BDM", "bullets": ["y" * 500]}],
    })

    assert ingested["summary"] == "Trim me."
    assert ingested["experience"][0]["company"] == "Cap"
    assert len(ingested["experience"][0]["bullets"][0]) == 300


def test_normalizing_a_canonical_payload_is_a_no_op() -> None:
    """Idempotence is what makes the read seam safe to run on every read — and
    what keeps content fingerprints (weave proposals) stable across it."""
    canonical = cv_parser.normalize_structured({
        **_minimal_payload(),
        "contact": {"name": "Ada"},
        "experience": [{"company": "Analytical", "role": "Engineer", "dates": "1843",
                        "location": "", "bullets": ["Wrote the first program."]}],
    })

    assert cv_parser.normalize_structured(canonical) == canonical


def test_a_list_marker_the_model_copied_is_not_part_of_the_bullet() -> None:
    """The parser copies bullets verbatim, so the CV's own marker came along
    ("▪ Built…") and the renderer drew its own in front of it: "• ▪ Built…".
    Measured 2026-10-19: 387 baseline bullets across ~25 people. The markers
    below are the ones found on prod."""
    ingested = cv_parser._validate_structured({
        "experience": [{"company": "Cap", "role": "BDM", "bullets": [
            "•   Assigned to the contract team",
            "▪  Built a qualified pipeline",
            "▸ Architected a low-code platform",
            "– Analyzed features and risks",
            "§ Back tested 5 strategies",
            "- Achieved ~90% accuracy",
            "◦Analyzed 10+ startups",
            "   Directed restaurant operations",
            "■ Assisted the DSMG team",
            "• ▪ Doubled up in the source",
        ]}],
        "projects": [{"name": "P", "bullets": ["➤ Shipped the app"]}],
        "certs": ["• AWS Certified Cloud Practitioner"],
    })

    assert ingested["experience"][0]["bullets"] == [
        "Assigned to the contract team",
        "Built a qualified pipeline",
        "Architected a low-code platform",
        "Analyzed features and risks",
        "Back tested 5 strategies",
        "Achieved ~90% accuracy",
        "Analyzed 10+ startups",
        "Directed restaurant operations",
        "Assisted the DSMG team",
        "Doubled up in the source",
    ]
    assert ingested["projects"][0]["bullets"] == ["Shipped the app"]
    assert ingested["certs"] == ["AWS Certified Cloud Practitioner"]


def test_a_leading_figure_or_a_marker_only_line_is_handled_honestly() -> None:
    ingested = cv_parser._validate_structured({
        "experience": [{"company": "Cap", "role": "BDM", "bullets": [
            "–20% churn in two quarters",
            "-12 days off the close",
            "*Nights* on call for the payments platform",
            "•",
        ]}],
    })
    assert ingested["experience"][0]["bullets"] == [
        "–20% churn in two quarters",
        "-12 days off the close",
        "*Nights* on call for the payments platform",
    ]


def test_reading_a_cv_keeps_its_markers() -> None:
    """Stripping is ingest hygiene. A stored row is shown as stored."""
    stored = {
        **_minimal_payload(),
        "experience": [{"company": "Cap", "role": "BDM", "dates": "", "location": "",
                        "bullets": ["▪ Built a qualified pipeline"]}],
    }
    assert cv_parser.normalize_structured(stored)["experience"][0]["bullets"] == [
        "▪ Built a qualified pipeline",
    ]
