"""The skill-floor dead-man counts the stall, never the backlog.

2026-12-05: the daily closer's count of the skill-floor gap hit the server's 8s
statement_timeout (57014). It counted all 14,920 jobs Stage A had tried and
found no skill in — 10,562 heap pages, 7.1s cold — to answer a question about
the jobs Stage A had never tried (0). The harvest swallowed the error, so
`dead_man:skill_floor` could neither open nor close. The alarm went blind on
rows it never alarms on.

Both alarm readers (the closer and the web heartbeat) now read
`count_jobs_awaiting_stage_a()`, whose cost is the stall's size. The backlog
count stays for the drain CLI's report.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from app.notice.board import NoticeBook
from app.services import skill_floor

_MIGRATIONS = Path(__file__).parents[2] / "database/migrations"
_INDEX = _MIGRATIONS / "20261205130000_floorless_live_index.sql"
_ALARM = _MIGRATIONS / "20261205131000_skill_floor_alarm_reads_the_stall.sql"

_STALL = "count_jobs_awaiting_stage_a"
_BACKLOG = "count_jobs_missing_skill_floor"


class _Result:
    def __init__(self, data: Any) -> None:
        self.data = data


class _Call:
    def __init__(self, data: Any) -> None:
        self._data = data

    def execute(self) -> _Result:
        return _Result(self._data)


class _StallOnlyDB:
    """Answers the stall count; any other read is a test failure."""

    def __init__(self, awaiting: int) -> None:
        self._awaiting = awaiting
        self.rpc_calls: list[str] = []

    def rpc(self, name: str, _params: dict[str, Any]) -> _Call:
        self.rpc_calls.append(name)
        if name != _STALL:
            raise AssertionError(f"the alarm read {name}, which counts the backlog")
        return _Call(self._awaiting)


def _body(sql: str, name: str) -> str:
    return sql.split(f"CREATE OR REPLACE FUNCTION public.{name}")[1].split("$function$")[1]


def test_the_stall_count_reads_one_scalar_rpc() -> None:
    db = _StallOnlyDB(awaiting=250)

    assert skill_floor.count_awaiting_stage_a(db) == 250  # type: ignore[arg-type]
    assert db.rpc_calls == [_STALL]


def test_the_heartbeat_reads_only_the_stall(monkeypatch: pytest.MonkeyPatch) -> None:
    from app import database
    from app.config import settings
    from app.services import skill_floor_heartbeat

    db = _StallOnlyDB(awaiting=0)
    monkeypatch.setattr(database, "get_supabase_admin_batch", lambda: db)
    monkeypatch.setattr(settings, "myro_env", "sandbox")

    assert skill_floor_heartbeat.check_once() == 0
    assert db.rpc_calls == [_STALL]


def _harvest(monkeypatch: pytest.MonkeyPatch, awaiting: int) -> tuple[NoticeBook, list[str]]:
    from app import database
    from app.notice import closer
    from app.services import (
        ingestion_health,
        label_disagreements,
        snapshot_health,
        verifier_health,
    )

    def _unreachable(*_a: Any, **_k: Any) -> Any:
        raise RuntimeError("not this belt")

    db = _StallOnlyDB(awaiting=awaiting)
    monkeypatch.setattr(database, "get_supabase_admin_batch", lambda: db)
    monkeypatch.setattr(closer, "get_supabase_admin", _unreachable)
    monkeypatch.setattr(verifier_health, "check_belt", _unreachable)
    monkeypatch.setattr(ingestion_health, "check_ingestion", _unreachable)
    monkeypatch.setattr(snapshot_health, "check_snapshots", _unreachable)
    monkeypatch.setattr(label_disagreements, "measure", _unreachable)

    book = NoticeBook.testing()
    proofs = closer.harvest_into(book, "sha-test")
    return book, [proof.test_nodeid for proof in proofs]


def test_the_closer_opens_the_belt_on_a_stall(monkeypatch: pytest.MonkeyPatch) -> None:
    book, _ = _harvest(monkeypatch, awaiting=150)

    assert "dead_man:skill_floor" in {row.cause_key for row in book.snapshot()}


def test_the_closer_closes_the_belt_when_stage_a_is_caught_up(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    book, proofs = _harvest(monkeypatch, awaiting=0)

    assert "dead_man:skill_floor" not in {row.cause_key for row in book.snapshot()}
    assert "harvest:skill_floor_recovered" in proofs


def test_the_stall_count_is_the_claims_work_set_and_nothing_else() -> None:
    body = _body(_ALARM.read_text(), _STALL)

    assert "has_skill_floor IS FALSE" in body
    assert "skill_floor_attempted_at IS NULL" in body
    assert "job_description IS NOT NULL" in body
    # Anything else is a column the partial index does not hold: a heap visit
    # per backlog row, which is the scan that went blind.
    assert "listing_is_live" not in body
    assert "FILTER" not in body


def test_the_backlog_count_reads_each_number_from_its_own_index() -> None:
    sql = _ALARM.read_text()
    body = _body(sql, _BACKLOG)

    # One heap scan computing three FILTERs is what timed out.
    assert "FILTER" not in body
    # One definition of the stall.
    assert f"public.{_STALL}()" in body
    index = _INDEX.read_text()
    assert "create index concurrently if not exists idx_jobs_floorless_live" in index
    assert (
        "where has_skill_floor is false and is_active is true and listing_confidence = 'active'"
        in index
    )


def test_the_stall_count_is_service_role_only() -> None:
    lines = [line for line in _ALARM.read_text().splitlines() if f"{_STALL}()" in line]
    revoked = " ".join(line for line in lines if line.startswith("revoke execute"))
    granted = " ".join(line for line in lines if line.startswith("grant execute"))

    for role in ("public", "anon", "authenticated"):
        assert role in revoked
    assert "service_role" in granted
