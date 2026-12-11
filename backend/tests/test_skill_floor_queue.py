"""The Skill Floor Queue holds skill-tagging bookkeeping; `jobs` holds job facts.

Stage A's lease and verdict lived on `jobs`, the widest and
most indexed table, so every claim and settle was a `jobs` write and the
dead-man's count read `jobs` heap pages until it went blind (2026-12-05). Since
2026-12-09 one narrow row per job holds the lifecycle
(specs/ARCHITECTURE_SKILL_FLOOR_QUEUE.md, S1). These tests hold the seam: the
queue functions keep their RPC names, read the queue, and write `jobs` only
for job facts.
"""

from __future__ import annotations

import re
from pathlib import Path

_MIGRATIONS = Path(__file__).parents[2] / "database/migrations"
_TABLE = _MIGRATIONS / "20261209120000_skill_floor_queue.sql"
_LIVE = _MIGRATIONS / "20261209121000_skill_floor_queue_owns_the_lifecycle.sql"

_QUEUE_FUNCTIONS = (
    "claim_skill_floor_lease",
    "settle_skill_floor_claims",
    "count_jobs_awaiting_stage_a",
    "count_jobs_missing_skill_floor",
    "refresh_job_role_family",
)
# The bookkeeping columns S2 drops from jobs. Nothing may write them now.
_JOBS_BOOKKEEPING = (
    "skill_floor_attempted_at",
    "skill_floor_claimed_at",
    "skill_floor_claimed_by",
)


def _code(sql: str) -> str:
    return "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))


def _body(sql: str, name: str) -> str:
    return sql.split(f"CREATE OR REPLACE FUNCTION public.{name}")[1].split("$function$")[1]


def test_one_row_per_job_leaves_with_its_job_and_only_service_role_reads_it() -> None:
    sql = _code(_TABLE.read_text())

    assert "job_id       TEXT PRIMARY KEY REFERENCES public.jobs(job_id) ON DELETE CASCADE" in sql
    assert "ALTER TABLE public.skill_floor_queue ENABLE ROW LEVEL SECURITY;" in sql
    assert "REVOKE ALL ON TABLE public.skill_floor_queue FROM anon, authenticated;" in sql


def test_every_new_job_is_enqueued_whoever_inserts_it() -> None:
    # The scraper is another repo inserting straight into jobs, so the enqueue
    # cannot live in this repo's Python.
    sql = " ".join(_code(_TABLE.read_text()).split())

    assert (
        "CREATE TRIGGER trg_enqueue_skill_floor AFTER INSERT ON public.jobs "
        "REFERENCING NEW TABLE AS new_jobs FOR EACH STATEMENT "
        "EXECUTE FUNCTION private.enqueue_skill_floor();"
    ) in sql
    assert "ON CONFLICT (job_id) DO NOTHING" in sql


def test_the_queue_functions_read_the_queue_and_never_write_jobs_bookkeeping() -> None:
    sql = _LIVE.read_text()
    for name in _QUEUE_FUNCTIONS:
        body = _body(sql, name)
        assert "public.skill_floor_queue" in body, f"{name} does not read the queue"
        for column in _JOBS_BOOKKEEPING:
            assert column not in body, f"{name} still touches jobs.{column}"
        # The trigger still writes jobs.has_skill_floor until S2; nothing filters on it.
        for spelling in ("has_skill_floor IS FALSE", "has_skill_floor IS TRUE"):
            assert spelling not in body, f"{name} still asks jobs whether a job is floored"


def test_settle_writes_only_the_jobs_label_and_only_when_it_changes() -> None:
    body = _body(_LIVE.read_text(), "settle_skill_floor_claims")
    writes = re.findall(r"UPDATE public\.(\w+)", body)

    assert writes == ["skill_floor_queue", "jobs"]
    assert "SET role_function = p.role_function" in body
    assert "j.role_function IS DISTINCT FROM p.role_function" in body


def test_the_trigger_floors_the_queue_beside_the_jobs_facts() -> None:
    body = _body(_LIVE.read_text(), "refresh_job_role_family")

    assert "SET floored = resolved.has_skill_floor" in body
    assert re.findall(r"UPDATE public\.(\w+)", body) == ["skill_floor_queue", "jobs"]


def test_the_bookkeeping_is_copied_before_the_functions_switch() -> None:
    sql = _code(_LIVE.read_text())

    copy = sql.index("INSERT INTO public.skill_floor_queue")
    assert copy < sql.index("CREATE OR REPLACE FUNCTION")
    assert "ON CONFLICT (job_id) DO NOTHING" in sql[copy:sql.index("CREATE OR REPLACE FUNCTION")]


def test_stage_b_is_gone_and_stays_gone() -> None:
    """Retired 2026-12-11 (last run 2026-08-07). Nothing may call or read what
    it owned, and the drop migration removes all of it."""
    gone = (
        "claim_jobs_for_skill_judgment",
        "release_skill_judgment_claim",
        "count_jobs_awaiting_judgment",
        "skill_judged_at",
        "skill_judgment",
    )
    app = Path(__file__).parents[1] / "app"
    for path in app.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        for name in gone:
            assert name not in text, f"{path.relative_to(app)} still names {name}"
    drop = _code((_MIGRATIONS / "20261211140000_retire_stage_b.sql").read_text())
    for name in gone[:3]:
        assert f"drop function if exists public.{name}(" in drop
    assert "alter table public.skill_floor_queue drop column if exists judged_at;" in drop
    assert "alter table public.jobs drop column if exists skill_judged_at;" in drop
