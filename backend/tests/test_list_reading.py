"""List Reading's triage round (ADR-0027).

The triage decides which jobs of a round get the full career-ops evaluation, so
it must judge the same person the evaluation judges, and nothing about skill
overlap may steer it.
"""
from __future__ import annotations

import asyncio
import json

import pytest

from app.services import llm_ranker
from app.services.llm_provider import LLMProviderError
from app.services.matching import list_reading

PROFILE = {
    "target_roles": ["Partner Solution Sales"],
    "target_locations": ["Bangalore"],
    "target_location": "Bangalore",
    "deal_breakers": ["No pure cold-calling roles", "Below 30 LPA"],
    "known_facts": ["Prefers hybrid work", "aspiration: Lead a cloud partner business in India"],
    "cv_markdown": "Sales lead at Capgemini. Built a partner pipeline of 20 accounts.",
}


def _job(n: int, **extra) -> dict:
    return {
        "job_id": f"j{n}",
        "title": f"Role {n}",
        "company": f"Company {n}",
        "location": "Bangalore",
        "description": f"Own partner revenue for region {n}.",
        "overlap_score": 87,
        "matched_skills": ["SQL", "Salesforce"],
        **extra,
    }


class _Provider:
    def __init__(self, raw: str | Exception) -> None:
        self._raw = raw
        self.messages: list[list[dict]] = []

    async def complete(self, messages, max_tokens=None, temperature=None):
        self.messages.append(messages)
        if isinstance(self._raw, Exception):
            raise self._raw
        return self._raw


def _round(jobs, raw, **kw):
    provider = _Provider(raw)
    kept = asyncio.run(list_reading.triage_round(PROFILE, jobs, provider, **kw))
    return kept, provider


def test_triage_judges_the_same_person_the_evaluation_judges() -> None:
    brief = llm_ranker.candidate_brief(PROFILE, PROFILE["cv_markdown"])
    assert brief in llm_ranker.build_system_prompt(PROFILE, PROFILE["cv_markdown"])
    assert brief in list_reading.triage_system_prompt(PROFILE)
    # The parts of the brief the old triage never saw.
    for told in ("Prefers hybrid work", "No pure cold-calling roles", "Lead a cloud partner business"):
        assert told in list_reading.triage_system_prompt(PROFILE)


def test_triage_never_sees_overlap_or_matched_skills() -> None:
    message = list_reading.triage_user_message([_job(1), _job(2)], keep_n=1)
    assert "overlap" not in message.lower()
    assert "matched" not in message.lower()
    assert "87" not in message
    assert "Salesforce" not in message


def test_a_round_keeps_what_triage_kept_in_its_order() -> None:
    kept, provider = _round([_job(1), _job(2), _job(3)], json.dumps({"shortlist": [3, 1]}))
    assert kept == ["j3", "j1"]
    assert len(provider.messages) == 1


def test_an_empty_shortlist_keeps_nothing() -> None:
    kept, _ = _round([_job(1), _job(2)], json.dumps({"shortlist": []}))
    assert kept == []


def test_a_round_never_keeps_more_than_its_cap() -> None:
    kept, _ = _round([_job(n) for n in range(1, 6)], json.dumps({"shortlist": [1, 2, 3, 4, 5]}), keep_n=2)
    assert kept == ["j1", "j2"]


@pytest.mark.parametrize("raw", [LLMProviderError("down"), "not json at all"])
def test_a_round_the_judge_did_not_read_is_none_not_a_guess(raw) -> None:
    """The old triage fell back to the overlap head. A round nobody read stays
    unread, so the next pass reads it; overlap never stands in for the judge."""
    kept, _ = _round([_job(1), _job(2)], raw)
    assert kept is None


def test_a_round_is_at_most_fifty_jobs() -> None:
    with pytest.raises(ValueError):
        _round([_job(n) for n in range(list_reading.ROUND_SIZE + 1)], json.dumps({"shortlist": []}))


def test_an_empty_round_costs_no_call() -> None:
    kept, provider = _round([], json.dumps({"shortlist": [1]}))
    assert kept == [] and provider.messages == []


def test_a_person_with_no_wont_take_lines_skips_the_triage_call() -> None:
    """With nothing the person refuses, the triage has nothing to drop for, so
    every job in the round goes to the full evaluation and no call is spent."""
    profile = {**PROFILE, "deal_breakers": []}
    provider = _Provider(json.dumps({"shortlist": [1]}))
    jobs = [_job(n) for n in range(1, 41)]
    kept = asyncio.run(list_reading.triage_round(profile, jobs, provider))
    assert kept == [f"j{n}" for n in range(1, 41)]
    assert provider.messages == []


def test_a_pay_floor_alone_is_not_a_line_to_drop_for() -> None:
    """A pay floor never makes a posting Skip in the evaluation, so it gives the
    triage nothing to drop for either."""
    profile = {**PROFILE, "deal_breakers": ["Below 30 LPA"]}
    provider = _Provider(json.dumps({"shortlist": [1]}))
    kept = asyncio.run(list_reading.triage_round(profile, [_job(1), _job(2)], provider))
    assert kept == ["j1", "j2"] and provider.messages == []


# ── the read target (ADR-0027 points 3 and 5) ─────────────────────────────────

@pytest.fixture
def _local_store(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(list_reading.settings, "redis_url", "")
    list_reading._LOCAL.clear()


def test_a_list_is_read_until_it_holds_fifteen_good_jobs(_local_store) -> None:
    assert list_reading.read_target("u1", "ctx") == list_reading.LIST_FULL == 15


def test_read_more_asks_for_one_more_list_past_what_is_on_it(_local_store) -> None:
    assert list_reading.ask_for_more("u1", "ctx", cleared=18) == 18 + list_reading.LIST_FULL
    assert list_reading.read_target("u1", "ctx") == 18 + list_reading.LIST_FULL


def test_a_change_to_what_the_judge_was_told_reads_to_a_full_list_again(_local_store) -> None:
    list_reading.ask_for_more("u1", "old-ctx", cleared=list_reading.LIST_FULL)
    assert list_reading.read_target("u1", "new-ctx") == list_reading.LIST_FULL


def test_read_more_never_lowers_the_target(_local_store) -> None:
    full = list_reading.LIST_FULL
    list_reading.ask_for_more("u1", "ctx", cleared=full)   # two lists
    assert list_reading.ask_for_more("u1", "ctx", cleared=3) == 3 * full


def test_an_unreachable_store_reads_as_one_list_not_more(monkeypatch: pytest.MonkeyPatch) -> None:
    """Not knowing means not spending — the same rule presence follows."""
    monkeypatch.setattr(list_reading.settings, "redis_url", "redis://127.0.0.1:9/0")
    assert list_reading.read_target("u1", "ctx") == list_reading.LIST_FULL
