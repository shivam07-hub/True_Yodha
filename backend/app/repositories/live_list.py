"""A page of live listings.

The feed's role list, the companies list, and internships were three copies of
"open jobs, then stop." Each one scanned when the planner could not see the
live predicate on its own. Callers pass a scope. The database stops at the page.
"""

from __future__ import annotations

from typing import Any

from supabase import Client

from app.services.listing_liveness import live_only

_INTERN_OR = (
    "employment_kind.eq.internship,"
    "seniority_level.eq.intern,"
    "listing_venue.eq.myro"
)
_INTERN_SELECT = (
    "job_id, job_title, company_name, job_description, industry, apply_url, "
    "location, location_city, location_country, location_mode, locations, "
    "role_family, seniority_level, min_years_experience, max_years_experience, "
    "main_skills, listing_venue, employment_kind, stipend_low_inr, stipend_high_inr, "
    "duration_months, ppo, first_seen, is_active, listing_confidence, "
    "last_verified_live_at, last_conclusive_verification_at, reactivated_at"
)


def internship_rows(db: Any, *, venue: str | None, limit: int = 60) -> list[dict[str, Any]]:
    """Open internships, newest discovered first. Tagged rows only."""
    query = live_only(db.table("jobs").select(_INTERN_SELECT)).limit(limit)
    if venue == "myro":
        query = query.eq("listing_venue", "myro")
    else:
        query = query.or_(_INTERN_OR)
    return query.order("first_seen", desc=True).execute().data or []


def top_companies(
    db: Client,
    *,
    kind: str,
    value: str,
    limit: int,
    sort: str,
) -> list[dict[str, Any]]:
    """Counted companies in one city or one industry. The caller does not group."""
    return (
        db.rpc(
            "top_companies_at",
            {"p_kind": kind, "p_value": value, "p_limit": limit, "p_sort": sort},
        ).execute()
        .data
        or []
    )
