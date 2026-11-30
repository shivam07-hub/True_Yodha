"""prep_ladder_read — assemble the ladder for every live room in one wave.

Design: `specs/UNIFIED_PREP_V2.md`.

The read shape, and why it is this shape (ARCHITECTURE_READ_PATH.md §2 budgets a
user-facing request at ≤3 concurrent reads, p95 < 500ms):

    1 sequential   job_applications — lean, and it produces the job_ids
    3 concurrent   job_deepenings · job_skills · user_skills

Four round trips, wave width three. The naive version is 3N — three
`get_deepening` calls per room — which is 33 round trips on an eleven-room
board for a rail that renders in one paint.

What an unloaded listing asked rides the first read (`prep_rooms().asks`,
Carried Asks, migration 20261130150000): a room whose job is gone reads its
step 2 from them, and a saved job whose bookmark left with its listing comes
back as a `carried` row for the rail. A person with carried asks and no room
reads their levels too: two round trips.

The response deliberately carries NO role or company: `/preparations` already
holds the applications list and joins on `job_id`. Repeating those strings here
would be the payload-weight trap with extra steps.
"""
from __future__ import annotations

import logging
from typing import Any

from app.services import finlatics_match, prep_ladder
from app.services.concurrent_reads import run_concurrently
from app.services.jd_coverage import payload_to_result
from app.services.job_matcher import is_levelled_skill, wanted_skills

logger = logging.getLogger("myro.prep_ladder")

#: A room is live while it can still be worked. A closed room keeps its ladder
#: for the record but never enters the totals — a rejected application dragging
#: the board's "step 3 is 18%" down would be measuring the past.
#: A saved job is a room too (ONE_PREP P5, PREP1: one room per job you want).
#: Measured 2026-11-28 on the account with the most (66 rooms, 215 skill rows):
#: the job_skills and deepenings reads stayed one round trip each, ~310 ms warm
#: from a laptop, the same as one room.
LIVE_STATUSES = ("saved", "applied", "interviewing")
#: `prep_rooms()`'s row for a saved job unloaded with its listing: never a room.
CARRIED = "carried"

_FANOUT_LABEL = "preparations.ladder"


def _is_live_room(row: dict[str, Any]) -> bool:
    """A room that can still move. A saved job on a closed listing cannot be
    applied to, so it has none (Collections drops it too); an applied one keeps
    its room after the listing closes, because the application stands."""
    status = str(row.get("status") or "")
    if status not in LIVE_STATUSES:
        return False
    return not (status == "saved" and row.get("down"))


def _asks(row: dict[str, Any]) -> list[dict[str, Any]]:
    """What the job asked, carried onto this person when its listing was
    unloaded; empty while the listing exists (the ladder reads `job_skills`)."""
    asks = row.get("asks")
    return [ask for ask in asks if isinstance(ask, dict)] if isinstance(asks, list) else []


def _rows_by_job(skill_rows: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for row in skill_rows:
        job_id = str(row.get("job_id") or "")
        if job_id:
            grouped.setdefault(job_id, []).append(row)
    return grouped


def _gaps_for_job(
    rows: list[dict[str, Any]],
    user_levels: dict[str, int],
    company: str | None,
) -> list[finlatics_match.SkillGap]:
    """Every levelled ask this room makes that the user has not met, plus the
    asks that have no assessment at all.

    `has_drill=False` is the design's "the one level with no drill yet" — a
    requirement /practice cannot serve, where a partner programme is the only
    answer Myro has.
    """
    gaps: list[finlatics_match.SkillGap] = []
    for row in rows:
        skill = row.get("skills") or {}
        key = (skill.get("taxonomy_key") or "").strip()
        if not key:
            continue
        required = row.get("required_level") or (4 if row.get("is_primary") else 2)
        has_drill = is_levelled_skill(skill)
        if has_drill and (user_levels.get(key.lower(), 0) or 0) >= required:
            continue
        gaps.append(
            finlatics_match.SkillGap(
                taxonomy_key=key,
                required_level=int(required),
                company=company,
                has_drill=has_drill,
            )
        )
    return gaps


def _empty() -> dict[str, Any]:
    totals = prep_ladder.totals([])
    return {
        "rooms": [],
        "totals": {
            "step_pct": totals.step_pct,
            "bottleneck_step": totals.bottleneck_step,
            "rooms": 0,
        },
        # No live room: Prep matches this user on their target band instead
        # (`/career-skill-path` → `training`).
        "training": [],
        "carried": [],
    }


def assemble(repo: Any, user_id: str) -> dict[str, Any]:
    """The whole rail's data: one entry per live room, the totals, the three cards."""
    rows = repo.get_application_rooms(user_id)
    live = [row for row in rows if _is_live_room(row)]
    carried = [row for row in rows if row.get("status") == CARRIED]
    carried_asks = [ask for row in carried for ask in _asks(row)]
    job_ids = [str(row["job_id"]) for row in live if row.get("job_id")]
    if not job_ids:
        if not carried_asks:
            return _empty()
        user_levels = (repo.get_prep_user_state() or {}).get("skills") or {}
        return {**_empty(), "carried": prep_ladder.carried_rows(carried_asks, user_levels)}

    reads = run_concurrently(
        {
            "deepenings": lambda: repo.get_deepenings_for_jobs(
                user_id, job_ids, prep_ladder.DEEPENING_KEYS
            ),
            "skill_rows": lambda: repo.get_all_job_skill_rows(job_ids=job_ids),
            # Levels held AND stories rehearsed — the same question (what does
            # this person carry into every room), so one round trip, and the
            # wave stays at three sections.
            "user_state": repo.get_prep_user_state,
        },
        label=_FANOUT_LABEL,
    )
    deepenings: dict[str, dict[str, str]] = reads["deepenings"] or {}
    by_job = _rows_by_job(reads["skill_rows"] or [])
    user_state = reads["user_state"] or {}
    user_levels: dict[str, int] = user_state.get("skills") or {}
    rehearsed: set[str] = set(user_state.get("rehearsed") or [])

    rooms: list[dict[str, Any]] = []
    all_gaps: list[finlatics_match.SkillGap] = []
    for row in live:
        job_id = str(row["job_id"])
        cached = deepenings.get(job_id, {})
        # A room whose listing was unloaded keeps what it asked (Tracked Listing).
        job_rows = by_job.get(job_id) or _asks(row)

        coverage = payload_to_result(cached.get(prep_ladder.COVERAGE_KEY))
        result = coverage[0] if coverage else None
        steps = [
            prep_ladder.evidence_step(result),
            prep_ladder.level_step(wanted_skills(job_rows), user_levels),
            prep_ladder.rehearsal_step(result, rehearsed),
            prep_ladder.brief_step(cached.get(prep_ladder.BRIEF_KEY)),
        ]
        answered, stated = prep_ladder.evidence_progress(result)
        worked, rehearsable = prep_ladder.rehearsal_progress(result, rehearsed)
        rooms.append(
            {
                "job_id": job_id,
                "steps": steps,
                "pct": prep_ladder.room_pct(steps),
                "current_step": prep_ladder.current_step(steps),
                "levels": prep_ladder.level_rows(job_rows, user_levels),
                # 2b's step heads state counts, not adjectives ("9/9 · clear").
                # Both come off the coverage this read already holds, so the
                # room stops having to open a card to learn its own numbers.
                "evidence": {"answered": answered, "total": stated},
                "rehearsal": {"answered": worked, "total": rehearsable},
            }
        )
        all_gaps.extend(_gaps_for_job(job_rows, user_levels, row.get("company")))

    for row in carried:
        all_gaps.extend(_gaps_for_job(_asks(row), user_levels, row.get("company")))

    totals = prep_ladder.totals([room["steps"] for room in rooms])
    matches = finlatics_match.select(all_gaps)
    return {
        "rooms": rooms,
        "totals": {
            "step_pct": totals.step_pct,
            "bottleneck_step": totals.bottleneck_step,
            "rooms": totals.rooms,
        },
        "training": [
            {"program_id": m.program_id, "why": m.why, "matched": m.matched}
            for m in matches
        ],
        "carried": prep_ladder.carried_rows(carried_asks, user_levels),
    }
