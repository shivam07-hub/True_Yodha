"""Verdict Currency — may this person see a stored verdict, and how.

One answer for a person and a stored match row (`ARCHITECTURE_RETURN_LOOP.md`
§4A, BACKLOG #55):

- ``current`` — judged for this CV, this direction, under today's rules and facts.
- ``stale`` — same CV and same direction, but what the brain was told has moved
  since (a `PROMPT_VERSION` bump, a distilled memory fact) or the row predates
  `eval_context_hash`. Shown after the current rows while the drain re-reads it;
  it upgrades in place when the re-read lands.
- ``foreign`` — another CV or another direction. Not shown.

Before this, `eval_context_hash` decided membership on /market, so a prompt edit
hid every list at once and each memory distill hid one person's list (S0,
2026-10-13: 39 of 54 people active in 30 days opened /market to nothing; 18 of
them had stale verdicts worth showing).

Every reader asks it: /market (`published_list`), Agent Picks (at regeneration
and again at read, because a set cut before a direction change outlives it),
Collections (an untouched match only; a saved job is the person's own act), and
the Next chip through the /market list it names jobs from. The replaced-CV list
is /market's alone: it is honest there because the list says so, and no other
surface carries that sentence.

Callers never compare the two hash columns themselves: this module exists to
give one answer, so it does not export its inputs.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Any, Literal

Currency = Literal["current", "stale", "foreign"]

#: A verdict judged without the job's description carries this on its eval key:
#: the full-rubric verdicts on placeholder jobs (`~title-only`, migration
#: 20261211120000) and every verdict on a job whose description lands later
#: (`~text-landed`, the `jobs` trigger). A marked key is never current, so the
#: verdict reads stale for its CV and direction, and the Return door and the
#: drain re-read it on the person's next visit (`read_without_text`).
READ_WITHOUT_TEXT_MARK = "~"


def read_without_text(row: dict[str, Any]) -> bool:
    """Whether this verdict was judged without the job's description and is
    owed a re-read."""
    return READ_WITHOUT_TEXT_MARK in str(row.get("eval_context_hash") or "")


@dataclass(frozen=True)
class VerdictCurrency:
    _eval_key: str
    _direction_key: str | None

    def of(self, row: dict[str, Any]) -> Currency:
        if row.get("eval_context_hash") == self._eval_key:
            return "current"
        # The direction key hashes the baseline, so a match here is the same CV
        # as well as the same direction. No key (no baseline) proves neither.
        if self._direction_key is not None and row.get("target_context_hash") == self._direction_key:
            return "stale"
        return "foreign"

    def marker(self) -> str:
        """Names what the brain would be told today, for a one-per-change claim.
        A digest, not the key: nothing may compare it to a row."""
        return hashlib.sha256(self._eval_key.encode()).hexdigest()[:16]


def for_profile(profile: dict[str, Any]) -> VerdictCurrency:
    """`profile` is the ranking profile with `baseline_version_id` set — the
    same dict the brain is handed, so the keys are what it would be told now."""
    from app.services import onboarding_service

    return VerdictCurrency(
        _eval_key=onboarding_service.eval_context_key(profile),
        _direction_key=onboarding_service.context_key(profile),
    )


def list_profile(repo: Any, user_id: str) -> dict[str, Any]:
    """For a read path that holds no profile: what the list's two questions read —
    this module's, and Admission's. Three small reads (the list columns, memory,
    the latest CV), sequential; callers run it beside the read it gates, so it
    costs a wave slot, not wall time."""
    from app.services.matching import targeting

    profile = targeting.for_currency(repo, user_id).ranking_profile()
    profile["baseline_version_id"] = repo.get_latest_baseline_id(user_id)
    return profile


def same_direction_replaced_cv(profile: dict[str, Any], row: dict[str, Any]) -> bool:
    """Whether `row` was judged for an earlier baseline CV under the SAME direction
    the user holds today (#363).

    Used only by `/market`'s replaced-CV transition banner: a prior CV's list may
    stand in while the new CV is being read only when the direction itself did not
    move. If the user replaced a Sales CV with a Video CV and switched direction,
    the old Sales rows are foreign and must never appear.
    """
    from app.services import onboarding_service

    latest = profile.get("baseline_version_id")
    row_baseline = row.get("baseline_version_id")
    if row_baseline in (None, latest):
        return False
    expected = onboarding_service.context_key({**profile, "baseline_version_id": row_baseline})
    return expected is not None and row.get("target_context_hash") == expected
