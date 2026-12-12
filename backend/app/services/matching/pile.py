"""The /market pile in the order List Reading reads it (ADR-0027, #72 M0).

One place answers "which jobs, in what order" for both readers of the pile: the
drain that judges it (`feed_warm.run_feed_warm`) and the list that reports how
much of it is read (`published_list.assemble`). Before this each built the pile
itself, so a change to one would have let the list and the drain disagree.

**Followed companies first (Shivam, 2026-12-02).** Live jobs at companies the
person follows, inside their role families, country and level, lead the pile and
are read even when the list is already full. The same judge and the same
3.5 bar decide whether they reach the list.

They are read for those companies before the ordinary page cut, so a followed
company's role is found however deep it sits in the family; and each company
contributes at most `FOLLOWED_PER_COMPANY`, newest first, so one employer with
hundreds of openings cannot flood the list or the judge (measured 2026-12-03:
three followed names in two families returned 493 live jobs).

**The person's words come first after that (#74, 2026-12-10).** career-ops scans
a listing's title before it judges it. Until now the pile reached a job only
through its family, computed from skills read off the description, so a job with
a placeholder description and a title naming no skill was in no pile, and a job
filed under another family was never read whatever its title said. The pile now
reads the person's words (`targeting.keywords`) against every live title:
strongest wording first, family jobs after, and a title with a rare word enters
from any family.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services import direction
from app.services.job_eligibility import person_year_span
from app.services.matching import targeting
from app.services.matching.title_filter import TitleFilter

#: Most jobs any one followed company puts at the front of the pile. The rest of
#: its jobs stay in the ordinary pile at their place by freshness.
FOLLOWED_PER_COMPANY = 10

#: The ordinary pile: this many, the person's wording first (ADR-0027).
ASPIRATION_READ = 1000


@dataclass(frozen=True)
class Pile:
    #: At followed companies; read first, and even when the list is full.
    followed: list[str]
    #: The ordinary pile, the person's wording first, without the followed block.
    rest: list[str]
    #: The company names the person follows, as stored. A card at one of them
    #: says so (`published_list._card`).
    companies: frozenset[str]

    @property
    def ids(self) -> list[str]:
        return self.followed + self.rest


def read(repo: Any, user_id: str, profile: dict[str, Any]) -> Pile:
    """The pile for this person's families and words, followed companies first.

    A direction with role titles and no family is read by its words alone
    (`live_pile` widens on every word when no family is given); a person with
    neither has no pile."""
    names = (
        sorted(repo.get_followed_company_names(user_id))
        if hasattr(repo, "get_followed_company_names") else []
    )
    aim = direction.of(profile)
    if not aim.is_set:
        return Pile(followed=[], rest=[], companies=frozenset(names))
    roles = list(aim.families)
    words = targeting.keywords(profile)
    countries = profile.get("target_location_countries") or None
    followed = _ids(repo.get_candidate_job_ids_for_roles(
        roles,
        titles=words,
        target_location_countries=countries,
        profile=profile,
        limit=FOLLOWED_PER_COMPANY * len(names),
        companies=names,
        per_company=FOLLOWED_PER_COMPANY,
    )) if names else []
    lead = set(followed)
    rest = [
        job_id for job_id in _ids(repo.get_candidate_job_ids_for_roles(
            roles,
            titles=words,
            target_location_countries=countries,
            profile=profile,
            limit=ASPIRATION_READ,
        ))
        if job_id not in lead
    ]
    return Pile(followed=followed, rest=rest, companies=frozenset(names))


def _ids(raw: list[Any] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for job_id in raw or []:
        text = str(job_id or "")
        if text and text not in seen:
            seen.add(text)
            out.append(text)
    return out


# ── Deep Pile seam (#75 T2–T4) ───────────────────────────────────────────────

_TITLE_SCAN_RPC = "title_scan"


@dataclass(frozen=True)
class TitleScanHit:
    job_id: str
    company_name: str
    title_score: float
    hit_count: int
    boosted: bool
    has_jd: bool
    last_verified_live_at: str | None
    title_rank: int = 0


@dataclass(frozen=True)
class PileCursor:
    """Bookmark into one cached Pile snapshot (`pile_id` keyed to direction +
    filter + eval context) at 0-based `offset`."""

    pile_id: str
    offset: int = 0


@dataclass(frozen=True)
class PilePage:
    ids: tuple[str, ...]
    followed_ids: tuple[str, ...]
    next_cursor: PileCursor | None
    at_end: bool
    total: int


@dataclass(frozen=True)
class PileSummary:
    pile_id: str
    total: int
    followed_total: int
    ready: bool
    at_end: bool


def _clean_list(values: list[str] | tuple[str, ...] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in values or []:
        text = str(raw or "").strip()
        if text and text not in seen:
            seen.add(text)
            out.append(text)
    return out


def rank_title_hits(hits: list[TitleScanHit]) -> list[TitleScanHit]:
    """Deterministic title ordering: weighted phrase score, seniority boost,
    real description over title-only, freshness, then job_id ascending."""
    ordered = sorted(hits, key=lambda h: h.job_id)
    ordered.sort(
        key=lambda h: (
            float(h.title_score),
            1 if h.boosted else 0,
            1 if h.has_jd else 0,
            h.last_verified_live_at or "",
        ),
        reverse=True,
    )
    return [
        TitleScanHit(
            job_id=h.job_id,
            company_name=h.company_name,
            title_score=h.title_score,
            hit_count=h.hit_count,
            boosted=h.boosted,
            has_jd=h.has_jd,
            last_verified_live_at=h.last_verified_live_at,
            title_rank=idx,
        )
        for idx, h in enumerate(ordered, start=1)
    ]


def scan_titles(
    db: Any,
    tf: TitleFilter,
    *,
    countries: list[str] | None = None,
    year_span: tuple[float, float] | None = None,
    companies: list[str] | None = None,
    per_company: int | None = None,
) -> list[TitleScanHit]:
    """Run `public.title_scan` over every live title in scope (worker-only).

    Never called on an HTTP read path: the drain builds and caches the ordered
    pile, and `/market` reads the cache. No pre-filter count cap.
    """
    pos = _clean_list(tf.positive)
    if not pos:
        return []
    params: dict[str, Any] = {
        "p_positive": pos,
        "p_negative": _clean_list(tf.negative),
        "p_boost": _clean_list(tf.seniority_boost),
        "p_countries": [c.lower() for c in _clean_list(countries)],
    }
    if year_span is not None:
        lo, hi = year_span
        params["p_year_hi"] = hi
        params["p_centre"] = (lo + hi) / 2.0
    if companies is not None:
        params["p_companies"] = _clean_list(companies)
    if per_company is not None:
        params["p_per_company"] = per_company

    rows = db.rpc(_TITLE_SCAN_RPC, params).execute().data or []
    hits: list[TitleScanHit] = []
    seen: set[str] = set()
    for row in rows:
        jid = str(row.get("job_id") or "")
        if not jid or jid in seen:
            continue
        seen.add(jid)
        hits.append(
            TitleScanHit(
                job_id=jid,
                company_name=str(row.get("company_name") or ""),
                title_score=float(row.get("title_score") or 0.0),
                hit_count=int(row.get("hit_count") or 0),
                boosted=bool(row.get("boosted")),
                has_jd=bool(row.get("has_jd")),
                last_verified_live_at=(
                    str(row["last_verified_live_at"])
                    if row.get("last_verified_live_at") is not None
                    else None
                ),
            )
        )
    return rank_title_hits(hits)


def scan_for_profile(
    db: Any,
    tf: TitleFilter,
    profile: dict[str, Any],
    *,
    followed_companies: list[str] | None = None,
) -> tuple[list[TitleScanHit], list[TitleScanHit]]:
    """Scan followed companies first (capped per company), then every live
    matching title in scope with no silent count cap."""
    countries = profile.get("target_location_countries") or None
    span = person_year_span(profile)
    names = sorted(_clean_list(followed_companies))
    followed = (
        scan_titles(
            db,
            tf,
            countries=countries,
            year_span=span,
            companies=names,
            per_company=FOLLOWED_PER_COMPANY,
        )
        if names
        else []
    )
    lead_ids = {h.job_id for h in followed}
    all_hits = scan_titles(db, tf, countries=countries, year_span=span)
    rest = rank_title_hits([h for h in all_hits if h.job_id not in lead_ids])
    return followed, rest
