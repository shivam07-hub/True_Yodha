#!/usr/bin/env python3
"""Judge split — v5 against v6 on how people use the list (ARCHITECTURE_JUDGE_CRITERIA §4).

Each person is on one judge for good (`judge_criteria.arm_of`). This prints the
table §4 asks for, weekly, from what people did with the judged jobs they were
shown since the split began. It never fails anything: it prints.

    python backend/scripts/judge_split.py                # both arms
    python backend/scripts/judge_split.py --user <id>    # one person's own list (the pilot)

A job counts on its arm only when the verdict it carries was written by that
arm's judge (a v6 row has `fit_score`). A v6 person's old v5 verdicts, shown
before the drain re-read them, are counted apart as "still v5".

Reads the same env as the app (SUPABASE_URL + SUPABASE_SERVICE_KEY). Dev and
prod share one database (INFRA.md), so these are real people.
"""
from __future__ import annotations

import sys
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any

from app.services.matching import fit_bar, judge_criteria

#: The day the split went live: shown jobs before it are v5's alone.
SPLIT_STARTED = "2026-12-18"
_TAILOR_STEPS = ("card_tailor", "panel_tailor")

Pair = tuple[str, str]


@dataclass
class Band:
    shown: int = 0
    acted: int = 0

    @property
    def share(self) -> float:
        return self.acted / self.shown if self.shown else 0.0


@dataclass
class ArmRead:
    above: Band = field(default_factory=Band)
    below: Band = field(default_factory=Band)
    other_judge: int = 0  # shown with the other judge's verdict (not yet re-read)
    people: set[str] = field(default_factory=set)


@dataclass
class Integrity:
    rows: int = 0
    unevidenced: int = 0  # a criterion with a score and no evidence (must be 0)
    distinct_scores: int = 0


def judge_of(verdict: dict[str, Any]) -> str:
    return "v6" if verdict.get("fit_score") is not None else "v5"


def read_split(
    shown: Iterable[Pair],
    verdicts: dict[Pair, dict[str, Any]],
    acted: set[Pair],
    arm_of: Callable[[str], str] = judge_criteria.arm_of,
) -> dict[str, ArmRead]:
    """Per arm, the share of judged jobs acted on above and below the line."""
    out = {"v5": ArmRead(), "v6": ArmRead()}
    for pair in set(shown):
        verdict = verdicts.get(pair)
        if verdict is None or verdict.get("overall_score") is None:
            continue
        arm = out[arm_of(pair[0])]
        if judge_of(verdict) != arm_of(pair[0]):
            arm.other_judge += 1
            continue
        arm.people.add(pair[0])
        band = arm.above if fit_bar.qualified(verdict) else arm.below
        band.shown += 1
        band.acted += pair in acted
    return out


def _evidenced(criterion: dict[str, Any]) -> bool:
    evidence = criterion.get("evidence") or {}
    if criterion.get("key") == "must_haves":
        return bool(evidence.get("asks"))
    return any(value for value in evidence.values())


def integrity(v6_rows: Iterable[dict[str, Any]]) -> Integrity:
    rows = list(v6_rows)
    unevidenced = sum(
        1
        for row in rows
        for criterion in row.get("criteria") or []
        if criterion.get("score") is not None and not _evidenced(criterion)
    )
    return Integrity(
        rows=len(rows),
        unevidenced=unevidenced,
        distinct_scores=len({row.get("fit_score") for row in rows}),
    )


# ── reads ──────────────────────────────────────────────────────────────────


def _rows(db: Any, table: str, columns: str, build: Callable[[Any], Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    start, page = 0, 1000
    while True:
        chunk = build(db.table(table).select(columns)).range(start, start + page - 1).execute().data or []
        out.extend(chunk)
        if len(chunk) < page:
            return out
        start += page


def _chunks(ids: list[str], size: int = 50) -> Iterable[list[str]]:
    for i in range(0, len(ids), size):
        yield ids[i : i + size]


def main() -> int:
    from app.database import get_supabase_admin
    from app.services import test_accounts

    db = get_supabase_admin()
    only = sys.argv[sys.argv.index("--user") + 1] if "--user" in sys.argv else None
    excluded = test_accounts.excluded_user_ids(db)

    def since(q: Any, column: str) -> Any:
        q = q.gte(column, SPLIT_STARTED)
        return q.eq("user_id", only) if only else q

    exposures = _rows(db, "job_recommendation_exposures", "user_id, job_id",
                      lambda q: since(q, "shown_at"))
    shown = {(r["user_id"], str(r["job_id"])) for r in exposures if r["user_id"] not in excluded}
    users = sorted({user for user, _ in shown})

    verdicts: dict[Pair, dict[str, Any]] = {}
    acted: set[Pair] = set()
    for chunk in _chunks(users):
        for row in _rows(db, "user_job_matches",
                         "user_id, job_id, overall_score, fit_score, criteria",
                         lambda q, c=chunk: q.in_("user_id", c)):
            verdicts[(row["user_id"], str(row["job_id"]))] = row
        for row in _rows(db, "job_applications", "user_id, job_id",
                         lambda q, c=chunk: q.in_("user_id", c).gte("created_at", SPLIT_STARTED)):
            acted.add((row["user_id"], str(row["job_id"])))
        for row in _rows(db, "job_apply_intents", "user_id, job_id",
                         lambda q, c=chunk: q.in_("user_id", c).gte("clicked_at", SPLIT_STARTED)):
            acted.add((row["user_id"], str(row["job_id"])))
        for row in _rows(db, "core_loop_events", "user_id, job_id",
                         lambda q, c=chunk: q.in_("user_id", c).in_("step", list(_TAILOR_STEPS))
                         .gte("occurred_at", SPLIT_STARTED)):
            if row.get("job_id"):
                acted.add((row["user_id"], str(row["job_id"])))

    line = f"{fit_bar.QUALIFIED / 10:.1f}"
    print(f"\nJUDGE SPLIT since {SPLIT_STARTED} — {judge_criteria.SPLIT_SHARE_PERCENT}% of people on v6"
          + (" (one person)" if only else "") + "\n")
    print(f"  {'arm':<4} {'people':>6}  {'shown ≥' + line:>10} {'acted':>6} {'share':>7}"
          f"  {'shown <' + line:>10} {'acted':>6} {'share':>7}  {'still other judge':>17}")
    for name, arm in read_split(shown, verdicts, acted).items():
        print(f"  {name:<4} {len(arm.people):>6}  {arm.above.shown:>10} {arm.above.acted:>6} "
              f"{arm.above.share:>7.1%}  {arm.below.shown:>10} {arm.below.acted:>6} "
              f"{arm.below.share:>7.1%}  {arm.other_judge:>17}")

    check = integrity(v for v in verdicts.values() if judge_of(v) == "v6")
    print(f"\n  v6 rows read: {check.rows} · criteria scored without evidence: {check.unevidenced} (must be 0)"
          f" · distinct scores: {check.distinct_scores}")
    print("\n  v6 passes when its share at or above the line is at least v5's, and its share"
          "\n  below is no higher (§4). Too few actions to call it? Say so; do not round up.\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
