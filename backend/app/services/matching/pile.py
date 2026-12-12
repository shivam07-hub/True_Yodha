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
from datetime import datetime, timezone
import hashlib
import json
import logging
from typing import Any

from app.services import direction, onboarding_service
from app.services.job_eligibility import person_year_span
from app.services.matching import targeting, title_filter
from app.services.matching.title_filter import TitleFilter

logger = logging.getLogger(__name__)

#: Cached Pile freshness window (seconds). Aligns with hourly `job_search_index` refresh.
PILE_CACHE_TTL_SECONDS = 3600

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
    read: int
    pending: int
    followed_unread: int
    ready: bool
    at_end: bool


@dataclass(frozen=True)
class CachedPile:
    """One materialized Pile snapshot stored in `public.user_piles` (#75 T4).

    Carries the same `followed` / `rest` / `companies` / `ids` attributes as
    `Pile`, plus `pile_id` and `built_at` so callers can detect staleness and
    page deterministically.
    """

    pile_id: str
    followed: list[str]
    rest: list[str]
    companies: frozenset[str]
    built_at: str | None = None

    @property
    def ids(self) -> list[str]:
        return self.followed + self.rest

    @classmethod
    def from_row(cls, row: dict[str, Any]) -> "CachedPile":
        return cls(
            pile_id=str(row.get("pile_id") or ""),
            followed=_ids(row.get("followed_ids")),
            rest=_ids(row.get("rest_ids")),
            companies=frozenset(_clean_list(row.get("followed_companies"))),
            built_at=str(row["built_at"]) if row.get("built_at") is not None else None,
        )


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


def pile_key(
    profile: dict[str, Any],
    tf: TitleFilter,
    followed_companies: list[str] | set[str] | frozenset[str] | None = None,
) -> str:
    """Deterministic `pile_id` bound to eval context + TitleFilter + followed companies."""
    countries = sorted(c.lower() for c in _clean_list(profile.get("target_location_countries")))
    span = person_year_span(profile)
    payload = json.dumps(
        {
            "eval_ctx": onboarding_service.eval_context_key(profile),
            "filter": tf.filter_hash,
            "followed": sorted(_clean_list(list(followed_companies or []))),
            "countries": countries,
            "span": [span[0], span[1]] if span is not None else None,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


def _age_seconds(stamp: str | None, now: datetime) -> float:
    if not stamp:
        return float("inf")
    try:
        parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return float("inf")
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return (now - parsed).total_seconds()


def is_fresh(
    cached: CachedPile | None,
    *,
    expected_pile_id: str | None = None,
    max_age_seconds: int = PILE_CACHE_TTL_SECONDS,
    now: datetime | None = None,
) -> bool:
    """Whether a cached Pile snapshot is still current for this direction/filter/TTL."""
    if cached is None or not cached.pile_id:
        return False
    if expected_pile_id and cached.pile_id != expected_pile_id:
        return False
    age = _age_seconds(cached.built_at, now or datetime.now(timezone.utc))
    return age <= max_age_seconds


def load_cached(
    db: Any,
    user_id: str,
    *,
    expected_pile_id: str | None = None,
    track_id: int | None = None,
    max_age_seconds: int | None = None,
) -> CachedPile | None:
    """Instant PK read of the cached Pile (`public.user_piles`). Zero scans."""
    from app.repositories.user_piles import UserPilesRepository

    row = UserPilesRepository(db).get(user_id, track_id=track_id)
    if not row:
        return None
    cached = CachedPile.from_row(row)
    if expected_pile_id and cached.pile_id != expected_pile_id:
        return None
    if max_age_seconds is not None and not is_fresh(cached, max_age_seconds=max_age_seconds):
        return None
    return cached


def page(
    cached: CachedPile,
    cursor: PileCursor | None = None,
    size: int = 15,
) -> PilePage:
    """Slice one deterministic page out of a cached Pile snapshot."""
    ids = cached.ids
    total = len(ids)
    offset = 0
    if cursor is not None and cursor.pile_id == cached.pile_id and cursor.offset > 0:
        offset = min(cursor.offset, total)
    limit = max(1, int(size))
    chunk = tuple(ids[offset : offset + limit])
    followed_set = set(cached.followed)
    chunk_followed = tuple(jid for jid in chunk if jid in followed_set)
    next_offset = offset + len(chunk)
    at_end = next_offset >= total
    next_cursor = None if at_end else PileCursor(pile_id=cached.pile_id, offset=next_offset)
    return PilePage(
        ids=chunk,
        followed_ids=chunk_followed,
        next_cursor=next_cursor,
        at_end=at_end,
        total=total,
    )


def summary(
    cached: CachedPile | None,
    judged_ids: set[str],
    *,
    ready: bool | None = None,
) -> PileSummary:
    """Summarize pile progress against the person's current judged verdicts."""
    if cached is None:
        return PileSummary(
            pile_id="",
            total=0,
            followed_total=0,
            read=0,
            pending=0,
            followed_unread=0,
            ready=bool(ready) if ready is not None else False,
            at_end=False,
        )
    all_ids = cached.ids
    read_count = sum(1 for jid in all_ids if jid in judged_ids)
    pending_count = max(0, len(all_ids) - read_count)
    followed_unread = sum(1 for jid in cached.followed if jid not in judged_ids)
    is_ready = True if ready is None else bool(ready)
    return PileSummary(
        pile_id=cached.pile_id,
        total=len(all_ids),
        followed_total=len(cached.followed),
        read=read_count,
        pending=pending_count,
        followed_unread=followed_unread,
        ready=is_ready,
        at_end=is_ready and pending_count == 0,
    )


def invalidate(
    db: Any,
    user_id: str,
    *,
    track_id: int | None = None,
    all_tracks: bool = False,
) -> None:
    """Drop cached Pile row(s) after direction, filter, CV, or follow edits."""
    if db is None or not hasattr(db, "table"):
        return
    from app.repositories.user_piles import UserPilesRepository

    try:
        UserPilesRepository(db).delete(user_id, track_id=track_id, all_tracks=all_tracks)
    except Exception as exc:  # noqa: BLE001 — invalidation must never break a user write
        logger.warning("metric pile.invalidate_failed user=%s reason=%s", user_id, exc.__class__.__name__)


async def build(
    db: Any,
    user_id: str,
    profile: dict[str, Any],
    *,
    followed_companies: list[str] | set[str] | frozenset[str] | None = None,
    tf: TitleFilter | None = None,
    track_id: int | None = None,
    adapter: Any | None = None,
) -> CachedPile:
    """Worker-only full Pile build: TitleFilter -> title_scan -> MeaningAdapter
    -> RRF fusion -> write `public.user_piles`. Never called on an HTTP read."""
    from app.repositories.title_filters import TitleFiltersRepository
    from app.repositories.user_piles import UserPilesRepository
    from app.services.matching import meaning_adapter, pile_order

    names = sorted(_clean_list(list(followed_companies or [])))
    aim = direction.of(profile)
    if not aim.is_set:
        empty = CachedPile(
            pile_id="",
            followed=[],
            rest=[],
            companies=frozenset(names),
            built_at=datetime.now(timezone.utc).isoformat(),
        )
        return empty

    active_tf = tf
    if active_tf is None:
        resolved, tf_status = title_filter.resolve_for_user(
            TitleFiltersRepository(db), user_id, profile, track_id=track_id
        )
        if tf_status == "drafting":
            drafted = await title_filter.run_draft(db, user_id, track_id=track_id)
            active_tf = drafted if (drafted and drafted.positive) else resolved
        else:
            active_tf = resolved

    followed_hits, rest_hits = scan_for_profile(
        db, active_tf, profile, followed_companies=names
    )
    meaning = adapter if adapter is not None else meaning_adapter.default_adapter()
    meaning_ranks = meaning.rank_candidates(db, profile, rest_hits) if rest_hits else {}
    fused_rest = pile_order.fuse_ranks(rest_hits, meaning_ranks)

    followed_ids = [h.job_id for h in followed_hits]
    rest_ids = [h.job_id for h in fused_rest]
    pid = pile_key(profile, active_tf, names)
    row = UserPilesRepository(db).upsert(
        user_id,
        pile_id=pid,
        followed_ids=followed_ids,
        rest_ids=rest_ids,
        followed_companies=names,
        track_id=track_id,
    )
    logger.info(
        "metric pile.built user=%s track=%s pile_id=%s followed=%d rest=%d vectorized=%d",
        user_id, track_id or 0, pid, len(followed_ids), len(rest_ids), len(meaning_ranks),
    )
    return CachedPile.from_row(row)


async def ensure_for_worker(
    repo: Any,
    user_id: str,
    profile: dict[str, Any],
    *,
    track_id: int | None = None,
    adapter: Any | None = None,
) -> CachedPile | Pile:
    """Return a fresh cached Pile for a worker (`feed_warm`, Match Run),
    building and caching it when missing, stale, or invalidated."""
    aim = direction.of(profile)
    names = (
        sorted(repo.get_followed_company_names(user_id))
        if hasattr(repo, "get_followed_company_names")
        else []
    )
    if not aim.is_set:
        return CachedPile(pile_id="", followed=[], rest=[], companies=frozenset(names))

    admin_db = getattr(repo, "admin_db", None)
    if admin_db is None or not hasattr(admin_db, "rpc"):
        # Unit-test fake repo without a Supabase client: prefer cached pile fake
        # if provided, otherwise fall back cleanly to legacy `read`.
        if hasattr(repo, "get_cached_pile"):
            row = repo.get_cached_pile(user_id, track_id=track_id)
            if row:
                return CachedPile.from_row(row)
        return read(repo, user_id, profile)

    from app.repositories.title_filters import TitleFiltersRepository

    resolved_tf, tf_status = title_filter.resolve_for_user(
        TitleFiltersRepository(admin_db), user_id, profile, track_id=track_id
    )
    if tf_status == "ready":
        expected = pile_key(profile, resolved_tf, names)
        cached = load_cached(
            admin_db,
            user_id,
            expected_pile_id=expected,
            track_id=track_id,
            max_age_seconds=PILE_CACHE_TTL_SECONDS,
        )
        if cached is not None:
            return cached
        return await build(
            admin_db,
            user_id,
            profile,
            followed_companies=names,
            tf=resolved_tf,
            track_id=track_id,
            adapter=adapter,
        )

    return await build(
        admin_db,
        user_id,
        profile,
        followed_companies=names,
        track_id=track_id,
        adapter=adapter,
    )
