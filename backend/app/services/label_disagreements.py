"""Where two sources of one fact about a job disagree. Counted, never averaged.

Myro holds some facts about a job twice: the scraper writes a `career_band` and
an enrichment model writes a `role_domain`, while Stage A reads the job's role
function from its title (`role_function`, stored as `jobs.role_function`). When
two sources of one fact differ, neither is quietly preferred: the difference is
counted every day and opens a Notice (`disagreement:<fact>`) until it is gone
(Shivam, 2026-12-05: "any disagreement should be immediately flagged").

Facts:

- ``career_band`` — the scraper's stored band is not the band of the job's
  role function.
- ``role_domain`` — the enrichment model's role domain is not the job's role
  function (same vocabulary).
- ``career_band_unstored`` — the job has a role-function band but no stored
  band: the SQL feed reads only the stored band and never shows it, while the
  Python paths read the title and do. Two code paths, two answers.
- ``industry`` — the job has no industry ("unknown"); the skill gate then reads
  its role alone (#60). The scraper owns `jobs.industry`.

Only jobs Stage A has stamped with a role function take part in the first
three: the label is written going forward, never backfilled.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from supabase import Client

from app.services.job_eligibility import band_for_function

logger = logging.getLogger(__name__)

FACTS: tuple[str, ...] = ("career_band", "role_domain", "career_band_unstored", "industry")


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
        domain = row.get("role_domain")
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
        if domain and band_for_function(domain):
            tally["role_domain"][1] += jobs
            if domain.casefold() != str(function).casefold():
                tally["role_domain"][0] += jobs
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
