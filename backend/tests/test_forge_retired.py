"""Forge is gone: its table, counters, queue and every reader.

Two migrations retired it. The first rebuilt the public profile view without the
practice count before dropping `forge_sessions`; the second dropped the counters
on `user_skills`, the `practice_saves` queue, and 'forge' as a content source.
"""
from pathlib import Path

_ROOT = Path(__file__).parents[2]
_MIGRATIONS = _ROOT / "database/migrations"
DROP_TABLE = _MIGRATIONS / "20261210170000_drop_forge_sessions.sql"
DROP_REMNANTS = _MIGRATIONS / "20261210180000_retire_forge_remnants.sql"

_GONE = (
    "forge_sessions",
    "total_forge_minutes",
    "practice_saves",
    "practice-saves",
    "forged_level_up",
    "forgeSessions",
)


def test_the_public_profile_view_stops_reading_forge_sessions_before_the_drop() -> None:
    sql = DROP_TABLE.read_text()
    view_at = sql.index("CREATE VIEW public.public_profile_v AS")
    drop_at = sql.index("DROP TABLE public.forge_sessions;")
    assert sql.index("DROP VIEW public.public_profile_v;") < view_at < drop_at
    view = sql[view_at:drop_at]
    assert "forge_sessions" not in view
    for column in ("ninja_name", "mirror_score", "domain_scores", "tier_label", "diary_count", "tracker_count"):
        assert column in view


def test_the_remnants_migration_drops_every_counter_and_the_queue() -> None:
    sql = DROP_REMNANTS.read_text()
    body = sql[sql.index("BEGIN;"):]
    assert "DROP COLUMN forge_sessions_count" in body
    assert "DROP COLUMN total_forge_minutes" in body
    assert "DROP TABLE public.practice_saves;" in body
    checks = body[body.index("cv_points_source_check"):]
    assert "'forge'" not in checks


def test_no_app_code_names_forge_data() -> None:
    roots = ("backend/app", "frontend/lib", "frontend/components", "frontend/app", "frontend/mobile")
    for root in roots:
        for path in (_ROOT / root).rglob("*"):
            if path.suffix not in {".py", ".ts", ".tsx", ".css"} or "node_modules" in path.parts:
                continue
            text = path.read_text()
            for name in _GONE:
                assert name not in text, f"{path} still names {name}"
