"""Self-tests for the shared InMemorySupabase test adapter (ADR-0028)."""

from __future__ import annotations

import pytest

from tests.supabase_fake import InMemorySupabase


def test_select_filters_orders_limits_and_counts() -> None:
    db = InMemorySupabase({
        "jobs": [
            {"job_id": "j1", "company": "Acme", "score": 3.2, "closed_at": None},
            {"job_id": "j2", "company": "Acme", "score": 4.5, "closed_at": None},
            {"job_id": "j3", "company": "Beta", "score": 4.8, "closed_at": "2026-12-01"},
        ]
    })

    res = (
        db.table("jobs")
        .select("*", count="exact")
        .eq("company", "Acme")
        .is_("closed_at", "null")
        .order("score", desc=True)
        .limit(1)
        .execute()
    )
    assert res.count == 2
    assert [r["job_id"] for r in res.data] == ["j2"]


def test_insert_upsert_update_and_delete_mutate_in_memory_tables() -> None:
    db = InMemorySupabase({"cv_versions": [{"id": 1, "user_id": "u1", "hidden_items": []}]})

    db.table("cv_versions").update({"hidden_items": ["b1"]}).eq("id", 1).eq("user_id", "u1").execute()
    assert db.tables["cv_versions"][0]["hidden_items"] == ["b1"]
    assert db.updated["cv_versions"] == [{"hidden_items": ["b1"]}]

    db.table("cv_versions").upsert(
        {"id": 1, "user_id": "u1", "hidden_items": ["b1", "b2"]},
        on_conflict="id",
    ).execute()
    assert len(db.tables["cv_versions"]) == 1
    assert db.tables["cv_versions"][0]["hidden_items"] == ["b1", "b2"]

    removed = db.table("cv_versions").delete().eq("id", 1).execute()
    assert len(removed.data) == 1
    assert db.tables["cv_versions"] == []


def test_rpc_records_calls_dispatches_handlers_and_raises_exceptions() -> None:
    db = InMemorySupabase(
        rpcs={
            "echo": lambda params: [{"seen": params["x"]}],
            "boom": RuntimeError("db down"),
        }
    )

    assert db.rpc("echo", {"x": 42}).execute().data == [{"seen": 42}]
    assert db.rpc_calls == [("echo", {"x": 42})]

    with pytest.raises(RuntimeError, match="db down"):
        db.rpc("boom", {}).execute()
