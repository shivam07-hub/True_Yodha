#!/usr/bin/env python3
"""Archive due closed listings to disk, then delete those ids.

From backend/ with the venv and .env loaded:
    JOB_UNLOAD_ARCHIVE_DIR=/absolute/path python -m scripts.unload_closed_jobs
    JOB_UNLOAD_ARCHIVE_DIR=/absolute/path python -m scripts.unload_closed_jobs --after-scrape

``--after-scrape`` is the laptop agent's hourly call
(``scripts/launchd/com.myro.unload-after-scrape.plist``). It drains once per
published scrape, an hour after that scrape finished, so the scrape's closures
are past their one-hour quarantine. The archive stays offline on this machine,
free, for Shivam to move to his own drive (2026-11-30); no model runs anywhere
on this path (``tests/test_unload_calls_no_model.py``).
"""
from __future__ import annotations

import argparse
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app.config import settings
from app.services.job_unload_archive import unload
from supabase import Client, create_client
from supabase.lib.client_options import ClientOptions

#: A closure becomes deletable one hour after it is written; the scrape writes
#: its closures before it finishes, so an hour past the finish covers them all.
QUARANTINE_WAIT = timedelta(minutes=65)
#: The last scrape this machine unloaded after, by `feed_run_id`.
LAST_SCRAPE_FILE = ".last_scrape_unloaded"


def scrape_to_unload(
    latest: dict[str, Any] | None, last_unloaded: str | None, now: datetime
) -> str | None:
    """The published scrape whose closures are now due and not yet unloaded."""
    if not latest or not latest.get("feed_run_id") or not latest.get("completed_at"):
        return None
    run_id = str(latest["feed_run_id"])
    if run_id == last_unloaded:
        return None
    finished = datetime.fromisoformat(str(latest["completed_at"]))
    if now - finished < QUARANTINE_WAIT:
        return None
    return run_id


def _latest_scrape(db: Client) -> dict[str, Any] | None:
    rows = (
        db.table("job_source_runs")
        .select("feed_run_id, completed_at")
        .not_.is_("completed_at", "null")
        .order("completed_at", desc=True)
        .limit(1)
        .execute()
    ).data or []
    return rows[0] if rows else None


def drain(db: Client, root: Path, batch_size: int) -> int:
    total = 0
    cursor = None
    while True:
        for attempt in range(1, 4):
            try:
                batch = unload(db, limit=batch_size, archive_dir=root, after=cursor)
                break
            except Exception as exc:
                print(f"retry={attempt} err={type(exc).__name__}: {exc}", flush=True)
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
        total += batch.deleted
        print(f"batch={batch.deleted} total={total} cursor={batch.cursor}", flush=True)
        if batch.cursor is None:
            return total
        cursor = batch.cursor


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--after-scrape",
        action="store_true",
        help="drain only once per published scrape, an hour after it finished",
    )
    args = parser.parse_args(argv)
    raw = os.getenv("JOB_UNLOAD_ARCHIVE_DIR")
    if not raw:
        raise SystemExit("set JOB_UNLOAD_ARCHIVE_DIR to a real directory")
    root = Path(raw).expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True)
    # The app client caps reads at 8s. Closed-row listing + JD fetch and
    # retire_closed_jobs need more than that on Nano.
    db = create_client(
        settings.supabase_url,
        settings.supabase_service_key,
        ClientOptions(postgrest_client_timeout=120),
    )
    stamp = datetime.now(timezone.utc)
    run_id = None
    if args.after_scrape:
        state = root / LAST_SCRAPE_FILE
        last = state.read_text().strip() if state.exists() else None
        run_id = scrape_to_unload(_latest_scrape(db), last, stamp)
        if run_id is None:
            print(f"{stamp:%Y-%m-%dT%H:%MZ} nothing due: no new scrape an hour past its finish", flush=True)
            return
        print(f"{stamp:%Y-%m-%dT%H:%MZ} scrape={run_id} unloading", flush=True)
    total = drain(db, root, int(os.getenv("JOB_UNLOAD_BATCH", "150")))
    if run_id is not None:
        # Written only after the drain finished: a failed drain retries next hour.
        (root / LAST_SCRAPE_FILE).write_text(run_id + "\n")
    print(f"done total={total} dir={root}", flush=True)


if __name__ == "__main__":
    main()
