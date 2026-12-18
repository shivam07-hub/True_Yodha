"""PR-3 — living-master autosave (CVVersionsRepository.update_master).

Verifies the non-destructive mutate path: snapshot the current master into
cv_master_revisions, then UPDATE the master row in place with recompute reset.
"""
import pytest
from fastapi import HTTPException

from app.repositories.cv import CVVersionsRepository
from tests.supabase_fake import InMemorySupabase


def _structured(summary: str) -> dict:
    """A full contract payload. `update_master` rejects a partial one — a half-written
    `cv_structured` is what left six users' CV page 500ing on every load."""
    return {
        "contact": {"name": "", "title": "", "email": "", "phone": "", "location": "", "linkedin": ""},
        "summary": summary,
        "education": [],
        "experience": [],
        "projects": [],
        "skills_line": None,
        "achievements": [],
        "certs": [],
    }


def test_update_master_snapshots_then_mutates() -> None:
    db = InMemorySupabase(
        {
            "cv_versions": [
                {
                    "id": 42,
                    "user_id": "u1",
                    "kind": "baseline_upload",
                    "user_version_number": 7,
                    "body_text": "old body",
                    "cv_structured": _structured("old"),
                    "snapshot_hash": "oldhash",
                }
            ],
            "cv_master_revisions": [{"revision_number": 2}],  # → next is 3
        },
        strict_filters=False,
    )
    repo = CVVersionsRepository(db)  # type: ignore[arg-type]

    updated = repo.update_master(
        "u1",
        body_text="new body",
        cv_structured=_structured("new"),
        snapshot_hash="newhash",
    )

    # 1. Prior content snapshotted before overwrite.
    snap = db.inserted["cv_master_revisions"][0]
    assert snap["master_version_id"] == 42
    assert snap["revision_number"] == 3
    assert snap["body_text"] == "old body"
    assert snap["cv_structured"] == _structured("old")

    # 2. Master mutated in place + recompute reset for the shimmer.
    upd = db.updated["cv_versions"][0]
    assert upd["body_text"] == "new body"
    assert upd["cv_structured"] == _structured("new")
    assert upd["recompute_finished_at"] is None
    assert upd["confidence_label"] == "user-edited"
    assert updated["id"] == 42


def test_update_master_404_without_baseline() -> None:
    db = InMemorySupabase({"cv_versions": []}, strict_filters=False)
    repo = CVVersionsRepository(db)  # type: ignore[arg-type]
    with pytest.raises(HTTPException) as exc:
        repo.update_master("u1", body_text="x", cv_structured=_structured("new"))
    assert exc.value.status_code == 404


def test_update_master_refuses_to_replace_the_cv_with_an_empty_one() -> None:
    """An autosave carrying no content would overwrite the master and the
    `body_text` rendered from it with nothing. Refused before anything is written."""
    db = InMemorySupabase(
        {"cv_versions": [{"id": 9, "user_id": "u1", "body_text": "b", "cv_structured": _structured("old")}],
         "cv_master_revisions": []},
        strict_filters=False,
    )
    repo = CVVersionsRepository(db)  # type: ignore[arg-type]
    for empty in ({}, _structured("") | {"summary": None}):
        with pytest.raises(HTTPException) as exc:
            repo.update_master("u1", body_text="", cv_structured=empty)
        assert exc.value.status_code == 409
    assert not db.inserted.get("cv_master_revisions")
    assert not db.updated.get("cv_versions")


def test_first_revision_number_is_one() -> None:
    db = InMemorySupabase(
        {
            "cv_versions": [
                {"id": 9, "user_id": "u1", "body_text": "b", "cv_structured": {}, "snapshot_hash": None}
            ],
            "cv_master_revisions": [],
        },
        strict_filters=False,
    )
    repo = CVVersionsRepository(db)  # type: ignore[arg-type]
    repo.update_master("u1", body_text="n", cv_structured=_structured("new"))
    assert db.inserted["cv_master_revisions"][0]["revision_number"] == 1
