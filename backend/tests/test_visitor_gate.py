"""Tests for #68 P5: one free try per visitor per public AI door."""
from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import public as public_router
from app.security import anon_rate_limit, visitor_gate


@pytest.fixture(autouse=True)
def _clean_limits(monkeypatch: pytest.MonkeyPatch) -> Any:
    anon_rate_limit.reset()
    visitor_gate.reset()
    monkeypatch.setattr(public_router.settings, "turnstile_enabled", False)
    yield
    anon_rate_limit.reset()
    visitor_gate.reset()


def _wire_score(monkeypatch: pytest.MonkeyPatch) -> None:
    async def _fake_parse(*_a: Any, **_kw: Any) -> dict[str, Any]:
        return {
            "skills_detected": [
                {"taxonomy_key": "python", "display_name": "Python", "signal_type": "production", "xp_awarded": 100}
            ]
        }

    monkeypatch.setattr(public_router.cv_parser, "parse_cv_text", _fake_parse)
    monkeypatch.setattr(public_router, "get_cv_upload_provider", lambda: object())
    monkeypatch.setattr(public_router, "get_supabase_admin", lambda: object())
    monkeypatch.setattr(public_router, "ScoresRepository", lambda _db: object())
    monkeypatch.setattr(
        public_router,
        "project_score",
        lambda *_a, **_kw: SimpleNamespace(total_score=74.0, domain_scores={"Backend": 74.0}),
    )


def test_same_visitor_gets_one_free_try_then_signup_door_while_other_visitor_succeeds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _wire_score(monkeypatch)
    client = TestClient(app)

    vid_a = {"X-Myro-Visitor-Id": "visitor_alpha_123456"}
    vid_b = {"X-Myro-Visitor-Id": "visitor_bravo_123456"}

    first = client.post("/public/score-cv", data={"text": "A" * 200}, headers=vid_a)
    assert first.status_code == 200

    second = client.post("/public/score-cv", data={"text": "A" * 200}, headers=vid_a)
    assert second.status_code == 429
    assert second.headers.get("X-Myro-Error-Code") == "visitor_limit"
    assert second.json()["detail"]["code"] == "visitor_limit"
    assert second.json()["detail"]["door"] == "score"

    # Different visitor on the same IP still gets their free try.
    other = client.post("/public/score-cv", data={"text": "A" * 200}, headers=vid_b)
    assert other.status_code == 200


def test_ip_fallback_blocks_second_try_when_no_cookie_or_header_present(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _fake_restructure(**_kw: Any) -> dict[str, Any]:
        return {"mode": "proposal", "proposed_text": "clean", "changes": ["Reordered."]}

    monkeypatch.setattr(public_router.cv_restructure, "suggest_restructure", _fake_restructure)
    client = TestClient(app)

    first = client.post("/public/restructure", json={"cv_text": "my cv"})
    assert first.status_code == 200
    assert visitor_gate.VISITOR_COOKIE in first.cookies

    # Strip cookies to prove IP fallback still blocks the second try.
    client.cookies.clear()
    second = client.post("/public/restructure", json={"cv_text": "my cv"})
    assert second.status_code == 429
    assert second.headers.get("X-Myro-Error-Code") == "visitor_limit"
    assert second.json()["detail"]["door"] == "restructure"


def test_each_door_has_its_own_free_try_and_question_does_not_burn_rewrite(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _wire_score(monkeypatch)
    calls = {"n": 0}

    async def _fake_rewrite(*_a: Any, **_kw: Any) -> dict[str, Any]:
        calls["n"] += 1
        if calls["n"] == 1:
            return {"mode": "question", "question": "What metric moved?"}
        return {"mode": "rewrite", "rewritten_text": "Grew revenue 20%.", "rationale": "Metric."}

    async def _fake_parse_query(*_a: Any, **_kw: Any) -> dict[str, Any]:
        return {"role": "analyst", "location_city": None, "location_country": None, "location_mode": None, "skills": []}

    monkeypatch.setattr(public_router.cv_rewrite, "suggest_rewrite", _fake_rewrite)
    monkeypatch.setattr(public_router.job_query_parser, "parse_job_query", _fake_parse_query)
    monkeypatch.setattr(public_router, "get_llm_provider", lambda: object())
    monkeypatch.setattr(public_router, "get_public_jobs_repository", lambda: object())
    monkeypatch.setattr(public_router.JobQuery, "public", staticmethod(lambda _r, _s: {"rows": [], "total": 0, "relaxed": []}))
    monkeypatch.setattr(public_router.SearchQueriesRepository, "record", staticmethod(lambda **_kw: None))

    client = TestClient(app)
    headers = {"X-Myro-Visitor-Id": "visitor_multi_door_01"}

    # Door 1: score
    assert client.post("/public/score-cv", data={"text": "A" * 200}, headers=headers).status_code == 200
    # Door 2: rewrite question does NOT burn the free rewrite
    q = client.post("/public/rewrite-bullet", json={"bullet": "Did work"}, headers=headers)
    assert q.status_code == 200 and q.json()["mode"] == "question"
    # Second call delivers the rewrite and consumes the free try
    rw = client.post("/public/rewrite-bullet", json={"bullet": "Did work", "metric": "20%"}, headers=headers)
    assert rw.status_code == 200 and rw.json()["mode"] == "rewrite"
    # Third call is gated
    blocked = client.post("/public/rewrite-bullet", json={"bullet": "Other"}, headers=headers)
    assert blocked.status_code == 429 and blocked.json()["detail"]["door"] == "rewrite"
    # Door 3: job_search is still free for the same visitor
    js = client.post("/public/job-search", json={"query": "analyst in Mumbai"}, headers=headers)
    assert js.status_code == 200
    js2 = client.post("/public/job-search", json={"query": "analyst in Pune"}, headers=headers)
    assert js2.status_code == 429 and js2.json()["detail"]["door"] == "job_search"
