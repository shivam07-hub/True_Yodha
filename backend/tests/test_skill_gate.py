"""The controlled vocabulary per job (#60): role from title, domains, lists."""

from __future__ import annotations

import pytest

from app.services import skill_gate

# The live table is Shivam's to approve and edit; these tests hold the rule.
_INDUSTRIES = {"BFSI": frozenset({"Finance", "Sales", "Business"})}
_FUNCTIONS = {
    "Software Engineering": frozenset({"Information Technology", "Business"}),
    "Finance": frozenset({"Finance", "Analysis"}),
}


@pytest.fixture(autouse=True)
def _table(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(skill_gate, "_industry_l1", lambda: _INDUSTRIES)
    monkeypatch.setattr(skill_gate, "_function_l1", lambda: _FUNCTIONS)


@pytest.mark.parametrize(
    ("title", "function"),
    [
        ("Data Engineer", "Data & Analytics"),
        ("Senior Software Engineer in Test", "Software Engineering"),
        ("Relationship Manager - HF_Housing Finance-Sales_Ahmedabad", "Sales & Marketing"),
        ("Credit Risk Analyst", "Risk & Compliance"),
        ("Engagement Manager - Services & PE", "Strategy & Consulting"),
        ("Talent Acquisition Partner", "HR & People"),
        ("Senior Officer", None),
    ],
)
def test_function_for_title(title: str, function: str | None) -> None:
    assert skill_gate.function_for_title(title) == function


def test_the_gate_is_the_union_of_industry_and_role() -> None:
    assert skill_gate.allowed_l1("BFSI", "Software Engineering") == {
        "Finance", "Sales", "Business", "Information Technology",
    }


def test_an_unknown_industry_leaves_the_role_to_decide() -> None:
    assert skill_gate.allowed_l1("unknown", "Finance") == skill_gate.allowed_l1(None, "Finance")


def test_no_industry_and_no_role_is_no_gate() -> None:
    assert skill_gate.allowed_l1("unknown", None) is None


def test_soft_skills_are_generic_by_domain() -> None:
    assert skill_gate.is_generic("Curiosity", skill_gate.GENERIC_DOMAIN)
    assert not skill_gate.is_generic("Python (Programming Language)", "Information Technology")


def test_proper_nouns_keep_their_bare_form_and_ordinary_words_lose_it() -> None:
    assert skill_gate.bare_form_allowed("Python (Programming Language)")
    assert not skill_gate.bare_form_allowed("Transformation (Genetics)")
    assert not skill_gate.bare_form_allowed("International (SEO Software)")


def test_the_approved_table_has_a_row_for_every_function_the_title_rules_name() -> None:
    # A role the title rules can return but the table lacks would gate nothing.
    assert set(skill_gate.FUNCTIONS) <= set(skill_gate._vocab()["functions"])  # type: ignore[arg-type]


def test_the_approved_table_lets_a_bank_hire_an_engineer() -> None:
    vocab = skill_gate._vocab()
    bfsi = set(vocab["industries"]["BFSI"])  # type: ignore[index]
    engineering = set(vocab["functions"]["Software Engineering"])  # type: ignore[index]
    assert "Information Technology" in bfsi | engineering
