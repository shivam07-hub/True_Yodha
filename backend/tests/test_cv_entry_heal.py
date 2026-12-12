"""A file billed as a paste is retagged on the next visit, not backfilled."""

from __future__ import annotations

from app.services.cv_entry_heal import file_tagged_as_text, heal_loaded
from app.services.cv_workflow import charge_action_for_source
from app.services import forward_pass
from tests.supabase_fake import InMemorySupabase


def test_a_file_source_charges_as_a_file_even_on_the_text_route() -> None:
    assert charge_action_for_source("pdf_upload") == "cv_upload"
    assert charge_action_for_source("linkedin_pdf") == "cv_upload"
    assert charge_action_for_source("text_describe") == "cv_upload_text"
    assert charge_action_for_source("generated_baseline") == "cv_upload_text"


def test_file_tagged_as_text_needs_a_filename_and_the_paste_source() -> None:
    assert file_tagged_as_text("text_describe", {"name": "Ananya.pdf"}) is True
    assert file_tagged_as_text("pdf_upload", {"name": "Ananya.pdf"}) is False
    assert file_tagged_as_text("text_describe", {}) is False
    assert file_tagged_as_text("text_describe", {"name": "  "}) is False


def test_heal_retags_source_and_entry_mode() -> None:
    db = InMemorySupabase(strict_filters=False)
    assert heal_loaded(
        db,  # type: ignore[arg-type]
        "u1",
        {
            "entry_mode": "description",
            "accepted_file_metadata": {"name": "ada.pdf"},
        },
        {"id": 9, "source": "text_describe"},
    ) is True
    assert db.updated["cv_versions"] == [{"source": "pdf_upload"}]
    upserts = [q.payload for q in db.queries if q.op == "upsert"]
    assert upserts and upserts[0]["entry_mode"] == "uploaded_cv"


def test_heal_does_not_rewrite_entry_mode_when_it_already_says_uploaded() -> None:
    db = InMemorySupabase(strict_filters=False)
    assert heal_loaded(
        db,  # type: ignore[arg-type]
        "u1",
        {
            "entry_mode": "uploaded_cv",
            "accepted_file_metadata": {"name": "ada.pdf"},
        },
        {"id": 9, "source": "text_describe"},
    ) is True
    assert [(q.table, q.op, q.payload) for q in db.queries] == [
        ("cv_versions", "update", {"source": "pdf_upload"}),
    ]


def test_heal_is_a_no_op_when_the_record_already_agrees() -> None:
    db = InMemorySupabase(strict_filters=False)
    assert heal_loaded(
        db,  # type: ignore[arg-type]
        "u1",
        {
            "entry_mode": "uploaded_cv",
            "accepted_file_metadata": {"name": "ada.pdf"},
        },
        {"id": 9, "source": "pdf_upload"},
    ) is False
    assert db.queries == []


def test_cv_source_is_a_registered_forward_pass() -> None:
    names = [name for name, _run in forward_pass.PASSES]
    assert "cv_source" in names
