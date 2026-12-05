"""Every index on `jobs` and `job_skills` names the read it serves.

Each one is paid for on every write that is not HOT, which on `jobs` is 98% of
them. On 2026-12-05, 13 of 66 indexes on the two tables served no reader
or duplicated another (20261205151000). Nothing had asked, when each one was
added, which read needed it. A migration that adds an index to either table
now has to say so, in a `-- Reader:` line, so the next cleanup has a list to
check against.

The rule starts after the cleanup. Older migrations do not reproduce the live
set: some `jobs` indexes were made outside this repo.
"""

from __future__ import annotations

import re
from pathlib import Path

_MIGRATIONS = Path(__file__).parents[2] / "database/migrations"
_CLEANUP = _MIGRATIONS / "20261205151000_jobs_index_cleanup.sql"
_SEARCH = _MIGRATIONS / "20261205150000_search_live_jobs_reads_the_title_column.sql"

_INDEX_ON_A_HOT_TABLE = re.compile(
    r"create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?\"?(\w+)\"?"
    r"\s+on\s+(?:only\s+)?(?:public\.)?\"?(jobs|job_skills)\"?\b",
    re.IGNORECASE,
)


def _code(sql: str) -> str:
    return "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))


def test_a_new_index_on_jobs_or_job_skills_names_its_reader() -> None:
    unnamed: list[str] = []
    for path in sorted(_MIGRATIONS.glob("*.sql")):
        if path.name <= _CLEANUP.name:
            continue
        sql = path.read_text()
        created = [m.group(1) for m in _INDEX_ON_A_HOT_TABLE.finditer(_code(sql))]
        if created and not re.search(r"^--\s*Reader:\s*\S", sql, re.MULTILINE):
            unnamed.append(f"{path.name}: {', '.join(created)}")
    assert not unnamed, (
        "An index on jobs/job_skills is paid for on every write. Name the read it "
        "serves in a `-- Reader:` line (the function, route or file):\n" + "\n".join(unnamed)
    )


def test_the_cleanup_drops_without_blocking_and_says_how_to_undo() -> None:
    sql = _CLEANUP.read_text()
    drops = re.findall(r"^drop index concurrently if exists public\.(\w+);", sql, re.MULTILINE)

    assert len(drops) == 13
    for name in drops:
        assert f"create index concurrently {name} on public." in sql, f"{name} has no undo line"
    # The two trigram indexes that still have readers stay.
    assert "idx_jobs_job_title_trgm_all" not in drops
    assert "idx_jobs_company_name_trgm_all" not in drops


def test_public_search_spells_the_title_the_kept_index_reads() -> None:
    """`coalesce(j.job_title, '')` could only use the dropped expression index;
    `job_title` is NOT NULL, so the bare column matches the same rows."""
    code = _code(_SEARCH.read_text())

    assert "j.job_title ilike %L" in code
    assert "coalesce(j.job_title" not in code
