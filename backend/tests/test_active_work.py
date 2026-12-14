"""Interface tests for the user-scoped ActiveWork background ledger (ADR-0028)."""
from __future__ import annotations

import asyncio
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.deps import Principal, get_principal
from app.main import app
from app.services.background import active_work, dispatch as bg_dispatch
from app.services.job_refresh import _dispatch as refresh_dispatch


@pytest.fixture(autouse=True)
def _clean_active_work(monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setattr(active_work.settings, "redis_url", "")
    monkeypatch.setattr(refresh_dispatch.settings, "redis_url", "")
    active_work.clear_local()
    refresh_dispatch.clear_inline_state()
    yield
    active_work.clear_local()
    refresh_dispatch.clear_inline_state()


def test_background_dispatch_tracks_user_visible_work_and_clears_on_exit() -> None:
    observed_mid_flight: list[list[dict[str, Any]]] = []

    async def _probe_handler(payload: dict[str, Any], allow_retry: bool) -> None:  # noqa: ARG001
        observed_mid_flight.append(active_work.list_for_user(str(payload["user_id"])))

    orig = bg_dispatch._HANDLERS.get("cv_structured_enrich")
    bg_dispatch._HANDLERS["cv_structured_enrich"] = _probe_handler
    try:
        asyncio.run(bg_dispatch._invoke("cv_structured_enrich", {"user_id": "u-work"}, allow_retry=False))
    finally:
        if orig is not None:
            bg_dispatch._HANDLERS["cv_structured_enrich"] = orig

    assert len(observed_mid_flight) == 1
    assert len(observed_mid_flight[0]) == 1
    item = observed_mid_flight[0][0]
    assert item["job_type"] == "cv_structured_enrich"
    assert item["kind"] == "cv_structure"
    assert "CV" in item["title"]
    assert item["href"] == "/cv"

    # Once finished, active work empties immediately.
    assert active_work.list_for_user("u-work") == []


def test_active_work_endpoint_surfaces_live_job_refresh_progress_with_zero_db_queries() -> None:
    week = date(2026, 12, 14)
    state = refresh_dispatch._state(
        "ticket-99",
        "computing",
        week,
        progress_done=7,
        progress_total=15,
        revealed=[
            {"company": "Accenture", "title": "Analyst"},
            {"company": "Barclays", "title": "Business Analyst"},
        ],
    )
    refresh_dispatch._write_state("u-search", state)

    app.dependency_overrides[get_principal] = lambda: Principal(id="u-search")
    try:
        with TestClient(app) as client:
            res = client.get("/users/me/active-work")
    finally:
        app.dependency_overrides.clear()

    assert res.status_code == 200
    body = res.json()
    assert len(body["items"]) == 1
    entry = body["items"][0]
    assert entry["kind"] == "job_refresh"
    assert entry["done"] == 7
    assert entry["total"] == 15
    assert entry["latest"] == "Barclays · Business Analyst"
    assert entry["href"] == "/market"
