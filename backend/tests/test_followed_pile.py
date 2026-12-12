"""Followed companies first (#72 M0, #75 Decision 6) — pile.py and the drain.

Live jobs at companies a person follows, matching their Title Filter, country,
and level, lead the Pile (capped per company by `FOLLOWED_PER_COMPANY`) and are
judged even when the list is already full.
"""
from __future__ import annotations

import asyncio
from typing import Any

import pytest

from app.services.matching import feed_warm, list_reading, pile, published_list
from app.services.matching.title_filter import TitleFilter
from tests.supabase_fake import InMemorySupabase


def test_followed_jobs_lead_the_scan_and_leave_the_rest() -> None:
    tf = TitleFilter(positive=("account executive",), negative=("intern",))
    calls: list[dict[str, Any]] = []

    class _Db:
        def rpc(self, name: str, params: dict[str, Any]) -> Any:
            assert name == "title_scan"
            calls.append(dict(params))
            if params.get("p_companies"):
                rows = [
                    {"job_id": "acme-1", "company_name": "Acme", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True},
                    {"job_id": "beta-1", "company_name": "Beta", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True},
                ]
            else:
                rows = [
                    {"job_id": "fresh-1", "company_name": "Gamma", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True},
                    {"job_id": "acme-1", "company_name": "Acme", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True},
                    {"job_id": "fresh-2", "company_name": "Delta", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True},
                ]
            return type("C", (), {"execute": lambda _s: type("R", (), {"data": rows})()})()

    followed, rest = pile.scan_for_profile(
        _Db(), tf, {"target_location_countries": ["India"]}, followed_companies=["Beta", "Acme"]
    )
    assert [h.job_id for h in followed] == ["acme-1", "beta-1"]
    assert [h.job_id for h in rest] == ["fresh-1", "fresh-2"]
    assert calls[0]["p_companies"] == ["Acme", "Beta"]
    assert calls[0]["p_per_company"] == pile.FOLLOWED_PER_COMPANY
    assert "p_companies" not in calls[1]


def test_a_person_who_follows_no_one_costs_one_scan() -> None:
    tf = TitleFilter(positive=("account executive",))
    db = InMemorySupabase(rpcs={"title_scan": [{"job_id": "fresh-1", "company_name": "Gamma", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True}]})
    followed, rest = pile.scan_for_profile(db, tf, {}, followed_companies=[])

    assert followed == []
    assert [h.job_id for h in rest] == ["fresh-1"]
    assert len(db.rpc_calls) == 1
    assert "p_companies" not in db.rpc_calls[0][1]


def test_the_sql_is_asked_for_the_companies_and_the_cap() -> None:
    db = InMemorySupabase(
        rpcs={"title_scan": [{"job_id": "acme-1", "company_name": "Acme", "title_score": 2.5, "hit_count": 1, "boosted": False, "has_jd": True}]}
    )
    tf = TitleFilter(positive=("account executive",))
    out = pile.scan_titles(db, tf, countries=["India"], companies=[" Acme ", "Acme"], per_company=10)
    assert [h.job_id for h in out] == ["acme-1"]
    rpc_name, params = db.rpc_calls[0]
    assert rpc_name == "title_scan"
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

    def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
        return {
            "pile_id": "pid-drain",
            "followed_ids": ["acme-1"],
            "rest_ids": ["fresh-1", "fresh-2"],
            "followed_companies": ["Acme"],
        }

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
