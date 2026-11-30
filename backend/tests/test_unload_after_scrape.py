"""Every published scrape is followed by an unload (Shivam, 2026-11-30).

The laptop agent runs hourly and drains once per scrape, an hour after it
finished: a closure is deletable one hour after it is written. The archive stays
offline on the laptop, so it costs nothing and moves to Shivam's own drive.
"""
from __future__ import annotations

import plistlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest

from scripts import unload_closed_jobs as script

FINISHED = datetime(2026, 11, 30, 4, 10, 9, tzinfo=timezone.utc)
LATEST = {"feed_run_id": "run-1130", "completed_at": FINISHED.isoformat()}
PLIST = Path(__file__).resolve().parents[1] / "scripts/launchd/com.myro.unload-after-scrape.plist"


def test_a_scrape_is_unloaded_an_hour_after_it_finishes() -> None:
    assert script.scrape_to_unload(LATEST, None, FINISHED + timedelta(minutes=30)) is None
    assert script.scrape_to_unload(LATEST, None, FINISHED + timedelta(minutes=66)) == "run-1130"


def test_a_scrape_is_unloaded_once() -> None:
    later = FINISHED + timedelta(hours=5)
    assert script.scrape_to_unload(LATEST, "run-1130", later) is None
    assert script.scrape_to_unload(LATEST, "run-1129", later) == "run-1130"


def test_no_published_scrape_unloads_nothing() -> None:
    assert script.scrape_to_unload(None, None, FINISHED) is None
    assert script.scrape_to_unload({"feed_run_id": "run-x", "completed_at": None}, None, FINISHED) is None


@pytest.mark.parametrize("drain_fails", [False, True])
def test_the_scrape_is_marked_done_only_after_its_drain(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, drain_fails: bool
) -> None:
    """A drain that dies must run again next hour, not be skipped as done."""
    monkeypatch.setenv("JOB_UNLOAD_ARCHIVE_DIR", str(tmp_path))
    monkeypatch.setattr(script, "create_client", lambda *_a, **_k: object())
    monkeypatch.setattr(script, "_latest_scrape", lambda _db: LATEST)

    def _drain(*_a: Any) -> int:
        if drain_fails:
            raise RuntimeError("57014")
        return 2409

    monkeypatch.setattr(script, "drain", _drain)
    state = tmp_path / script.LAST_SCRAPE_FILE

    if drain_fails:
        with pytest.raises(RuntimeError):
            script.main(["--after-scrape"])
        assert not state.exists()
    else:
        script.main(["--after-scrape"])
        assert state.read_text().strip() == "run-1130"


def test_the_laptop_agent_runs_the_after_scrape_drain_hourly() -> None:
    agent = plistlib.loads(PLIST.read_bytes())

    assert agent["ProgramArguments"][-3:] == ["-m", "scripts.unload_closed_jobs", "--after-scrape"]
    assert agent["StartInterval"] == 3600
    assert agent["RunAtLoad"] is True
    # Offline archive: a local directory, never a bucket.
    archive = agent["EnvironmentVariables"]["JOB_UNLOAD_ARCHIVE_DIR"]
    assert archive.startswith("/") and "://" not in archive
