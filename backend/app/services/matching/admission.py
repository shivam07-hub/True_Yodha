"""Admission — may this person be shown this judged job, today?

A verdict is written once, against the targeting the person held when it was
computed. What they are shown is read against the targeting they hold NOW. The
three facts that can move between those moments are checked here, on read, for
every surface that shows a verdict:

- **closed** — the listing has been retired since it was judged.
- **location** — the job sits in none of the places they named
  (`match_credibility.location_compatible`, the city decision CONTEXT.md
  §Target Location already assigns there).
- **level** — the employer's stated years no longer overlap theirs
  (`job_eligibility.stated_range_admits`, the rule the pool admits by).

One fact comes from the verdict, not the listing:

- **suspicious** — the judge read the posting as a ghost or a scam
  (`legitimacy_tier`). Hidden entirely, whatever its score (Shivam,
  2026-12-18, ARCHITECTURE_JUDGE_CRITERIA JD7). A saved job is the person's own
  and is not asked this.

Before this module the /market list read score and verdict alone, while the
recommended flag also read the city. 24 of the 56 cards one person saw on
2026-09-28 were outside the cities they had confirmed, one of them a Brussels
requisition the scraper had tagged "India". Two surfaces, two answers to "can I
see this job" — the same shape as the Seniority Fit split.

A won't-take line is not checked here: a posting that breaks one is a Skip at
the write (`llm_ranker.gate_verdict`), and no surface shows a Skip. Pay is never
a reason to hide a job (`deal_breakers`).
"""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal

from app.services.job_eligibility import stated_range_admits
from app.services.listing_liveness import is_down
from app.services.match_credibility import location_compatible

BarredBy = Literal["closed", "suspicious", "location", "level"]


@dataclass(frozen=True)
class Admission:
    barred_by: BarredBy | None

    @property
    def admitted(self) -> bool:
        return self.barred_by is None


def admit(
    profile: dict[str, Any],
    job: dict[str, Any],
    verdict: Mapping[str, Any] | None = None,
) -> Admission:
    """The first reason this job may not be shown, or none.

    A down listing is barred (CONTEXT → Listing Liveness); a column the read
    did not select is not a close. `verdict` is this person's stored match row
    for the job; without one only the listing's own facts are asked.
    """
    if is_down(job):
        return Admission("closed")
    if verdict is not None and _suspicious(verdict):
        return Admission("suspicious")
    if not location_compatible(profile, job):
        return Admission("location")
    if not stated_range_admits(profile, job):
        return Admission("level")
    return Admission(None)


def admitted(profile: dict[str, Any], rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Match rows (each carrying its `jobs` embed) this person may be shown."""
    return [row for row in rows if admit(profile, row.get("jobs") or {}, row).admitted]


def _suspicious(verdict: Mapping[str, Any]) -> bool:
    return str(verdict.get("legitimacy_tier") or "").strip().casefold() == "suspicious"
