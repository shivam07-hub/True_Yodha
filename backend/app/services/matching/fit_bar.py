"""Fit Bar — the one owner of the judge's scale and the lines drawn on it.

ARCHITECTURE_JUDGE_CRITERIA.md §3.1. Before this module seven places each held
their own copy of "3.5" or "4.0" on the stored 0–5 scale: the north star, the
/market list, the credibility gate, the verdict words, Agent Picks, the judge's
Skip rule and the filing gate. A scale or a line could not move without moving
all seven, and nothing kept them equal.

A fit is a whole number 0–100. People read it out of 10 with one decimal
(`shown`, Shivam 2026-12-18, JD1). The lines are on the fit, and each equals
the old stored bar doubled, so a verdict written before v6 lands exactly where
it did: 70 is 3.5, 80 is 4.0.

What a verdict is, to this module: a match row (a mapping carrying `fit_score`,
`overall_score`, or both) or a bare stored `overall_score`. A v6 row carries its
own `fit_score` and is read from it. Every other row is read from the stored
0–5 column, compared on that column's own scale (`stored(line)`), so a
floating-point product never moves a row across a line.

Callers never compare a raw score with a number again. A SQL filter on the
stored column asks `stored(line)` for its bound.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

#: The stored `user_job_matches.overall_score` runs 0–5. One stored point is
#: 20 fit points.
STORED_SCALE = 5.0
_FIT_PER_POINT = 100.0 / STORED_SCALE

#: Worth applying to (DECISIONS APPLY1): the north star, the /market list, the
#: digest, the filing gate; below it the judge's verdict is a Skip.
QUALIFIED = 70
#: Lead with it: an Agent Pick, and Apply rather than Negotiate.
LEAD = 80
#: The "Worth it" verdict word's floor.
WORTH_IT = 60
#: An Agent Pick this strong reads "bullseye".
BULLSEYE = 86


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return None
    return None


def _read(verdict: Any) -> tuple[int | None, float | None]:
    """(fit_score, stored overall) for a row or a bare stored score."""
    if isinstance(verdict, Mapping):
        own = _number(verdict.get("fit_score"))
        return (int(own) if own is not None else None), _number(verdict.get("overall_score"))
    return None, _number(verdict)


def at_least(verdict: Any, line: int) -> bool:
    """Whether this verdict reaches `line`. No score reaches nothing."""
    own, overall = _read(verdict)
    if own is not None:
        return own >= line
    if overall is None:
        return False
    return overall >= stored(line)


def qualified(verdict: Any) -> bool:
    return at_least(verdict, QUALIFIED)


def lead(verdict: Any) -> bool:
    return at_least(verdict, LEAD)


def fit(verdict: Any) -> int | None:
    """The whole-number fit, 0–100, or None when the verdict has no score."""
    own, overall = _read(verdict)
    if own is not None:
        return max(0, min(100, own))
    if overall is None:
        return None
    return max(0, min(100, round(overall * _FIT_PER_POINT)))


def shown(verdict: Any) -> str | None:
    """What a person reads: the fit out of 10, one decimal ("7.4")."""
    value = fit(verdict)
    return None if value is None else f"{value / 10:.1f}"


def stored(line: int) -> float:
    """A line on the stored 0–5 column, for a filter that reads it in SQL."""
    return line / _FIT_PER_POINT


def mirror(fit_score: int) -> float:
    """The stored `overall_score` a v6 verdict writes beside its `fit_score`.

    Written once, by `llm_ranker.verdict_columns`, so every read that orders or
    filters on the stored column keeps working for v6 rows. Never computed by a
    reader.
    """
    return fit_score / _FIT_PER_POINT
