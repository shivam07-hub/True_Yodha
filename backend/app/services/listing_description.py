"""Does a listing carry a description — one rule for every surface.

A listing's description shorter than `MIN_LISTING_JD_CHARS` is not one: the
scraper writes a 133-character "No JD provided on the company page…" stub when
it read none (15,075 of 64,990 live on 2026-12-11: Workday 9,195, Oracle 5,427;
Kotak's records carry no description at all).

Read by the paste door (`job_link_reader`), the judge (`llm_ranker`, which reads
such a job on its title), the "Title only" mark on every card that shows a
verdict, and the SQL that builds the pile (`job_search_index.has_jd`, the
`jobs` trigger that re-reads a verdict when the text lands). A leaf on purpose:
every one of those imports it.
"""
from __future__ import annotations

from typing import Any

MIN_LISTING_JD_CHARS = 300


def has_description(text: Any) -> bool:
    """Whether a listing's description is one the judge can read."""
    return len(str(text or "").strip()) >= MIN_LISTING_JD_CHARS
