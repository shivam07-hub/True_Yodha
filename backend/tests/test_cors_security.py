import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.security.cors import install_cors


def _app() -> FastAPI:
    test_app = FastAPI()
    install_cors(
        test_app,
        ["https://himyro.com", "https://www.himyro.com"],
    )

    @test_app.get("/resource")
    def resource() -> dict[str, bool]:
        return {"ok": True}

    return test_app


def test_preflight_allows_only_the_configured_frontend_origin() -> None:
    with TestClient(_app()) as client:
        allowed = client.options(
            "/resource",
            headers={
                "Origin": "https://himyro.com",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization",
            },
        )
        rejected = client.options(
            "/resource",
            headers={
                "Origin": "https://attacker.example",
                "Access-Control-Request-Method": "GET",
            },
        )

    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "https://himyro.com"
    assert rejected.status_code == 400
    assert "access-control-allow-origin" not in rejected.headers


def test_the_reviewer_desk_can_send_the_admin_token_from_an_allowed_origin_only() -> None:
    """/admin/checks sends X-Myro-Admin-Token from the browser. Without it in
    the preflight allow-list the browser drops the request before the token is
    ever checked; with it, a foreign origin is still refused."""
    with TestClient(_app()) as client:
        allowed = client.options(
            "/resource",
            headers={
                "Origin": "https://himyro.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-Myro-Admin-Token, Content-Type",
            },
        )
        foreign = client.options(
            "/resource",
            headers={
                "Origin": "https://attacker.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-Myro-Admin-Token",
            },
        )

    assert allowed.status_code == 200
    assert "x-myro-admin-token" in allowed.headers["access-control-allow-headers"].lower()
    assert foreign.status_code == 400
    assert "access-control-allow-origin" not in foreign.headers


def test_browser_can_read_operational_error_headers() -> None:
    with TestClient(_app()) as client:
        response = client.get(
            "/resource",
            headers={"Origin": "https://www.himyro.com"},
        )

    exposed = response.headers["access-control-expose-headers"].lower()
    assert "x-correlation-id" in exposed
    assert "retry-after" in exposed


def test_wildcard_origin_is_rejected() -> None:
    with pytest.raises(ValueError, match="wildcard"):
        install_cors(FastAPI(), ["*"])


def test_a_vercel_preview_origin_is_refused() -> None:
    """Origins are an exact list. The Vercel previews and their pattern were
    retired with `Develop` (2026-12-02); a preview build calling the API is
    turned away like any other foreign origin."""
    with TestClient(_app()) as client:
        refused = client.options(
            "/resource",
            headers={
                "Origin": "https://truemirror-k3f9xq2ab-myro.vercel.app",
                "Access-Control-Request-Method": "GET",
            },
        )

    assert refused.status_code == 400


def test_policy_requires_an_origin() -> None:
    with pytest.raises(ValueError, match="At least one"):
        install_cors(FastAPI(), [])


def test_refused_preflight_names_the_origin_it_turned_away(caplog) -> None:
    """A refusal must be attributable.

    Prod showed `OPTIONS /users/me 400` with no way to tell whether that was an
    attacker, a stale bookmark, a Vercel preview aimed at the prod API, or a
    client we had just broken — Starlette answers a disallowed preflight with a
    bare 400 and logs nothing. The policy stays exactly as strict; it just says
    what it refused.
    """
    with caplog.at_level("WARNING", logger="uvicorn.error"):
        with TestClient(_app()) as client:
            response = client.options(
                "/resource",
                headers={
                    "Origin": "https://truemirror-abc123.vercel.app",
                    "Access-Control-Request-Method": "GET",
                },
            )

    assert response.status_code == 400
    assert "metric cors.preflight_refused" in caplog.text
    assert "https://truemirror-abc123.vercel.app" in caplog.text


def test_allowed_preflight_logs_nothing(caplog) -> None:
    with caplog.at_level("WARNING", logger="uvicorn.error"):
        with TestClient(_app()) as client:
            response = client.options(
                "/resource",
                headers={
                    "Origin": "https://himyro.com",
                    "Access-Control-Request-Method": "GET",
                },
            )

    assert response.status_code == 200
    assert "cors.preflight_refused" not in caplog.text
