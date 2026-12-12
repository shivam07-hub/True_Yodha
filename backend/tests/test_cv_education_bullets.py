"""Education story bullets survive structured normalization, compose, and DOCX export."""

from __future__ import annotations

import io

from docx import Document

from app.services.cv_compose import render_deterministic
from app.services.cv_docx import generate_cv_docx
from app.services.cv_structured_shape import coerce_sections


def test_education_bullets_survive_coerce_compose_and_docx() -> None:
    raw = {
        "summary": None,
        "skills_line": None,
        "education": [
            {
                "institution": "Example School of Management",
                "degree": "MBA, Strategy & Finance",
                "dates": "2022 - 2024",
                "grade": "8.9 CGPA",
                "location": "Lucknow",
                "bullets": [
                    "• Led 40-member Consulting Club and ran 12 live industry case competitions",
                    "National finalist in annual B-school product strategy challenge",
                ],
            }
        ],
        "experience": [
            {
                "company": "Acme Cloud",
                "role": "Product Manager",
                "dates": "2024 - Present",
                "location": "Bengaluru",
                "bullets": ["Grew onboarding completion from 42% to 68% in two quarters"],
            }
        ],
        "projects": [],
        "certs": [],
    }

    sanitized = coerce_sections(raw, ingest=True)
    assert sanitized["education"][0]["bullets"] == [
        "Led 40-member Consulting Club and ran 12 live industry case competitions",
        "National finalist in annual B-school product strategy challenge",
    ]

    composed = render_deterministic(sanitized, hidden_items=set())
    assert "Example School of Management" in composed
    assert "8.9 CGPA" in composed
    assert "• Led 40-member Consulting Club" in composed

    docx_bytes = generate_cv_docx(
        visible={
            "summary": "",
            "experience": sanitized["experience"],
            "projects": [],
            "education": sanitized["education"],
            "skills_line": "",
            "certs": [],
            "order": ["experience", "education"],
            "titles": {},
        },
        contact={"name": "Sample Candidate", "title": "Product Manager"},
    )
    doc = Document(io.BytesIO(docx_bytes))
    full_text = "\n".join(p.text for p in doc.paragraphs)
    assert "Example School of Management" in full_text
    assert "8.9 CGPA" in full_text
    assert "Led 40-member Consulting Club" in full_text
