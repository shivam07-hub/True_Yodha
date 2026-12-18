"""Unified CV Versions router — handles every kind of CV Version write.

See CONTEXT.md for the domain vocabulary (CV Version, CV Lineage, Writer Seam).

Endpoints (mounted under /cv):
    GET    /versions[?job_id=...]              list baselines + per-job rows
    POST   /versions                           create deterministic from playground
    POST   /versions/{version_id}/edit         create edited child with {edited_items}

Baseline rows are written by /cv/upload (services/cv_workflow). They are NOT created
via this router — uploads are the only way a baseline enters the system.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from supabase import Client

from app.deps import Principal, get_principal, get_user_db
from app.repositories.cv import (
    CVVersionWriteSpec,
    CVVersionsRepository,
    get_token_cv_repository,
)
from app.services import (
    cv_compose,
    cv_section_order,
    forward_pass,
)
from app.services.job_path._db import _get_job
from app.routers.cv.structured import CVStructuredResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/versions")


# ── Schemas ───────────────────────────────────────────────────────────────────


class CVVersionCreateRequest(BaseModel):
    job_id:       str
    hidden_items: list[str] = []
    section_order: list[str] | None = None
    title:        str | None = None


class CVVersionEditRequest(BaseModel):
    edited_items: dict[str, str]
    title:        str | None = None


class CVVersionStructuredEditRequest(BaseModel):
    cv:    CVStructuredResponse
    title: str | None = None


class FooterMarkRequest(BaseModel):
    hidden: bool


class HiddenItemsRequest(BaseModel):
    hidden_items: list[str] = []
    section_order: list[str] | None = None


class CVVersionResponse(BaseModel):
    id:                   int
    user_version_number:  int
    kind:                 str
    job_id:               str | None
    parent_version_id:    int | None
    baseline_version_id:  int | None
    title:                str | None
    hidden_items:         list[str]
    edited_items:         dict[str, str]
    cv_structured:        dict[str, Any]
    body_text:            str
    polished_text:        str | None
    ai_polished:          bool
    created_at:           datetime
    job_title:            str | None = None
    company_name:         str | None = None
    footer_mark_hidden:   bool = False
    section_order:        list[str] | None = None


class CVVersionListResponse(BaseModel):
    versions: list[CVVersionResponse]


# ── Helpers ───────────────────────────────────────────────────────────────────


def _to_response(row: dict[str, Any]) -> CVVersionResponse:
    job = row.get("jobs") or {}
    return CVVersionResponse(
        id=row["id"],
        user_version_number=row.get("user_version_number") or 1,
        kind=row.get("kind") or "deterministic",
        job_id=row.get("job_id"),
        parent_version_id=row.get("parent_version_id"),
        baseline_version_id=row.get("baseline_version_id"),
        title=row.get("title"),
        hidden_items=row.get("hidden_items") or [],
        edited_items=row.get("edited_items") or {},
        cv_structured=row.get("cv_structured") or {},
        body_text=row.get("body_text") or "",
        polished_text=row.get("polished_text"),
        ai_polished=bool(row.get("ai_polished")),
        created_at=row["created_at"],
        job_title=row.get("job_title") or job.get("job_title"),
        company_name=row.get("company_name") or job.get("company_name"),
        footer_mark_hidden=bool(row.get("footer_mark_hidden")),
        section_order=row.get("section_order"),
    )


def _auto_title(kind: str, n: int) -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    prefix = {
        "deterministic": "v",
        "polished":      "polished v",
        "edited":        "edited v",
    }.get(kind, "v")
    return f"{prefix}{n} · {stamp}"


# ── Endpoints ─────────────────────────────────────────────────────────────────


def _latest_baseline_row(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    best: dict[str, Any] | None = None
    for row in rows:
        if row.get("kind") != "baseline_upload":
            continue
        if best is None or int(row.get("user_version_number") or 0) > int(
            best.get("user_version_number") or 0
        ):
            best = row
    return best


@router.get("", response_model=CVVersionListResponse)
def list_cv_versions(
    job_id: str | None = None,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionListResponse:
    """Return baselines + scoped derivatives for the current user.

    With job_id query param: baselines + rows for that job's company.
    Without: all rows (baselines + every derivative for every job).
    """
    user_id = principal.id
    rows = (
        cv_repo.list_thread_for_job(user_id, job_id)
        if job_id is not None
        else cv_repo.list_all(user_id)
    )
    baseline = _latest_baseline_row(rows)
    if baseline is not None:
        forward_pass.enrich_missing_structured(user_id, baseline=baseline)
    return CVVersionListResponse(versions=[_to_response(r) for r in rows])


@router.post("", response_model=CVVersionResponse, status_code=status.HTTP_201_CREATED)
def create_cv_version(
    body: CVVersionCreateRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
    db: Client = Depends(get_user_db),
) -> CVVersionResponse:
    """Save the playground state onto this job's document (ADR-0025).

    One document per job. When the job already has one, Save PATCHES it — it
    used to mint a new row seeded from the untouched master, which silently
    overwrote the tailored lines a Keep/Take had just landed (prod, 2026-08-30:
    a Save 83 seconds after a weave apply wrote a byte-identical copy of the
    master as the newest row, and the next Take then patched THAT).

    The master seeds the document only the first time, when there is none.
    """
    user_id = principal.id
    baseline = cv_repo.latest_baseline(user_id)
    if baseline is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Upload a baseline CV first.",
        )

    # Validate the job exists / user has access (RLS-enforced).
    _get_job(db, body.job_id)

    order = (
        cv_section_order.normalize_section_order(body.section_order)
        if body.section_order is not None else None
    )
    document = cv_repo.job_document(user_id, body.job_id)
    if document is not None:
        structured = document.get("cv_structured") or {}
        return _to_response(cv_repo.update_job_draft(
            int(document["id"]), user_id,
            cv_structured=structured,
            body_text=cv_compose.render_deterministic(
                structured,
                hidden_items=body.hidden_items,
                edited_items=None,
                section_order=body.section_order,
            ),
            title=body.title or None,
            hidden_items=body.hidden_items,
            section_order=order,
        ))

    structured = baseline.get("cv_structured") or {}
    body_text = cv_compose.render_deterministic(
        structured,
        hidden_items=body.hidden_items,
        edited_items=None,
        section_order=body.section_order,
    )
    next_n = cv_repo.next_user_version_number(user_id)
    spec = CVVersionWriteSpec(
        kind="deterministic",
        job_id=body.job_id,
        parent_version_id=baseline["id"],
        body_text=body_text,
        cv_structured=structured,
        hidden_items=body.hidden_items,
        section_order=order,
        title=body.title or _auto_title("deterministic", next_n),
        snapshot_hash=cv_compose.item_id("save", next_n, body_text),
        confidence_label="user-curated",
    )
    return _to_response(cv_repo.create(user_id, spec))


@router.post(
    "/{version_id}/structured",
    response_model=CVVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def edit_cv_version_structured(
    version_id: int,
    body: CVVersionStructuredEditRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Create an editable child from a job-specific structured CV draft.

    Submitted/history rows stay immutable: mobile editing always appends a new
    child and leaves the parent available in the CV Hub.
    """
    user_id = principal.id
    parent = cv_repo.find(version_id, user_id)
    if not parent:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent CV version not found.")
    if not parent.get("job_id"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use the Main CV editor for your Main CV.")

    structured = body.cv.model_dump()
    hidden_items = parent.get("hidden_items") or []
    body_text = cv_compose.render_deterministic(
        structured,
        hidden_items=hidden_items,
        edited_items=None,
    )
    next_n = cv_repo.next_user_version_number(user_id)
    spec = CVVersionWriteSpec(
        kind="edited",
        job_id=parent["job_id"],
        parent_version_id=parent["id"],
        body_text=body_text,
        polished_text=body_text,
        cv_structured=structured,
        hidden_items=hidden_items,
        title=body.title or _auto_title("edited", next_n),
        snapshot_hash=cv_compose.item_id("structured_edit", next_n, body_text),
        confidence_label="user-edited",
    )
    return _to_response(cv_repo.create(user_id, spec))


@router.patch("/{version_id}/hidden-items", response_model=CVVersionResponse)
def update_cv_version_hidden_items(
    version_id: int,
    body: HiddenItemsRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Auto-save the playground projection (which bullets are shown for this job)
    in place on the job's deterministic working draft.

    Option C drops the explicit Save button — hide/show edits persist as the user
    works. Only a job-scoped deterministic draft is mutable here; submitted /
    edited / polished snapshots stay immutable (CVJT1). The body_text is recomputed
    from the draft's structured snapshot so the stored copy matches the projection.
    """
    user_id = principal.id
    version = cv_repo.find(version_id, user_id)
    if not version:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "CV version not found.")
    # Any kind, as long as it belongs to a job (ADR-0025). A polished tailored
    # CV is still this job's document, and its layout must stay auto-savable.
    if not version.get("job_id"):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Only a job-specific document can be auto-saved in place.",
        )
    body_text = cv_compose.render_deterministic(
        version.get("cv_structured") or {},
        hidden_items=body.hidden_items,
        edited_items=None,
        section_order=body.section_order if body.section_order is not None
        else version.get("section_order"),
    )
    order = (
        cv_section_order.normalize_section_order(body.section_order)
        if body.section_order is not None else None
    )
    row = cv_repo.update_hidden_items(
        version_id, user_id, body.hidden_items, body_text, section_order=order,
    )
    return _to_response(row)


class LinePhrasing(BaseModel):
    """The one line this patch reworded, so the reservoir can keep the material."""
    old_text: str
    new_text: str


class JobDraftPatchRequest(BaseModel):
    cv_structured: dict[str, Any]
    phrasing: LinePhrasing | None = None


def _mirror_job_reword_to_reservoir(
    cv_repo: CVVersionsRepository,
    user_id: str,
    phrasing: LinePhrasing,
) -> None:
    """Keep a job-scoped reword as an ALTERNATE phrasing in the reservoir.

    The master's wording does not move — this line was written for one JD. But a
    reword is often where the user remembers real work, so the text has to survive
    somewhere they can find it (Stories). Best-effort: the draft patch has already
    landed and a reservoir hiccup must never fail it.

    It no longer locates the bullet first: the repository finds the point by its
    text. Locating it here only ever produced a positional anchor that had to
    match, and never did — `source="tailor"` had written zero rows."""
    try:
        cv_repo.append_phrasing(
            user_id,
            phrasing.old_text,
            phrasing.new_text,
            source="tailor",
            canonical=False,
        )
    except Exception:  # noqa: BLE001 — shadow mirror, never block the paper write
        logger.info("reservoir alternate skipped (best-effort) for user=%s", user_id)


@router.patch("/{version_id}/job-draft", response_model=CVVersionResponse)
def patch_job_draft(
    version_id: int,
    body: JobDraftPatchRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Reorder roles (or any structured paper write) on this job's working draft.
    The living master is untouched."""
    user_id = principal.id
    version = cv_repo.find(version_id, user_id)
    if not version:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "CV version not found.")
    # Any kind, as long as it belongs to a job: the document is whatever last
    # wrote to that job's paper (ADR-0025), and a polished tailored CV must stay
    # patchable. A master CV has no job_id.
    if not version.get("job_id"):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Only a job-specific document can be patched in place.",
        )
    body_text = cv_compose.render_deterministic(
        body.cv_structured,
        hidden_items=version.get("hidden_items") or [],
        edited_items=None,
        section_order=version.get("section_order"),
    )
    row = cv_repo.update_job_draft(
        version_id, user_id,
        cv_structured=body.cv_structured, body_text=body_text,
    )
    if body.phrasing:
        _mirror_job_reword_to_reservoir(cv_repo, user_id, body.phrasing)
    return _to_response(row)


@router.post("/promote-master", response_model=CVVersionResponse)
def promote_projection_to_master(
    body: HiddenItemsRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Make a projection (its hidden_items) the living master's shape.

    Delta-4 (project_living_cv_delta4): the CV a user just applied with becomes
    their one living master, so it persists + seeds every future tailoring. The
    master's content is unchanged — only which bullets it shows. Every new job
    thread already hydrates its initial hidden_items from the master, so the
    applied shape auto-propagates. 404 if no baseline exists yet.
    """
    row = cv_repo.set_master_hidden_items(principal.id, body.hidden_items)
    return _to_response(row)


class RestoreMasterRequest(BaseModel):
    cv:           CVStructuredResponse
    hidden_items: list[str] = []


@router.post("/restore-master", response_model=CVVersionResponse)
def restore_master(
    body: RestoreMasterRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Make a past applied CV the living master again (Delta-4 restore).

    Overwrites the master's content + shape with the chosen version. The prior
    master is preserved in cv_master_revisions by update_master, so a restore is
    itself reversible. project_living_cv_delta4.
    """
    structured = body.cv.model_dump()
    body_text = cv_compose.render_deterministic(
        structured, hidden_items=body.hidden_items, edited_items=None,
    )
    row = cv_repo.update_master(
        principal.id,
        body_text=body_text,
        cv_structured=structured,
        snapshot_hash=cv_compose.item_id("restore", 0, body_text),
        hidden_items=body.hidden_items,
    )
    return _to_response(row)


@router.patch("/{version_id}/footer-mark", response_model=CVVersionResponse)
def set_footer_mark(
    version_id: int,
    body: FooterMarkRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Toggle the Myro footer mark on a CV Version (certified ⇄ un-certified)."""
    row = cv_repo.set_footer_mark(version_id, principal.id, body.hidden)
    return _to_response(row)


@router.post(
    "/{version_id}/edit",
    response_model=CVVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def edit_cv_version(
    version_id: int,
    body: CVVersionEditRequest,
    principal: Principal = Depends(get_principal),
    cv_repo: CVVersionsRepository = Depends(get_token_cv_repository),
) -> CVVersionResponse:
    """Create a new child version with edited polished bullets.

    Baselines and pure-deterministic rows are not directly editable — polish them
    first. Edits operate on the polished_text via string replace.
    """
    user_id = principal.id
    parent = cv_repo.find(version_id, user_id)
    if not parent:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Parent CV version not found.",
        )
    if parent.get("kind") not in ("polished", "edited"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only polished or edited versions can be further edited. Polish first.",
        )
    parent_polished = parent.get("polished_text") or ""
    if not parent_polished:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parent version has no polished text to edit.",
        )

    merged_edits: dict[str, str] = {**(parent.get("edited_items") or {}), **body.edited_items}
    new_polished = parent_polished
    for old, new in body.edited_items.items():
        if not old or not new:
            continue
        new_polished = new_polished.replace(old, new)

    next_n = cv_repo.next_user_version_number(user_id)
    spec = CVVersionWriteSpec(
        kind="edited",
        job_id=parent.get("job_id"),
        parent_version_id=parent["id"],
        body_text=parent.get("body_text") or "",
        cv_structured=parent.get("cv_structured") or {},
        polished_text=new_polished,
        hidden_items=parent.get("hidden_items") or [],
        edited_items=merged_edits,
        title=body.title or _auto_title("edited", next_n),
        snapshot_hash=cv_compose.item_id("edit", next_n, new_polished),
        confidence_label="user-edited",
        proof_count=int(parent.get("proof_count") or 0),
        ai_polished=bool(parent.get("ai_polished")),
    )
    return _to_response(cv_repo.create(user_id, spec))
