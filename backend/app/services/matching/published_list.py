"""The /market list is the career-ops judgment, not the overlap sieve.

A job is on the list when this person's judge scored it at least 3.5 and said
Apply or Negotiate. Skips stay stored and do not pad the page. Unscored jobs
are the pending pile. The notice names the larger cut: a thin aspiration
pool, or the skills the skipped roles asked for.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.services.internships import hosted_fields
from app.services.listing_time import verdict as listing_time

SHOW_FLOOR = 3.5
WORTH = frozenset({"Apply", "Negotiate"})
# A full list: what the drain reads until (List Reading, ADR-0027) and what
# decides which sentence the notice leads with. Never a pad and never a display
# cap — every card that clears is shown, and Read more raises the reading target.
# 15 since 2026-12-11 (Shivam: "10-15 really good jobs that they save and apply
# to is a win"), down from 40: past 15 the drain was paying to judge jobs a
# person does not get to, the way career-ops stops at the few worth applying to.
LIST_FULL = 15


def worth_showing(overall: Any, recommendation: Any) -> bool:
    try:
        score = float(overall)
    except (TypeError, ValueError):
        return False
    if score < SHOW_FLOOR:
        return False
    rec = str(recommendation or "").strip()
    return not rec or rec in WORTH


def order_by_score(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(
        rows,
        key=lambda row: (-float(row["overall_score"]), str(row.get("job_id") or "")),
    )


def kept(profile: dict[str, Any], rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The rows this list shows: worth showing by the verdict, then only if the
    listing is still open and still fits where and at what level this person
    looks now (Admission), best first, each role once."""
    from app.services.matching import admission

    return _once(order_by_score(admission.admitted(profile, [
        row for row in rows
        if worth_showing(row.get("overall_score"), row.get("recommendation"))
    ])))


def _once(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One card per role at a company in a place, the best-scored copy.

    The Pile reads each role once (`title_scan`, #75), but verdicts stored on
    copies before that stay: two identical listings at one company in one city
    with two requisition ids."""
    seen: set[tuple[str, str, str]] = set()
    out: list[dict[str, Any]] = []
    for row in rows:
        job = row.get("jobs") or {}
        key = tuple(
            " ".join(str(job.get(field) or "").casefold().split())
            for field in ("company_name", "job_title", "location_city")
        )
        if key[1]:
            # A card with no title cannot be said to repeat another.
            if key in seen:
                continue
            seen.add(key)
        out.append(row)
    return out


def cleared_current(repo: Any, user_id: str, profile: dict[str, Any]) -> int:
    """How many cards the list shows from verdicts current for `profile` — the
    count List Reading stops at. Stale cards do not count: they are re-read."""
    from app.services.matching import verdict_currency

    currency = verdict_currency.for_profile(profile)
    current = [
        row for row in (repo.get_user_match_stack(user_id) or [])
        if row.get("overall_score") is not None and currency.of(row) == "current"
    ]
    return len(kept(profile, current))


def larger_cut(pool: int, cleared: int) -> str | None:
    """Which shortage removed more jobs. None when the list is not short."""
    if cleared >= LIST_FULL:
        return None
    skipped = max(0, pool - cleared)
    aspiration_gap = max(0, LIST_FULL - pool)
    if skipped > aspiration_gap and skipped > 0:
        return "skills"
    if pool < LIST_FULL:
        return "aspirations"
    return None


def skill_lines(skipped: list[dict[str, Any]], *, limit: int = 5) -> list[str]:
    seen: list[str] = []
    for row in skipped:
        for concern in row.get("concerns") or []:
            text = str(concern).strip()
            if text and text not in seen:
                seen.append(text)
            if len(seen) >= limit:
                return seen
    return seen


def cause_line(cause: str, skills: list[str]) -> str:
    if cause == "skills" and skills:
        named = _join(skills)
        return (
            f"These roles want {named}. "
            "Closing that gap is what adds jobs you can apply to."
        )
    if cause == "skills":
        return "The roles in your aspirations want experience your CV does not show yet. Closing that gap is what adds jobs you can apply to."
    return "Your aspirations match a thin part of the market. Adding a direction is what brings more roles in."


def notice(
    *,
    reading: bool,
    cause: str | None,
    skills: list[str],
    cv_replaced: bool,
    out_of_coins: bool = False,
) -> str | None:
    """The one sentence, once the read has something to say.

    While jobs are still being opened the count lives on `read` / `pending` /
    `cleared` and the client draws it beside the loom. A sentence here used to
    say "Read 0 of the 1000 most recently checked…", which named an unfinished
    window as a finished judgment.
    """
    parts: list[str] = []
    if cv_replaced:
        parts.append("These matches are for the CV you replaced. Reading the one you saved.")
    if out_of_coins:
        parts.append("Paused — you're out of Myro Coins. Add coins to keep reading new roles.")
    if not reading and cause and not cv_replaced and not out_of_coins:
        parts.append(cause_line(cause, skills))
    text = " ".join(parts).strip()
    return text or None


def _join(items: list[str]) -> str:
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return f"{', '.join(items[:-1])}, and {items[-1]}"



def assemble(repo: Any, user_id: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Cards worth showing, plus the honest account of the pile still open.

    Current verdicts first, then stale ones (same CV, same direction, judged
    under rules or facts that have since moved) marked `rereading` until the
    drain re-reads them. A returning person sees the list they were judged
    for, not nothing (Verdict Currency, #55 S1).
    """
    from app.services import deal_breakers, direction
    from app.services.matching import judgment_meter, pile, targeting, verdict_currency

    profile = targeting.for_ranking(repo, user_id).ranking_profile()
    latest = (
        repo.get_latest_baseline_id(user_id)
        if hasattr(repo, "get_latest_baseline_id") else None
    )
    profile["baseline_version_id"] = latest
    currency = verdict_currency.for_profile(profile)
    aim = direction.of(profile)
    pile_ready = True
    if hasattr(repo, "get_cached_pile"):
        # HTTP read path reads ONLY the cached Pile (one PK lookup, zero scans).
        cached_row = repo.get_cached_pile(user_id)
        if cached_row:
            the_pile: Any = pile.CachedPile.from_row(cached_row)
        else:
            pile_ready = not aim.is_set
            followed_names = (
                frozenset(repo.get_followed_company_names(user_id))
                if hasattr(repo, "get_followed_company_names")
                else frozenset()
            )
            the_pile = pile.Pile(followed=[], rest=[], companies=followed_names)
    else:
        the_pile = pile.Pile(followed=[], rest=[], companies=frozenset())
    pool = the_pile.ids

    stack = [
        row for row in (repo.get_user_match_stack(user_id) or [])
        if row.get("overall_score") is not None
    ]
    current = [row for row in stack if currency.of(row) == "current"]
    stale = [row for row in stack if currency.of(row) == "stale"]
    current_kept = kept(profile, current)
    rereading = kept(profile, stale)

    judged = {str(row.get("job_id")) for row in current}
    all_stack_ids = {str(row.get("job_id")) for row in stack if row.get("job_id")}
    read = sum(1 for job_id in pool if job_id in judged)
    pending = max(0, len(pool) - read)
    followed_unread = sum(1 for job_id in the_pile.followed if job_id not in judged)
    # User-Pulled List Reading (ADR-0027 amended): `/market` never auto-starts an
    # LLM drain on mount or scroll. `reading` is True ONLY when a search or
    # explicit `read_more` drain is actually in flight for this user (or mid-run
    # while early `<3.5` Skip verdicts stream in on a replaced CV, #363).
    from app.services.background import debounce
    from app.services.job_refresh._dispatch import user_has_live_refresh

    has_unjudged_pile = (not pile_ready) or bool(rereading) or followed_unread > 0 or pending > 0
    in_flight_claim = user_has_live_refresh(user_id) or debounce.is_claimed(f"feed_warm:{user_id}")
    mid_run_early_skips = bool(current) and not current_kept and pending > 0
    actively_reading = in_flight_claim or mid_run_early_skips

    cv_replaced = False
    source = current
    shown = current_kept
    # Keep the prior CV's same-direction list on screen until at least one
    # worth-showing (>=3.5) card lands for the new CV, or until reading the new
    # CV finishes empty — never flashing an empty list when the first few new
    # verdicts are Skips, and never showing cards from a different direction (#363).
    if not current_kept and not rereading and (not current or actively_reading):
        previous = [
            row for row in stack
            if verdict_currency.same_direction_replaced_cv(profile, row)
        ]
        prev_kept = kept(profile, previous)
        if prev_kept:
            source = previous
            shown = prev_kept
            cv_replaced = True

    # A stale verdict never outranks a current one, whatever it scored.
    visible = shown + rereading
    skipped = [
        row for row in source + stale
        if not worth_showing(row.get("overall_score"), row.get("recommendation"))
    ]
    out_of_coins = has_unjudged_pile and not judgment_meter.can_judge(user_id)
    reading = actively_reading and not out_of_coins
    can_read_more = (pending > 0 and out_of_coins) or (
        (not reading) and bool(visible) and has_unjudged_pile and not out_of_coins
    )
    pile_exhausted = pile_ready and aim.is_set and pending == 0 and not rereading and followed_unread == 0
    cause = (
        None
        if reading or cv_replaced or out_of_coins or not visible
        else larger_cut(len(pool), len(visible))
    )
    skills = skill_lines(skipped) if cause == "skills" else []
    text = notice(
        reading=reading,
        cause=cause,
        skills=skills,
        cv_replaced=cv_replaced,
        out_of_coins=out_of_coins,
    )
    floor = deal_breakers.read(profile).pay_floor_lpa
    followed_companies = the_pile.companies
    if not followed_companies and hasattr(repo, "get_followed_company_names"):
        followed_companies = frozenset(repo.get_followed_company_names(user_id))
    vetted_cards = [_card(row, floor, followed=followed_companies) for row in shown] + [
        _card(row, floor, rereading=True, followed=followed_companies) for row in rereading
    ]
    ranked_count = len(vetted_cards)

    discovery_cards: list[dict[str, Any]] = []
    needs_followed_discovery = followed_unread > 0 or (not pile_ready and bool(followed_companies))
    if hasattr(repo, "discover_deterministic_feed") and (ranked_count == 0 or needs_followed_discovery):
        discovery_rows = repo.discover_deterministic_feed(
            user_id,
            profile,
            the_pile,
            exclude_job_ids=all_stack_ids | {str(c.get("job_id")) for c in vetted_cards},
            include_non_followed=(ranked_count == 0),
        )
        discovery_cards = [_card(row, floor, followed=followed_companies) for row in discovery_rows]

    cards = vetted_cards + discovery_cards
    return cards, {
        "reading": reading,
        "can_read_more": can_read_more,
        "out_of_coins": out_of_coins,
        "pile_exhausted": pile_exhausted,
        "read": read,
        "pending": pending,
        "cleared": ranked_count,
        "ranked_count": ranked_count,
        "notice": text,
        "cause": cause,
        "skills": skills,
        "cv_replaced": cv_replaced,
    }


def _card(
    row: dict[str, Any], floor: float | None = None, *, rereading: bool = False,
    followed: frozenset[str] = frozenset(),
) -> dict[str, Any]:
    from app.schemas.jobs import MatchEval
    from app.services.deal_breakers import below_floor
    from app.services.listing_description import has_description

    job = row.get("jobs") or {}
    me = MatchEval.model_validate(row)
    raw_skills = job.get("main_skills") or []
    skills = [str(s) for s in raw_skills if isinstance(s, str) and s.strip()]
    matched = [str(s) for s in (row.get("matched_skills") or []) if s]
    return {
        "job_id": str(row.get("job_id") or ""),
        "job_title": job.get("job_title") or "Untitled role",
        "company_name": job.get("company_name"),
        "job_description": None,
        "location": job.get("location"),
        "location_city": job.get("location_city"),
        "location_country": job.get("location_country"),
        "location_mode": job.get("location_mode"),
        "location_quality": job.get("location_quality"),
        "locations": list(job.get("locations") or []),
        "role_family": job.get("role_family"),
        "seniority_level": job.get("seniority_level"),
        "min_years_experience": job.get("min_years_experience"),
        "max_years_experience": job.get("max_years_experience"),
        "industry": job.get("industry"),
        "source_url": job.get("apply_url"),
        **listing_time(job, now=datetime.now(timezone.utc)).card(),
        "is_active": bool(job.get("is_active", True)),
        "skills": skills[:8],
        "matched_skills": matched,
        "matched_skill_count": len(matched),
        "overall_score": row.get("overall_score"),
        "grade": row.get("grade"),
        "recommendation": row.get("recommendation"),
        "legitimacy_tier": row.get("legitimacy_tier"),
        "legitimacy_reason": row.get("legitimacy_reason"),
        "archetype": row.get("archetype"),
        "match_score": me.match_score,
        "verdict": me.verdict,
        "is_strong": me.is_strong,
        "track_id": row.get("track_id"),
        "ctc_low_lpa": me.ctc_low_lpa,
        "ctc_high_lpa": me.ctc_high_lpa,
        "ctc_basis": me.ctc_basis,
        "pay_below_floor": below_floor(floor, me.ctc_high_lpa),
        "rereading": rereading,
        # The company published only a title, so the verdict was read off it.
        # Deterministic feed rows omit `job_description` over the wire (`_FEED_COLUMNS`)
        # and mark `_description_omitted_on_feed` so we don't mislabel them title-only.
        "title_only": (
            False
            if job.get("_description_omitted_on_feed")
            else not has_description(job.get("job_description"))
        ),
        "followed_company": (job.get("company_name") or "").strip() in followed,
        **hosted_fields(job),
    }
