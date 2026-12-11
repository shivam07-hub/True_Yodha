"""Retired features stay retired: no app code names what they left behind.

Forge went 2026-12-10 (20261210170000, 20261210180000). Diary, skill upvotes,
the CV evidence summary, the approved stored copies and onboarding columns, and
the dead tables and functions went 2026-12-11 (20261211100000). A name on this
list in app code is a reader or writer of something the database no longer has.
"""
import re
from pathlib import Path

_ROOT = Path(__file__).parents[2]
_MIGRATIONS = _ROOT / "database/migrations"

_GONE = re.compile(
    r"forge_sessions|total_forge_minutes|forged_level_up|forgeSessions"
    r"|practice_saves|practice-saves|skill_upvotes|skill-upvotes"
    r"|\bdaily_logs\b|user_milestones|/diary/|cv/evidence|CVEvidence"
    r"|\btarget_location\b|\btarget_location_country\b|\btarget_role_title\b|\bskill_scores\b"
    r"|result_seen_at|score_gap_reviewed_at|activation_kind|preview_payload|tailored_cv_created_at"
)
_ROOTS = ("backend/app", "frontend/lib", "frontend/components", "frontend/app", "frontend/mobile")


def test_no_app_code_names_a_retired_object() -> None:
    offenders = []
    for root in _ROOTS:
        for path in (_ROOT / root).rglob("*"):
            if path.suffix not in {".py", ".ts", ".tsx", ".css"} or "node_modules" in path.parts:
                continue
            for number, line in enumerate(path.read_text().splitlines(), 1):
                if _GONE.search(line):
                    offenders.append(f"{path.relative_to(_ROOT)}:{number}")
    assert offenders == []


def test_forge_sessions_left_the_profile_view_before_the_table_went() -> None:
    sql = (_MIGRATIONS / "20261210170000_drop_forge_sessions.sql").read_text()
    view_at = sql.index("CREATE VIEW public.public_profile_v AS")
    drop_at = sql.index("DROP TABLE public.forge_sessions;")
    assert sql.index("DROP VIEW public.public_profile_v;") < view_at < drop_at
    assert "forge_sessions" not in sql[view_at:drop_at]


def test_the_profile_view_drops_the_diary_count_before_daily_logs_goes() -> None:
    sql = (_MIGRATIONS / "20261211100000_retire_dead_features.sql").read_text()
    body = sql[sql.index("BEGIN;"):]
    view_at = body.index("CREATE VIEW public.public_profile_v AS")
    drop_at = body.index("DROP TABLE public.daily_logs")
    assert view_at < drop_at
    view = body[view_at:drop_at]
    assert "daily_logs" not in view and "diary_count" not in view
    assert "tracker_count" in view


def test_hosted_fit_is_rewritten_before_its_column_drops() -> None:
    sql = (_MIGRATIONS / "20261211100000_retire_dead_features.sql").read_text()
    body = sql[sql.index("BEGIN;"):]
    fit = body[body.index("CREATE OR REPLACE FUNCTION private.hosted_fit"):body.index("DROP VIEW")]
    assert not re.search(r"\btarget_location\b", fit)
    assert fit and body.index("private.hosted_fit") < body.index("DROP COLUMN target_location,")
