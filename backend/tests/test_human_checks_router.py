"""Human Check endpoints: the owner sees no WhatsApp number or draft, the
reviewer routes need the admin token, and out-of-coins answers with the
shortfall instead of opening a check."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import human_checks as router_mod
from app.security import admin_auth
from app.services import human_check
from tests.test_human_check import InMemoryChecks

URL = "https://www.linkedin.com/in/someone-real/"


@pytest.fixture(autouse=True)
def _auth() -> None:
    app.dependency_overrides[router_mod.get_principal] = lambda: router_mod.Principal(id="u1", email="u1@example.com")
    yield
    app.dependency_overrides.pop(router_mod.get_principal, None)


@pytest.fixture()
def store(monkeypatch: pytest.MonkeyPatch) -> InMemoryChecks:
    s = InMemoryChecks()
    monkeypatch.setattr(router_mod, "_store", lambda: s)
    monkeypatch.setattr(human_check, "notify_reviewer", lambda _row: None)
    monkeypatch.setattr(human_check, "notify_user", lambda _row: None)
    return s


def test_my_checks_never_carry_the_whatsapp_number_or_the_draft(store: InMemoryChecks) -> None:
    check = human_check.open_check(store, "u1", billing_payment_id="pay-1", job_id=None)
    human_check.assign_linkedin(store, "u1", check["id"], linkedin_url=URL, whatsapp="9876543210")
    store.rows[check["id"]]["draft"] = {"headline": "reviewer only"}

    with TestClient(app) as client:
        response = client.get("/human-checks", headers={"Authorization": "Bearer t"})

    assert response.status_code == 200, response.text
    [out] = response.json()["checks"]
    assert out["kind"] == "linkedin"
    assert "contact_whatsapp" not in out
    assert "draft" not in out
    assert out["has_contact"] is True  # whether a number is on file, never the number


def test_the_owner_adds_the_call_number_and_never_reads_it_back(store: InMemoryChecks) -> None:
    check = human_check.open_check(store, "u1", billing_payment_id="pay-1", job_id="job-1")
    with TestClient(app) as client:
        response = client.post(
            f"/human-checks/{check['id']}/contact",
            json={"whatsapp": "98765 43210"},
            headers={"Authorization": "Bearer t"},
        )
        bad = client.post(
            f"/human-checks/{check['id']}/contact",
            json={"whatsapp": "call me"},
            headers={"Authorization": "Bearer t"},
        )

    assert response.status_code == 200, response.text
    out = response.json()
    assert out["has_contact"] is True and "contact_whatsapp" not in out
    assert store.rows[check["id"]]["contact_whatsapp"] == "+919876543210"
    assert bad.status_code == 422


def test_spending_a_check_on_linkedin_rejects_a_search_url(store: InMemoryChecks) -> None:
    check = human_check.open_check(store, "u1", billing_payment_id="pay-1", job_id=None)
    with TestClient(app) as client:
        response = client.post(
            f"/human-checks/{check['id']}/linkedin",
            json={"linkedin_url": "https://www.linkedin.com/search/results/people/", "whatsapp": "9876543210"},
            headers={"Authorization": "Bearer t"},
        )
    assert response.status_code == 422


def test_out_of_coins_answers_with_the_shortfall_and_opens_nothing(
    store: InMemoryChecks, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def _refuse(user_id: str, amount: int, action: str, **_kw: Any) -> int:
        raise human_check.xp_service.InsufficientXPError(amount=amount, balance=3000, action=action)

    monkeypatch.setattr(human_check.xp_service, "charge_or_raise", _refuse)
    with TestClient(app) as client:
        response = client.post(
            "/human-checks/linkedin",
            json={"linkedin_url": URL, "whatsapp": "9876543210"},
            headers={"Authorization": "Bearer t"},
        )
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert (detail["code"], detail["cost"], detail["balance"]) == ("insufficient_xp", 5000, 3000)
    assert store.rows == {}


@pytest.mark.parametrize(
    "method, path",
    [
        ("get", "/admin/human-checks"),
        ("post", "/admin/human-checks/x/claim"),
        ("post", "/admin/human-checks/x/deliver"),
        ("post", "/admin/human-checks/x/close-call"),
        ("post", "/admin/payments/x/settle"),
        ("get", "/admin/human-checks/x/document"),
    ],
)
def test_reviewer_routes_need_the_admin_token(method: str, path: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admin_auth.settings, "job_switch_admin_token", "the-token")
    with TestClient(app) as client:
        response = getattr(client, method)(path, headers={"X-Myro-Admin-Token": "wrong"})
    assert response.status_code == 401


def test_claim_needs_the_reviewer_name_set(store: InMemoryChecks, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(admin_auth.settings, "job_switch_admin_token", "the-token")
    monkeypatch.setattr(router_mod.settings, "human_check_reviewer_name", "")
    check = human_check.open_check(store, "u1", billing_payment_id="pay-1", job_id="job-1")
    with TestClient(app) as client:
        response = client.post(f"/admin/human-checks/{check['id']}/claim", headers={"X-Myro-Admin-Token": "the-token"})
    assert response.status_code == 503
    assert store.rows[check["id"]]["status"] == "queued"


def test_a_search_call_on_the_desk_carries_the_buyers_filing_intake(monkeypatch: pytest.MonkeyPatch) -> None:
    """§10.3: the reviewer reads the search call against the role, cities and
    career pages the buyer gave. Other kinds carry nothing extra."""

    class _Query:
        def __init__(self, data: list[dict[str, Any]]) -> None:
            self.data = data

        def select(self, *_a: Any) -> "_Query":
            return self

        def in_(self, _col: str, ids: list[str]) -> "_Query":
            self.data = [r for r in self.data if r["user_id"] in ids]
            return self

        def execute(self) -> "_Query":
            return self

    intakes = [{"user_id": "u1", "target_role": "Product Analyst", "cities": "Pune", "portals": "careers.example.com"}]

    class _Admin:
        def table(self, name: str) -> _Query:
            assert name == "filing_intakes"
            return _Query(list(intakes))

    monkeypatch.setattr(router_mod, "get_supabase_admin", lambda: _Admin())
    rows = [
        {"id": "a", "user_id": "u1", "kind": "search"},
        {"id": "b", "user_id": "u1", "kind": "cv_job"},
    ]

    out = router_mod._with_filing(rows)

    assert out[0]["filing"]["target_role"] == "Product Analyst"
    assert "filing" not in out[1]
