"""The Skill Gate — which skills a posting names become the job's tags (#60).

Stage A finds every taxonomy skill a posting names (`skill_extraction`). This
module decides, for each one, whether it is a tag and why not when it is not,
and ranks the tags. One question, one interface: :func:`judge`. Every rule
below is decided here and nowhere else, from data rather than hand-kept lists:

1. **Boilerplate.** A skill named only in the employer's own text (About us,
   an equal-opportunity line — `posting_sections`) is not evidence.
2. **Ordinary words.** "Python" stands for Python (Programming Language);
   "Transformation" does not stand for Transformation (Genetics). A single-word
   bare form job posts write in lowercase ≥25% of the time is ordinary English.
3. **Generic skills.** A soft skill ("Leadership") or one every function names
   at a near-equal rate ("Communication") must be in the title or the
   requirements — either (Shivam, 2026-12-04) — unless it is all the job names.
4. **The job's domains.** A specific skill must come from a Lightcast L1 domain
   the job's industry or its title's role function hires for. Shivam approved
   the table as drafted on 2026-12-04; a change to a row is his call again. A
   job with no industry is gated by its role alone; with neither, no gate.
5. **Rank and cap.** Strongest evidence first — named in the title, the zone it
   sits in, how often, specific before generic, then the skill more live jobs
   ask for — and at most ``limit`` per zone. Name length is not evidence.

The vocabulary (both tables, the generic list, the ordinary words, each skill's
prevalence) is ``skill_gate_vocab.json``, generated from the live corpus by
``backend/scripts/skill_gate_draft.py``.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

from app.services import role_function
from app.services.industry_grouping import canonical_industry

VOCAB_FILE = Path(__file__).with_name("skill_gate_vocab.json")

Zone = Literal["must_have", "preferred", "mentioned"]
Verdict = Literal["kept", "boilerplate", "ambiguous_word", "generic", "outside_gate", "over_limit"]

# Lightcast's own home for soft skills: Leadership, Curiosity, Accountability,
# Planning, Problem Solving. Every skill in it is generic by construction.
GENERIC_DOMAIN = "Physical and Inherent Abilities"

ZONE_RANK: dict[str, int] = {"must_have": 3, "preferred": 2, "mentioned": 1}


@dataclass(frozen=True)
class Candidate:
    """One taxonomy skill a posting names, as matching found it."""

    taxonomy_key: str
    l1_domain: str
    matched_as: Literal["name", "bare"]
    zone: Zone
    in_title: bool
    count: int
    boilerplate: bool


@dataclass(frozen=True)
class Judged:
    candidate: Candidate
    verdict: Verdict
    generic: bool

    @property
    def kept(self) -> bool:
        return self.verdict == "kept"


def judge(
    candidates: Sequence[Candidate], *, title: str, industry: str | None, limit: int
) -> list[Judged]:
    """Every candidate with its verdict, strongest evidence first."""
    allowed = _allowed_l1(industry, role_function.for_title(title))
    generic = {c.taxonomy_key: _is_generic(c) for c in candidates}
    verdicts = {c.taxonomy_key: _verdict(c, generic[c.taxonomy_key], allowed) for c in candidates}
    # A generic skill stands only when it is all the job asks for.
    if not any(verdicts[c.taxonomy_key] == "kept" and not generic[c.taxonomy_key] for c in candidates):
        verdicts = {key: "kept" if verdict == "generic" else verdict for key, verdict in verdicts.items()}

    judged: list[Judged] = []
    per_zone: dict[Zone, int] = {"must_have": 0, "preferred": 0, "mentioned": 0}
    for candidate in sorted(candidates, key=lambda c: _rank(c, generic[c.taxonomy_key])):
        verdict = verdicts[candidate.taxonomy_key]
        if verdict == "kept":
            if per_zone[candidate.zone] >= limit:
                verdict = "over_limit"
            else:
                per_zone[candidate.zone] += 1
        judged.append(Judged(candidate, verdict, generic[candidate.taxonomy_key]))
    return judged


def _verdict(candidate: Candidate, generic: bool, allowed: frozenset[str] | None) -> Verdict:
    if candidate.boilerplate:
        return "boilerplate"
    if candidate.matched_as == "bare" and candidate.taxonomy_key in _ordinary_words():
        return "ambiguous_word"
    if generic:
        # Every function names a generic skill, so no domain gate can judge it;
        # only where THIS job names it can.
        return "kept" if candidate.in_title or candidate.zone == "must_have" else "generic"
    if allowed is not None and candidate.l1_domain not in allowed:
        return "outside_gate"
    return "kept"


def _rank(candidate: Candidate, generic: bool) -> tuple[float, float, str]:
    score = (
        (4.0 if candidate.in_title else 0.0)
        + ZONE_RANK[candidate.zone]
        + 0.5 * min(candidate.count, 3)
        + (0.0 if generic else 1.0)
    )
    return -score, -_prevalence().get(candidate.taxonomy_key, 0.0), candidate.taxonomy_key


def _is_generic(candidate: Candidate) -> bool:
    return candidate.l1_domain == GENERIC_DOMAIN or candidate.taxonomy_key in _generic()


def _allowed_l1(industry: str | None, function: str | None) -> frozenset[str] | None:
    """The union of what the industry and the function hire for. An industry
    the table does not know (including "unknown") adds nothing."""
    table = _industry_l1()
    from_industry = table.get(industry or "")
    if from_industry is None and industry:
        canon = canonical_industry(industry)
        if canon:
            from_industry = table.get(canon)
    from_function = _function_l1().get(function or "")
    if from_industry is None and from_function is None:
        return None
    return (from_industry or frozenset()) | (from_function or frozenset())


@lru_cache(maxsize=1)
def _vocab() -> dict[str, object]:
    with open(VOCAB_FILE, encoding="utf-8") as handle:
        loaded: dict[str, object] = json.load(handle)
    return loaded


@lru_cache(maxsize=1)
def _industry_l1() -> dict[str, frozenset[str]]:
    rows = _vocab()["industries"]
    assert isinstance(rows, dict)
    by_name: dict[str, set[str]] = {}
    for name, domains in rows.items():
        by_name.setdefault(name, set()).update(domains)
        canon = canonical_industry(name)
        if canon:
            by_name.setdefault(canon, set()).update(domains)
    return {name: frozenset(domains) for name, domains in by_name.items()}


@lru_cache(maxsize=1)
def _function_l1() -> dict[str, frozenset[str]]:
    rows = _vocab()["functions"]
    assert isinstance(rows, dict)
    return {name: frozenset(domains) for name, domains in rows.items()}


@lru_cache(maxsize=1)
def _generic() -> frozenset[str]:
    names = _vocab()["generic"]
    assert isinstance(names, list)
    return frozenset(names)


@lru_cache(maxsize=1)
def _ordinary_words() -> frozenset[str]:
    names = _vocab()["ordinary_words"]
    assert isinstance(names, list)
    return frozenset(names)


@lru_cache(maxsize=1)
def _prevalence() -> dict[str, float]:
    shares = _vocab()["prevalence"]
    assert isinstance(shares, dict)
    return {name: float(share) for name, share in shares.items()}
