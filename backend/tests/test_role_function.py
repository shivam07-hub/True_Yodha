"""Role Function: what kind of work a job title names. The one reader."""

from __future__ import annotations

import pytest

from app.services import role_function


@pytest.mark.parametrize(
    ("title", "function"),
    [
        ("Data Engineer", "Data & Analytics"),
        ("Senior Software Engineer in Test", "Software Engineering"),
        ("Relationship Manager - HF_Housing Finance-Sales_Ahmedabad", "Sales & Marketing"),
        ("Credit Risk Analyst", "Risk & Compliance"),
        ("Engagement Manager - Services & PE", "Strategy & Consulting"),
        ("Talent Acquisition Partner", "HR & People"),
        ("Product Designer", "Design & Creative"),
        ("Content Writer", "Design & Creative"),
        ("Product Manager", "Product Management"),
        ("Public Policy Analyst", "Policy & Social Impact"),
        ("Senior Officer", None),
    ],
)
def test_for_title(title: str, function: str | None) -> None:
    assert role_function.for_title(title) == function
