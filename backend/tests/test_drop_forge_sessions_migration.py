from pathlib import Path

_ROOT = Path(__file__).parents[2]
MIGRATION = _ROOT / "database/migrations/20261210170000_drop_forge_sessions.sql"


def test_the_public_profile_view_stops_reading_forge_sessions_before_the_drop() -> None:
    sql = MIGRATION.read_text()
    view_at = sql.index("CREATE VIEW public.public_profile_v AS")
    drop_at = sql.index("DROP TABLE public.forge_sessions;")
    assert sql.index("DROP VIEW public.public_profile_v;") < view_at < drop_at
    view = sql[view_at:drop_at]
    assert "forge_sessions" not in view
    for column in ("ninja_name", "mirror_score", "domain_scores", "tier_label", "diary_count", "tracker_count"):
        assert column in view


def test_no_app_code_reads_forge_sessions() -> None:
    for root in ("backend/app", "frontend/lib", "frontend/components", "frontend/app"):
        for path in (_ROOT / root).rglob("*"):
            if path.suffix in {".py", ".ts", ".tsx"} and "node_modules" not in path.parts:
                text = path.read_text()
                assert 'table("forge_sessions")' not in text, path
                assert "forged_level_up" not in text, path
