"""Tests for P3 coin history (`coin_history.py` and `GET /users/me/xp/history`)."""
from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from app.services import coin_history


class _FakeQuery:
    def __init__(self, rows: list[dict[str, Any]], *, single: bool = False) -> None:
        self._rows = list(rows)
        self._single = single

    def select(self, _cols: str) -> _FakeQuery:
        return self

    def eq(self, col: str, val: Any) -> _FakeQuery:
        self._rows = [r for r in self._rows if r.get(col) == val]
        return self

    def in_(self, col: str, vals: list[Any]) -> _FakeQuery:
        wanted = set(vals)
        self._rows = [r for r in self._rows if r.get(col) in wanted]
        return self

    def lt(self, col: str, val: Any) -> _FakeQuery:
        self._rows = [r for r in self._rows if r.get(col) is not None and r[col] < val]
        return self

    def order(self, col: str, *, desc: bool = False) -> _FakeQuery:
        self._rows.sort(key=lambda r: r.get(col), reverse=desc)
        return self

    def limit(self, n: int) -> _FakeQuery:
        self._rows = self._rows[:n]
        return self

    def single(self) -> _FakeQuery:
        self._single = True
        return self

    def execute(self) -> Any:
        if self._single:
            return SimpleNamespace(data=self._rows[0] if self._rows else None)
        return SimpleNamespace(data=list(self._rows))


class _FakeDB:
    def __init__(self, tables: dict[str, list[dict[str, Any]]]) -> None:
        self._tables = tables

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self._tables.get(name, []))


@pytest.mark.parametrize(
    ("row", "job_label", "expected"),
    [
        ({"action": "job_pass", "delta": -100}, "Zinnov · Account Manager", "Opened a pass on Zinnov · Account Manager"),
        ({"action": "job_pass", "delta": -100}, None, "Opened a job pass"),
        ({"action": "refund_job_pass", "delta": 100}, "Zinnov · Account Manager", "Returned pass on Zinnov · Account Manager"),
        ({"action": "judged_jobs", "delta": -34}, None, "Judged 34 jobs"),
        ({"action": "judged_jobs", "delta": -1}, None, "Judged 1 job"),
        ({"action": "cv_upload", "delta": -200}, None, "Read your CV"),
        ({"action": "cv_weave", "delta": -100}, "Zinnov · Account Manager", "Tailored CV for Zinnov · Account Manager"),
        ({"action": "rewrite_bullet", "delta": -50}, None, "Rewrote a CV bullet"),
        ({"action": "reach_pack", "delta": -50}, "Acme · PM", "Built outreach pack for Acme · PM"),
        ({"action": "prep_brief", "delta": -50}, "Acme · PM", "Built prep brief for Acme · PM"),
        ({"action": "filing_answers", "delta": -50}, "Acme · PM", "Drafted form answers for Acme · PM"),
        ({"action": "mentor_chat", "delta": -50}, None, "Asked Mentor"),
        ({"action": "add_job", "delta": 20}, "Zinnov · Account Manager", "Saved Zinnov · Account Manager"),
        ({"action": "welcome", "delta": 1000}, None, "Welcome gift"),
        ({"action": "apply_pack", "delta": 1500}, None, "Apply Pack"),
        ({"action": "full_pack", "delta": 4500}, None, "Full Apply Pack"),
        ({"action": "upskilling_clear", "delta": 30}, None, "Cleared a skill level"),
        ({"action": "historical_snapshot", "delta": 2800}, None, "Opening balance"),
        ({"action": "refund_custom_step", "delta": 50}, None, "Returned custom step"),
    ],
)
def test_format_ledger_label(row: dict[str, Any], job_label: str | None, expected: str) -> None:
    assert coin_history.format_ledger_label(row, job_label) == expected


@pytest.mark.asyncio
async def test_get_coin_history_resolves_passes_apps_snapshots_and_paginates() -> None:
    uid = "user-1"
    db = _FakeDB({
        "user_profiles": [{"id": uid, "coin_balance": 786}],
        "job_passes": [
            {"id": 11, "user_id": uid, "job_id": "job-live"},
            {"id": 12, "user_id": uid, "job_id": "job-retired"},
        ],
        "job_applications": [
            {
                "id": "app-1",
                "user_id": uid,
                "job_id": "job-live",
                "job_snapshot": {"company_name": "Zinnov", "job_title": "Account Manager"},
            },
            {
                "id": "app-2",
                "user_id": uid,
                "job_id": "job-retired",
                "job_snapshot": {"company_name": "Kotak", "job_title": "Credit Manager"},
            },
        ],
        "jobs": [
            {"job_id": "job-live", "company_name": "Zinnov", "job_title": "Account Manager"},
        ],
        "coin_ledger": [
            {
                "id": 1,
                "user_id": uid,
                "delta": 1000,
                "balance_after": 1000,
                "action": "welcome",
                "ref_table": None,
                "ref_id": None,
                "reason": "Signup welcome grant",
                "created_at": "2026-12-10T09:00:00Z",
            },
            {
                "id": 2,
                "user_id": uid,
                "delta": 20,
                "balance_after": 1020,
                "action": "add_job",
                "ref_table": "job_applications",
                "ref_id": "app-1",
                "reason": "Added a job",
                "created_at": "2026-12-10T10:00:00Z",
            },
            {
                "id": 3,
                "user_id": uid,
                "delta": -100,
                "balance_after": 920,
                "action": "job_pass",
                "ref_table": "job_passes",
                "ref_id": "11",
                "reason": None,
                "created_at": "2026-12-11T10:00:00Z",
            },
            {
                "id": 4,
                "user_id": uid,
                "delta": -100,
                "balance_after": 820,
                "action": "job_pass",
                "ref_table": "job_passes",
                "ref_id": "12",
                "reason": None,
                "created_at": "2026-12-11T11:00:00Z",
            },
            {
                "id": 5,
                "user_id": uid,
                "delta": -34,
                "balance_after": 786,
                "action": "judged_jobs",
                "ref_table": "judged_day",
                "ref_id": "2026-12-12",
                "reason": None,
                "created_at": "2026-12-12T08:00:00Z",
            },
        ],
    })

    page1 = await coin_history.get_coin_history(uid, limit=3, db=db)
    assert page1["balance"] == 786
    assert page1["has_more"] is True
    assert page1["next_before_id"] == 3
    assert [i["label"] for i in page1["items"]] == [
        "Judged 34 jobs",
        "Opened a pass on Kotak · Credit Manager",
        "Opened a pass on Zinnov · Account Manager",
    ]
    assert page1["items"][1]["job_id"] == "job-retired"
    assert page1["items"][2]["job_id"] == "job-live"

    page2 = await coin_history.get_coin_history(uid, limit=3, before_id=page1["next_before_id"], db=db)
    assert page2["has_more"] is False
    assert page2["next_before_id"] is None
    assert [i["label"] for i in page2["items"]] == [
        "Saved Zinnov · Account Manager",
        "Welcome gift",
    ]


@pytest.mark.asyncio
async def test_get_coin_history_empty_ledger() -> None:
    db = _FakeDB({
        "user_profiles": [{"id": "user-empty", "coin_balance": 1000}],
        "coin_ledger": [],
    })
    out = await coin_history.get_coin_history("user-empty", db=db)
    assert out == {
        "balance": 1000,
        "items": [],
        "has_more": False,
        "next_before_id": None,
    }
