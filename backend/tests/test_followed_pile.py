"""Followed companies first (#72 M0) — services/matching/pile.py and the drain.

Shivam, 2026-12-02: live jobs at companies a person follows, inside their role
families, country and level, lead the pile and are read even when the list
is already full. Same judge, same 3.5 bar. Each company contributes at most
`FOLLOWED_PER_COMPANY` (2026-12-03: three followed names in two families
returned 493 live jobs).
"""
from __future__ import annotations

import asyncio
from typing import Any

import pytest

from app.repositories import live_list
from app.services.matching import feed_warm, list_reading, pile, published_list
from tests.supabase_fake import InMemorySupabase


class _PileRepo:
    def __init__(self, *, names: set[str], followed: list[str], fresh: list[str]) -> None:
        self._names = names
        self._followed = followed
        self._fresh = fresh
        self.calls: list[dict[str, Any]] = []

    def get_followed_company_names(self, _user_id: str) -> set[str]:
        return set(self._names)

    def get_candidate_job_ids_for_roles(self, roles: list[str], **kw: Any) -> list[str]:
        self.calls.append({"roles": list(roles), **kw})
        return list(self._followed) if kw.get("companies") else list(self._fresh)


def test_followed_jobs_lead_the_pile_and_leave_the_rest() -> None:
    repo = _PileRepo(names={"Acme", "Beta"}, followed=["acme-1", "beta-1"],
                     fresh=["fresh-1", "acme-1", "fresh-2"])
    the_pile = pile.read(repo, "u1", {"target_roles": ["Sales"], "target_location_countries": ["India"]})

    assert the_pile.ids == ["acme-1", "beta-1", "fresh-1", "fresh-2"]
    assert the_pile.companies == frozenset({"Acme", "Beta"})
    followed_call = repo.calls[0]
    assert followed_call["companies"] == ["Acme", "Beta"]
    assert followed_call["per_company"] == pile.FOLLOWED_PER_COMPANY
    assert followed_call["limit"] == pile.FOLLOWED_PER_COMPANY * 2
    assert repo.calls[1]["limit"] == pile.ASPIRATION_READ


def test_a_person_who_follows_no_one_costs_one_read() -> None:
    repo = _PileRepo(names=set(), followed=[], fresh=["fresh-1"])
    the_pile = pile.read(repo, "u1", {"target_roles": ["Sales"]})

    assert the_pile.ids == ["fresh-1"]
    assert len(repo.calls) == 1
    assert "companies" not in repo.calls[0]


def test_saved_employer_code_titles_do_not_enter_the_pile_words() -> None:
    """T0 (#75): saved-job titles (often carrying employer requisition codes or
    city names) never enter the pile's search words."""
    class _RepoWithSaved(_PileRepo):
        def get_saved_job_titles(self, _user_id: str) -> list[str]:
            return ["EX-27-Knowledge-Services-Publishing-Analyst-CityA"]

    repo = _RepoWithSaved(names=set(), followed=[], fresh=["fresh-1"])
    pile.read(repo, "u1", {"target_role_titles": ["GTM Strategy Manager"], "target_roles": ["Sales"]})

    assert repo.calls[0]["titles"] == ["GTM Strategy Manager"]


def test_the_sql_is_asked_for_the_companies_and_the_cap() -> None:
    db = InMemorySupabase(rpcs={"live_pile": [{"job_id": "acme-1"}]})

    out = live_list.pile_page(
        db, ["Sales"], countries=["India"], limit=20, companies=[" Acme ", "Acme"], per_company=10,  # type: ignore[arg-type]
    )
    assert out == ["acme-1"]
    _rpc_name, params = db.rpc_calls[0]
    assert params["p_companies"] == ["Acme"]
    assert params["p_per_company"] == 10


# ── The drain ──────────────────────────────────────────────────────────────

_PROFILE = {"target_roles": ["Sales"], "cv_markdown": "cv"}


class _DrainRepo:
    def __init__(self, *, judged: set[str]) -> None:
        self._judged = judged

    def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
        return dict(_PROFILE)

    def get_latest_baseline_id(self, _user_id: str) -> int:
        return 1

    def get_followed_company_names(self, _user_id: str) -> set[str]:
        return {"Acme"}

    def get_candidate_job_ids_for_roles(self, _roles: list[str], **kw: Any) -> list[str]:
        return ["acme-1"] if kw.get("companies") else ["fresh-1", "fresh-2"]

    def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
        return []

    def get_cached_match_evals(self, _user_id: str, ids: list[str]) -> dict[str, Any]:
        ctx = feed_warm.onboarding_service.eval_context_key({**_PROFILE, "baseline_version_id": 1})
        return {j: {"overall_score": 3.0, "eval_context_hash": ctx} for j in ids if j in self._judged}

    def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
        return []


@pytest.fixture
def _full_list(monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    """The list is already full; record what the drain judges."""
    rated: list[list[str]] = []

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **_kw: Any) -> int:
        rated.append(list(ids))
        return len(ids)

    monkeypatch.setattr(published_list, "cleared_current", lambda *_a: 40)
    monkeypatch.setattr(list_reading, "read_target", lambda *_a: 40)
    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(feed_warm, "_continue_drain", lambda *_a, **_kw: None)
    return rated


def test_a_full_list_still_reads_a_followed_company_s_job(_full_list: list[list[str]]) -> None:
    written = asyncio.run(feed_warm.run_feed_warm(_DrainRepo(judged=set()), object(), "u1"))  # type: ignore[arg-type]

    assert written == 1
    assert _full_list == [["acme-1"]]  # and none of the ordinary pile


def test_a_full_list_with_its_followed_jobs_read_reads_nothing(_full_list: list[list[str]]) -> None:
    written = asyncio.run(feed_warm.run_feed_warm(_DrainRepo(judged={"acme-1"}), object(), "u1"))  # type: ignore[arg-type]

    assert written == 0
    assert _full_list == []
