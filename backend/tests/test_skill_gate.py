"""The Skill Gate: which named skills become tags, and why not. Candidates in,
verdicts out — no text matching, no taxonomy file."""

from __future__ import annotations

import pytest

from app.services import skill_gate
from app.services.skill_gate import Candidate

# The live table is Shivam's to approve and edit; these tests hold the rules.
_INDUSTRIES = {"BFSI": frozenset({"Finance", "Sales", "Business"})}
_FUNCTIONS = {"Software Engineering": frozenset({"Information Technology", "Business"})}


@pytest.fixture(autouse=True)
def _vocab(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(skill_gate, "_industry_l1", lambda: _INDUSTRIES)
    monkeypatch.setattr(skill_gate, "_function_l1", lambda: _FUNCTIONS)
    monkeypatch.setattr(skill_gate, "_generic", lambda: frozenset({"Communication"}))
    monkeypatch.setattr(skill_gate, "_ordinary_words", lambda: frozenset({"Transformation (Genetics)"}))
    monkeypatch.setattr(skill_gate, "_prevalence", lambda: {"Python (Programming Language)": 0.09})


def _c(key: str, l1: str = "Information Technology", **overrides: object) -> Candidate:
    fields: dict[str, object] = {
        "taxonomy_key": key, "l1_domain": l1, "matched_as": "name", "zone": "must_have",
        "in_title": False, "count": 1, "boilerplate": False,
    }
    fields.update(overrides)
    return Candidate(**fields)  # type: ignore[arg-type]


def _verdicts(candidates: list[Candidate], *, title: str = "Engineer", industry: str | None = None, limit: int = 12) -> dict[str, str]:
    return {j.candidate.taxonomy_key: j.verdict for j in skill_gate.judge(candidates, title=title, industry=industry, limit=limit)}


def test_the_employers_own_text_is_not_evidence() -> None:
    assert _verdicts([_c("Consulting", "Business", boilerplate=True), _c("Python (Programming Language)")])["Consulting"] == "boilerplate"


def test_an_ordinary_word_never_stands_for_a_qualified_skill() -> None:
    verdicts = _verdicts([_c("Transformation (Genetics)", "Science and Research", matched_as="bare")])
    assert verdicts["Transformation (Genetics)"] == "ambiguous_word"


def test_the_same_skill_named_in_full_is_not_an_ordinary_word() -> None:
    verdicts = _verdicts(
        [_c("Transformation (Genetics)", "Science and Research", matched_as="name")], title="Senior Officer"
    )
    assert verdicts["Transformation (Genetics)"] == "kept"


def test_a_generic_skill_needs_the_title_or_the_requirements() -> None:
    specific = _c("Python (Programming Language)")
    assert _verdicts([specific, _c("Communication", "Media and Communications", zone="mentioned")])["Communication"] == "generic"
    assert _verdicts([specific, _c("Communication", "Media and Communications", zone="must_have")])["Communication"] == "kept"
    assert _verdicts([specific, _c("Communication", "Media and Communications", zone="mentioned", in_title=True)])["Communication"] == "kept"


def test_a_soft_skill_is_generic_by_its_domain() -> None:
    verdicts = _verdicts([_c("Python (Programming Language)"), _c("Curiosity", skill_gate.GENERIC_DOMAIN, zone="mentioned")])
    assert verdicts["Curiosity"] == "generic"


def test_a_generic_skill_stands_when_it_is_all_the_job_names() -> None:
    assert _verdicts([_c("Communication", "Media and Communications", zone="mentioned")])["Communication"] == "kept"


def test_a_bank_still_hires_engineers() -> None:
    verdicts = _verdicts(
        [_c("Python (Programming Language)"), _c("Oncology", "Health Care")],
        title="Software Engineer", industry="BFSI",
    )
    assert verdicts == {"Python (Programming Language)": "kept", "Oncology": "outside_gate"}


def test_a_job_with_no_industry_is_gated_by_its_role_alone() -> None:
    verdicts = _verdicts([_c("Loans", "Finance")], title="Software Engineer", industry="unknown")
    assert verdicts["Loans"] == "outside_gate"


def test_no_industry_and_no_role_is_no_gate() -> None:
    assert _verdicts([_c("Oncology", "Health Care")], title="Senior Officer", industry="unknown")["Oncology"] == "kept"


def test_generic_skills_are_not_judged_by_domain() -> None:
    verdicts = _verdicts([_c("Communication", "Media and Communications")], title="Software Engineer", industry="BFSI")
    assert verdicts["Communication"] == "kept"


def test_evidence_not_name_length_ranks_and_the_cap_is_per_zone() -> None:
    judged = skill_gate.judge(
        [_c("Microsoft Power Platform", zone="must_have"), _c("Python (Programming Language)", zone="must_have", in_title=True)],
        title="Python Developer", industry=None, limit=1,
    )
    assert [(j.candidate.taxonomy_key, j.verdict) for j in judged] == [
        ("Python (Programming Language)", "kept"),
        ("Microsoft Power Platform", "over_limit"),
    ]


def test_ties_go_to_the_skill_more_jobs_ask_for() -> None:
    judged = skill_gate.judge(
        [_c("Brainfuck (Programming Language)"), _c("Python (Programming Language)")],
        title="Engineer", industry=None, limit=12,
    )
    assert judged[0].candidate.taxonomy_key == "Python (Programming Language)"


def test_the_approved_table_has_a_row_for_every_role_the_table_was_drawn_from() -> None:
    # The rows Shivam approved on 2026-12-04; a role added since (Design &
    # Creative, Policy & Social Impact) has no row until he approves one.
    rows = set(skill_gate._vocab()["functions"])  # type: ignore[arg-type]
    assert {"Software Engineering", "Data & Analytics", "Sales & Marketing", "Finance"} <= rows
