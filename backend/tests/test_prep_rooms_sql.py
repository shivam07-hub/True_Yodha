"""`prep_rooms()` marks a listing down by the same rule as `listing_liveness`.

ONE_PREP P5: a saved job is a room unless its listing is down. The rule lives in
Python (`listing_liveness.is_down`) and, for the ladder's one round trip, in SQL
(migration 20261128130000). This holds the two equal.
"""
from __future__ import annotations

import re
from pathlib import Path

from app.services.listing_liveness import DOWN_CONFIDENCE

# The live definition; 20261128130000 holds its history. 20261130150000 added
# `asks`, what an unloaded listing asked, carried onto the person.
MIGRATION = Path(__file__).parents[2] / "database/migrations/20261130150000_carried_asks.sql"


def _body() -> str:
    fn = MIGRATION.read_text().split("create function public.prep_rooms()", 1)[1]
    return fn.split("as $$", 1)[1].split("$$;", 1)[0]


def test_down_is_inactive_or_a_closing_confidence() -> None:
    body = _body()
    assert "j.is_active is false" in body
    listed = set(re.findall(r"'([a-z_]+)'", body.split("listing_confidence in (", 1)[1].split(")", 1)[0]))
    assert listed == set(DOWN_CONFIDENCE)


def test_a_missing_listing_is_not_down() -> None:
    # "absence is not a close" (listing_liveness).
    body = _body()
    assert "left join public.jobs j" in body
    assert body.count("coalesce(") == 1 and ", false) as down" in body


def test_it_reads_only_the_callers_applications() -> None:
    sql = MIGRATION.read_text()
    assert "where a.user_id = auth.uid()" in _body()
    assert "security definer" in sql
    assert "set search_path to ''" in sql
    assert "revoke all on function public.prep_rooms() from public, anon" in sql
    assert "grant execute on function public.prep_rooms() to authenticated" in sql


def test_a_gone_listing_hands_over_what_it_asked() -> None:
    """`job_skills` CASCADEs with the listing; the carried asks are what is left."""
    body = _body()
    assert "case when j.job_id is null then carried.asks end as asks" in body
    assert "where c.user_id = auth.uid()" in body


def test_an_unloaded_saved_job_comes_back_as_carried_never_as_a_room() -> None:
    body = _body()
    assert "select carried.job_id, 'carried', carried.company, true, carried.asks" in body
    # Only jobs the person no longer has an application row for.
    assert "a.user_id = auth.uid() and a.job_id = carried.job_id" in body
