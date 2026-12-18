"""Judge v6: criteria with evidence, scored in code (ARCHITECTURE_JUDGE_CRITERIA §3.2).

Built switched off: nobody is on v6 until the split (J4) assigns people.
"""
from __future__ import annotations

import asyncio
import json
from typing import Any

from app.services import llm_ranker
from app.services.matching import fit_bar, judge_criteria

CV = """# Asha Rao
- Led a 12-person pre-sales team selling data platforms to BFSI clients
- Closed $2M in new contracts in FY24

## Skills
Salesforce, solution selling, SQL
"""

PROFILE: dict[str, Any] = {
    "target_roles": ["Sales Management"],
    "target_role_titles": ["Pre-Sales Manager"],
    "target_seniority": "senior",
    "years_experience": 8,
    "cv_markdown": CV,
}

JOB: dict[str, Any] = {
    "job_id": "j1",
    "title": "Pre-Sales Manager",
    "company": "Acme",
    "location": "Bengaluru",
    "description": "Lead pre-sales.",
    "description_full": (
        "Lead pre-sales for our BFSI clients across India, shaping solutions with sales and "
        "delivery, owning the technical win, and running proofs of concept with client teams. "
        "You will mentor a team of solution consultants and work with product on the roadmap. "
        "Must have: team leadership, Salesforce, SQL, Mandarin."
    ),
    "seniority_level": "Senior",
    "min_years_experience": None,
    "max_years_experience": None,
    "overlap_score": 10,
    "matched_skills": [],
}


def _answer(**over: Any) -> str:
    body: dict[str, Any] = {
        "role": {"score": 90, "jd": "Lead pre-sales for BFSI."},
        "must_haves": [
            {"ask": "team leadership", "cv_line": 2},
            {"ask": "Salesforce", "cv_line": 5},
            {"ask": "SQL", "cv_line": 5},
            {"ask": "Mandarin", "cv_line": None},
        ],
        "level": {"score": None, "jd": None},
        "growth": {"score": None, "jd": None},
        "summary": "A strong pre-sales fit.",
        "pick_reason": "You have led a pre-sales team in BFSI; Mandarin is the one gap.",
        "strengths": ["BFSI pre-sales"],
        "concerns": ["Mandarin"],
        "application_angle": "Lead with the BFSI team.",
        "archetype": "Sales / GTM",
        "legitimacy_tier": "high_confidence",
        "legitimacy_reason": "detailed scope",
        "level_strategy": "at level",
        "personalization": "Lead with the $2M.",
        "star_pointers": ["Closed $2M in new contracts"],
        "ctc_lpa": [30, 45],
        "ctc_basis": "estimated",
        "breaks": [],
    }
    body.update(over)
    return json.dumps(body)


def _read(answer: str, job: dict[str, Any] | None = None, profile: dict[str, Any] | None = None):
    profile = profile or PROFILE
    return judge_criteria.read(answer, job=job or JOB, profile=profile,
                               lines=judge_criteria.cv_lines(profile["cv_markdown"]))


def test_nobody_is_on_v6_until_the_split() -> None:
    assert judge_criteria.active_for(PROFILE) is False


def test_cv_lines_are_numbered_evidence_without_markup() -> None:
    lines = judge_criteria.cv_lines(CV)
    assert lines[0] == "Asha Rao"
    assert lines[1] == "Led a 12-person pre-sales team selling data platforms to BFSI clients"
    assert "" not in lines
    assert lines[-1] == "Salesforce, solution selling, SQL"


def test_the_prompt_numbers_the_cv_and_states_the_anchors() -> None:
    prompt = judge_criteria.build_system_prompt(PROFILE, CV)
    assert "L2: Led a 12-person pre-sales team" in prompt
    assert "100" in prompt and "must_haves" in prompt
    assert "growth" in prompt and "null" in prompt  # no goal on file: growth is not asked


def test_the_job_message_reads_the_whole_jd_and_says_who_decides_level() -> None:
    message = judge_criteria.job_message(JOB)
    assert "Mandarin" in message  # beyond the 800-character v5 cut
    assert "decided by Myro" in message
    unknown = {**JOB, "seniority_level": None}
    assert "decided by Myro" not in judge_criteria.job_message(unknown)


def test_the_score_is_computed_in_code_from_the_criteria() -> None:
    verdict = _read(_answer())
    # role 90 ×40, must-haves 3 of 4 = 75 ×35, level by rule (senior at senior) 100 ×15
    assert verdict["fit_score"] == round((90 * 40 + 75 * 35 + 100 * 15) / 90)
    assert verdict["overall_score"] == fit_bar.mirror(verdict["fit_score"])
    assert verdict["recommendation"] == "Apply"
    by_key = {c["key"]: c for c in verdict["criteria"]}
    assert by_key["level"]["decided_by"] == "rule"
    assert by_key["growth"]["score"] is None
    assert by_key["must_haves"]["evidence"]["asks"][3] == {"ask": "Mandarin", "cv": None}
    assert verdict["role_fit"] is None and verdict["culture_fit"] is None


def test_a_cited_line_that_is_not_on_the_cv_proves_nothing() -> None:
    asks = [{"ask": "team leadership", "cv_line": 99}, {"ask": "SQL", "cv_line": "5"}]
    verdict = _read(_answer(must_haves=asks))
    must = next(c for c in verdict["criteria"] if c["key"] == "must_haves")
    assert must["score"] == 50
    assert must["evidence"]["asks"][0]["cv"] is None


def test_a_title_only_job_has_no_must_haves_and_is_scored_on_the_rest() -> None:
    title_only = {**JOB, "description": "", "description_full": ""}
    verdict = _read(_answer(), job=title_only)
    must = next(c for c in verdict["criteria"] if c["key"] == "must_haves")
    assert must["score"] is None
    assert verdict["fit_score"] == round((90 * 40 + 100 * 15) / 55)


def test_without_must_haves_or_level_there_is_no_score() -> None:
    bare = {**JOB, "description": "", "description_full": "", "seniority_level": None}
    profile = {**PROFILE, "target_seniority": "", "years_experience": None}
    assert _read(_answer(), job=bare, profile=profile) is None


def test_the_model_decides_level_only_when_the_listing_does_not_say() -> None:
    unknown = {**JOB, "seniority_level": None}
    verdict = _read(_answer(level={"score": 40, "jd": "8+ years"}), job=unknown)
    level = next(c for c in verdict["criteria"] if c["key"] == "level")
    assert (level["score"], level["decided_by"]) == (40, "model")


def test_level_by_rule_reads_stated_years_before_the_tag() -> None:
    assert judge_criteria.level_by_rule(PROFILE, {**JOB, "min_years_experience": 6, "max_years_experience": 10})[0] == 100
    assert judge_criteria.level_by_rule(PROFILE, {**JOB, "min_years_experience": 11})[0] == 60
    assert judge_criteria.level_by_rule(PROFILE, {**JOB, "min_years_experience": 15})[0] == 20
    assert judge_criteria.level_by_rule(PROFILE, {**JOB, "seniority_level": "Executive"})[0] == 20
    assert judge_criteria.level_by_rule(PROFILE, {**JOB, "seniority_level": "Lead"})[0] == 60


def test_growth_is_scored_only_against_a_stated_goal() -> None:
    goal = {**PROFILE, "known_facts": ["aspiration: lead a GTM team"]}
    verdict = _read(_answer(growth={"score": 100, "jd": "Lead pre-sales"}), profile=goal)
    growth = next(c for c in verdict["criteria"] if c["key"] == "growth")
    assert growth["score"] == 100
    without = _read(_answer(growth={"score": 100, "jd": "Lead pre-sales"}))
    assert next(c for c in without["criteria"] if c["key"] == "growth")["score"] is None


def test_below_the_line_is_a_skip_and_the_lines_set_the_word() -> None:
    low = _read(_answer(role={"score": 20, "jd": "x"}, must_haves=[{"ask": "a", "cv_line": None}]))
    assert low["recommendation"] == "Skip"
    middle = _read(_answer(role={"score": 80, "jd": "x"}, must_haves=[{"ask": "a", "cv_line": 2}, {"ask": "b", "cv_line": None}]))
    assert fit_bar.qualified(middle) and not fit_bar.lead(middle)
    assert middle["recommendation"] == "Negotiate"


def test_an_answer_without_a_role_read_is_unparseable() -> None:
    assert _read(_answer(role={"jd": "x"})) is None
    assert _read("not json") is None


def test_verdict_columns_write_the_score_and_its_evidence() -> None:
    columns = llm_ranker.verdict_columns(_read(_answer()))
    assert columns["fit_score"] is not None
    assert columns["criteria"][0]["key"] == "role"
    v5 = llm_ranker.verdict_columns({"overall_score": 4.0})
    assert v5["fit_score"] is None and v5["criteria"] is None


def test_evaluate_job_returns_a_permanent_outcome_when_there_is_nothing_to_judge() -> None:
    class _Provider:
        async def complete(self, _messages: Any, **_kw: Any) -> str:
            return _answer()

    bare = {**JOB, "description": "", "description_full": "", "seniority_level": None}
    profile = {**PROFILE, "target_seniority": "", "years_experience": None}
    prompt = judge_criteria.build_system_prompt(profile, CV)
    outcome = asyncio.run(judge_criteria.evaluate_job(bare, prompt, _Provider(), profile))
    assert (outcome.kind, outcome.detail) == ("invalid_input", "not_enough_to_judge")
    ok = asyncio.run(judge_criteria.evaluate_job(JOB, judge_criteria.build_system_prompt(PROFILE, CV), _Provider(), PROFILE))
    assert ok.kind == "ok" and ok.value["fit_score"] is not None
