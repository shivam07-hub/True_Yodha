"""job_archive_v1 files written before a closed listing is deleted.

Same JSON + CSV shape as the 2026-07-15 / 2026-08-13 laptop unloads, so a
later restore can put the rows back into `jobs`. Disk only — not Storage.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import os
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

from supabase import Client

from app.services.listing_time import SEED_COLUMN

log = logging.getLogger(__name__)

ARCHIVE_FORMAT = "job_archive_v1"
# Same columns as firecrawl export_job_archive.py, minus `embedding` (PostgREST
# 400s that filter) so a restore can stand the old corpus back up.
JOB_COLUMNS = (
    "job_id,job_title,job_description,company_name,industry,location,apply_url,"
    "main_skills,side_skills,batch_date,first_seen,"
    f"{SEED_COLUMN},is_active,"
    "change_fingerprint,role_domain,industry_group,location_city,report_count,"
    "location_raw,location_country,location_mode,location_quality,locations,"
    "job_summary,date_posted,seniority_level,work_mode,min_years_experience,"
    "max_years_experience,ingestion_source,source_platform,quality_status,"
    "source_url,listing_confidence,last_verified_live_at,"
    "last_verification_attempt_at,consecutive_complete_misses,confidence_reason,"
    "quarantined_at,quarantine_until,deletion_eligible_at,retired_at,"
    "reactivated_at,lifecycle_updated_at,company_id,last_source_run_id,"
    "source_content_hash,enriched_source_hash,job_content_hash,"
    "enrichment_status,enrichment_model,enrichment_version,"
    "enrichment_queued_at,enrichment_started_at,enriched_at,"
    "enrichment_last_error,enrichment_priority_requested_at,"
    "last_conclusive_verification_at,consecutive_verify_failures"
)
_IN_CHUNK = 40


def write_archive_bundle(
    jobs: list[dict[str, Any]],
    skill_edges: list[dict[str, Any]],
    output_dir: Path,
    *,
    created_at: datetime,
) -> dict[str, Any]:
    """Write archive_jobs.json, archive_job_skills.json, CSV, and manifest."""
    output_dir.mkdir(parents=True, exist_ok=True)
    jobs_path = output_dir / "archive_jobs.json"
    skills_path = output_dir / "archive_job_skills.json"
    csv_path = output_dir / "archive_jobs.csv"
    jobs_path.write_text(json.dumps(jobs, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    skills_path.write_text(
        json.dumps(skill_edges, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    csv_path.write_text(_jobs_csv(jobs), encoding="utf-8")
    by_company: Counter[str] = Counter(str(job.get("company_name") or "Unknown") for job in jobs)
    manifest = {
        "archive_format": ARCHIVE_FORMAT,
        "project_ref": "gipvxuugajkugntwkeiz",
        "created_at_utc": created_at.isoformat(),
        "selector": (
            "listing_confidence=closed AND deletion_eligible_at<=now() "
            "AND quarantine elapsed "
            "AND job_id absent from user_job_matches, job_applications, "
            "job_feedback_events, job_reports"
        ),
        "jobs": {
            "count": len(jobs),
            "distinct_companies": len(by_company),
            "sha256": _sha256(jobs_path),
        },
        "job_skills": {"count": len(skill_edges), "sha256": _sha256(skills_path)},
        "csv": {"sha256": _sha256(csv_path)},
    }
    (output_dir / "archive_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return manifest


#: (deletion_eligible_at, job_id) of the last due closed row a window read.
Cursor = tuple[str, str]


@dataclass(frozen=True)
class UnloadBatch:
    deleted: int
    #: Where the next window starts; ``None`` once nothing is left to read.
    cursor: Cursor | None


def unload(
    db: Client,
    *,
    limit: int = 150,
    archive_dir: Path | None = None,
    after: Cursor | None = None,
) -> UnloadBatch:
    """Archive the deletable listings in the next window, then delete them.

    ``list_due_closed_jobs`` reads up to ``limit`` due closed rows after
    ``after`` and flags the ones a person has history on. Those stay; the
    cursor still moves past them, so a drain reads each held listing once.
    No durable directory means do not read or delete: Railway leaves
    ``JOB_UNLOAD_ARCHIVE_DIR`` unset. A disk failure raises before any delete.
    """
    root = archive_dir if archive_dir is not None else _env_archive_dir()
    if root is None:
        log.info("metric job_unload.skipped reason=no_persistent_disk")
        return UnloadBatch(0, None)
    capped = max(1, min(limit, 1000))
    params: dict[str, Any] = {"p_limit": capped}
    if after is not None:
        params["p_after_at"], params["p_after_id"] = after
    window = [
        row
        for row in db.rpc("list_due_closed_jobs", params).execute().data or []
        if isinstance(row, dict) and row.get("job_id")
    ]
    if not window:
        return UnloadBatch(0, None)
    cursor = (str(window[-1]["deletion_eligible_at"]), str(window[-1]["job_id"]))
    ids = [str(row["job_id"]) for row in window if row.get("deletable")]
    if not ids:
        return UnloadBatch(0, cursor)
    jobs = _fetch_jobs(db, ids)
    archived_ids = [str(job["job_id"]) for job in jobs if job.get("job_id")]
    if not archived_ids:
        log.error("metric job_unload.fetch_empty listed=%d", len(ids))
        return UnloadBatch(0, cursor)
    skills = _fetch_skills(db, archived_ids)
    stamp = datetime.now(timezone.utc)
    batch = stamp.strftime("%Y%m%dT%H%M%SZ") + "-" + uuid4().hex[:8]
    output_dir = root / stamp.strftime("%Y-%m-%d") / batch
    write_archive_bundle(jobs, skills, output_dir, created_at=stamp)
    # Applications keep the job_id; match rows CASCADE off jobs. Clear the
    # pointer here so we do not need a dashboard ALTER to finish a drain.
    _freeze_feed_presence(db, jobs)
    _clear_application_match_pointers(db, archived_ids)
    deleted = (
        db.rpc(
            "retire_closed_jobs",
            {"p_limit": capped, "p_job_ids": archived_ids},
        ).execute().data
        or []
    )
    log.info(
        "metric job_unload.archived jobs=%d skills=%d deleted=%d dir=%s",
        len(jobs), len(skills), len(deleted), output_dir,
    )
    return UnloadBatch(len(deleted), cursor)


def _env_archive_dir() -> Path | None:
    raw = os.getenv("JOB_UNLOAD_ARCHIVE_DIR")
    if not raw:
        return None
    return Path(raw)


def _freeze_feed_presence(db: Client, jobs: list[dict[str, Any]]) -> None:
    """One seen_live row so Ghost Index still has last_in_feed after DELETE."""
    rows: list[dict[str, Any]] = []
    for job in jobs:
        job_id = job.get("job_id")
        stamp = job.get("last_verified_live_at")
        if not job_id or not stamp:
            continue
        rows.append(
            {
                "job_id": str(job_id),
                "observer": "scraper",
                "result": "seen_live",
                "strength": "strong",
                "observed_at": stamp,
                "evidence": {"source": "retire_freeze"},
                "verifier_version": "thin-ledger-v1",
            }
        )
    for start in range(0, len(rows), _IN_CHUNK):
        db.table("job_listing_observations").insert(rows[start : start + _IN_CHUNK]).execute()


def _clear_application_match_pointers(db: Client, ids: list[str]) -> None:
    for start in range(0, len(ids), _IN_CHUNK):
        chunk = ids[start : start + _IN_CHUNK]
        (
            db.table("job_applications")
            .update({"match_id": None})
            .in_("job_id", chunk)
            .execute()
        )


def _fetch_jobs(db: Client, ids: list[str]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for start in range(0, len(ids), _IN_CHUNK):
        chunk = ids[start : start + _IN_CHUNK]
        batch = (
            db.table("jobs")
            .select(JOB_COLUMNS)
            .in_("job_id", chunk)
            .execute()
            .data
            or []
        )
        rows.extend(batch)
    return rows


def _fetch_skills(db: Client, ids: list[str]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for start in range(0, len(ids), _IN_CHUNK):
        chunk = ids[start : start + _IN_CHUNK]
        batch = (
            db.table("job_skills")
            .select("job_id,skill_id,is_primary,required_level")
            .in_("job_id", chunk)
            .execute()
            .data
            or []
        )
        rows.extend(batch)
    return rows


def _jobs_csv(jobs: list[dict[str, Any]]) -> str:
    fields = (
        "job_id", "job_title", "company_name", "listing_confidence",
        SEED_COLUMN, "apply_url", "location",
    )
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for job in jobs:
        writer.writerow({key: job.get(key) or "" for key in fields})
    return buf.getvalue()


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    digest.update(path.read_bytes())
    return digest.hexdigest()
