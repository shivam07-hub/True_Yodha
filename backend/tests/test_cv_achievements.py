"""S1 (#48) — Achievements & leadership get their own section."""
from __future__ import annotations

from io import BytesIO
import json

import pytest
from docx import Document

from app.routers.cv.export import CVDocxRequest
from app.services import cv_compose, cv_parser, cv_weave
from app.services.cv_docx import generate_cv_docx
from app.services.cv_section_order import (
    DEFAULT_SECTION_TITLES,
    SECTION_KEYS,
    normalize_section_order,
    section_title,
)


def test_achievements_lives_after_education_and_renames_cleanly() -> None:
    edu_idx = SECTION_KEYS.index("education")
    ach_idx = SECTION_KEYS.index("achievements")
    assert ach_idx == edu_idx + 1
    assert DEFAULT_SECTION_TITLES["achievements"] == "Achievements"
    assert section_title("achievements", {"achievements": "Leadership"}) == "Leadership"
    assert normalize_section_order(["achievements", "summary"])[:2] == ["achievements", "summary"]


@pytest.mark.asyncio
async def test_parse_cv_text_lands_leadership_block_in_achievements() -> None:
    raw_cv = (
        "Ada Lovelace\nada@example.com\n\n"
        "SUMMARY\nBackend engineer building distributed payment services in Python and Go.\n\n"
        "EXPERIENCE\nSoftware Engineer · Example Systems · 2022 – Present\n"
        "• Cut settlement latency by 35% across batch pipelines.\n\n"
        "LEADERSHIP & AWARDS\n"
        "• Student Council General Secretary for 2,400 undergraduates\n"
        "• National Merit Scholarship recipient\n"
    )

    class _Provider:
        async def complete(self, messages, max_tokens: int = 4096, temperature=None):  # noqa: ANN001
            return json.dumps({
                "skills": [{"taxonomy_key": "Python (Programming Language)", "signal_type": "impact", "evidence": "Python"}],
                "structured": {
                    "summary": "Backend engineer building distributed payment services in Python and Go.",
                    "education": [],
                    "experience": [{
                        "company": "Example Systems",
                        "role": "Software Engineer",
                        "dates": "2022 – Present",
                        "location": "",
                        "bullets": ["Cut settlement latency by 35% across batch pipelines."],
                    }],
                    "projects": [],
                    "skills_line": None,
                    "achievements": [
                        "• Student Council General Secretary for 2,400 undergraduates",
                        "National Merit Scholarship recipient",
                    ],
                    "certs": [],
                },
            })

    parsed = await cv_parser.parse_cv_text(raw_cv, provider=_Provider())
    structured = parsed["cv_structured"]
    assert structured is not None
    assert structured["achievements"] == [
        "Student Council General Secretary for 2,400 undergraduates",
        "National Merit Scholarship recipient",
    ]


def test_compose_renders_reorders_and_hides_achievements() -> None:
    cv = cv_parser.normalize_structured({
        "contact": {"name": "Ada Lovelace"},
        "summary": "Backend engineer.",
        "education": [{"institution": "State University", "degree": "B.Tech", "dates": "2022", "grade": "", "location": "", "bullets": []}],
        "experience": [{"company": "Example Co", "role": "Engineer", "dates": "2022–2024", "location": "", "bullets": ["Built API."]}],
        "projects": [],
        "skills_line": "Python",
        "achievements": ["National Robotics Finalist", "University Debate Captain"],
        "certs": ["Cloud Associate"],
    })
    assert cv is not None

    text = cv_compose.render_deterministic(cv)
    assert "ACHIEVEMENTS\n• National Robotics Finalist\n• University Debate Captain" in text
    assert text.index("EDUCATION") < text.index("ACHIEVEMENTS") < text.index("CERTIFICATIONS")

    reordered = cv_compose.render_deterministic(
        cv,
        section_order=["achievements", "experience", "summary", "projects", "skills_line", "education", "certs"],
    )
    assert reordered.index("ACHIEVEMENTS") < reordered.index("EXPERIENCE")

    hidden_first = cv_compose.item_id("achievement", 0, "National Robotics Finalist")
    trimmed = cv_compose.render_deterministic(cv, hidden_items=[hidden_first])
    assert "National Robotics Finalist" not in trimmed
    assert "University Debate Captain" in trimmed

    blank_only = cv_compose.render_deterministic({**cv, "achievements": ["", "   "]})
    assert "ACHIEVEMENTS" not in blank_only


def test_docx_renders_achievements_with_custom_heading_and_order() -> None:
    req = CVDocxRequest.model_validate({
        "visible": {
            "summary": "",
            "experience": [{"role": "Engineer", "company": "Example Co", "dates": "2024", "bullets": ["Built API"]}],
            "projects": [],
            "education": [],
            "skills_line": "",
            "achievements": ["National Robotics Finalist"],
            "certs": [],
            "order": ["achievements", "experience"],
            "titles": {"achievements": "Leadership"},
        },
        "contact": {"name": "Ada Lovelace"},
    })
    docx_bytes = generate_cv_docx(req.visible.model_dump(), req.contact.model_dump())
    doc = Document(BytesIO(docx_bytes))
    texts = [p.text for p in doc.paragraphs if p.text.strip()]
    assert "LEADERSHIP" in texts
    assert "National Robotics Finalist" in texts
    assert texts.index("LEADERSHIP") < texts.index("EXPERIENCE")


def test_weave_carries_achievements_through_untouched() -> None:
    master = cv_parser.normalize_structured({
        "contact": {"name": "Ada Lovelace"},
        "summary": "Backend engineer.",
        "experience": [{"company": "Example Co", "role": "Engineer", "dates": "2022–2024", "location": "", "bullets": ["Built API."]}],
        "achievements": ["University Debate Captain"],
    })
    assert master is not None
    proposal = {
        "summary": "Distributed systems engineer.",
        "skills_line": None,
        "roles": [{
            "role_index": 0,
            "changed": True,
            "bullets": [{"text": "Built low-latency API.", "from": [0], "from_lines": ["Built API."]}],
            "dropped_lines": [],
        }],
    }
    tailored = cv_weave.compose_weave(master, proposal, {0})
    assert tailored["achievements"] == ["University Debate Captain"]
