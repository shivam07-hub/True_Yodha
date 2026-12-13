"""Where two sources of one fact about a job disagree. Counted, never averaged.

Stage A deterministically derives a job's ``role_function`` from its title and
atomically stamps both ``jobs.role_function`` and its canonical ``jobs.career_band``
via ``settle_skill_floor_claims`` (migration 20261213170000). Legacy LLM
``jobs.role_domain`` was retired from disagreement alerting on 2026-12-13 because
Myro classifies jobs deterministically with zero LLM cost per posting.

Active facts counted daily over live jobs (`disagreement:<fact>`):

- ``career_band`` — a stored ``jobs.career_band`` disagrees with the canonical
  band of ``jobs.role_function`` (catches any writer drift).
- ``career_band_unstored`` — a job has a ``role_function`` band but no stored
  ``jobs.career_band`` (catches any SQL-vs-Python visibility gap).
- ``industry`` — the job has no industry ("unknown"); the skill gate then reads
  its role alone (#60). The scraper owns ``jobs.industry``.

Only jobs Stage A has stamped with a role function take part in the first
two: the label is written going forward, never backfilled on unstamped rows.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from supabase import Client

from app.services.job_eligibility import band_for_function

logger = logging.getLogger(__name__)

FACTS: tuple[str, ...] = ("career_band", "career_band_unstored", "industry")


@dataclass(frozen=True)
class Disagreement:
    fact: str
    disagreeing: int
    compared: int


def count(rows: list[dict[str, Any]]) -> dict[str, Disagreement]:
    """Disagreements per fact from `job_label_crosstab()` rows."""
    tally = {fact: [0, 0] for fact in FACTS}
    for row in rows:
        jobs = int(row.get("jobs") or 0)
        function = row.get("role_function")
        stored_band = row.get("career_band")
        tally["industry"][1] += jobs
        if row.get("industry_unknown"):
            tally["industry"][0] += jobs
        if not function:
            continue
        function_band = band_for_function(function)
        if stored_band and function_band:
            tally["career_band"][1] += jobs
            if stored_band != function_band:
                tally["career_band"][0] += jobs
        if function_band:
            tally["career_band_unstored"][1] += jobs
            if not stored_band:
                tally["career_band_unstored"][0] += jobs
    return {fact: Disagreement(fact, n, of) for fact, (n, of) in tally.items()}


def measure(db: Client) -> dict[str, Disagreement]:
    """Today's disagreements over live jobs, each logged where it will be seen."""
    rows = db.rpc("job_label_crosstab", {}).execute().data or []
    found = count(list(rows))
    for item in found.values():
        if item.disagreeing:
            logger.warning(
                "metric disagreement.%s jobs=%d of=%d", item.fact, item.disagreeing, item.compared
            )
    return found
