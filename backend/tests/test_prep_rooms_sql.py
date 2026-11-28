"""`prep_rooms()` marks a listing down by the same rule as `listing_liveness`.

ONE_PREP P5: a saved job is a room unless its listing is down. The rule lives in
Python (`listing_liveness.is_down`) and, for the ladder's one round trip, in SQL
(migration 20261128130000). This holds the two equal.
"""
from __future__ import annotations

import re
from pathlib import Path

from app.services.listing_liveness import DOWN_CONFIDENCE

MIGRATION = Path(__file__).parents[2] / "database/migrations/20261128130000_prep_rooms.sql"


def _body() -> str:
    return MIGRATION.read_text().split("as $$", 1)[1].split("$$;", 1)[0]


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
