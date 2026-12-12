"""Global forward-looking invariants for database/migrations/.

Replaces 54 historical point-in-time SQL text tests that re-asserted immutable,
already-applied migrations. Live schema truth is verified by `app.schema_contract`
and `/health/ready`; this guard checks that the migrations directory itself stays
well-formed.
"""

from __future__ import annotations

import re
from pathlib import Path

_MIGRATIONS = Path(__file__).resolve().parents[2] / "database" / "migrations"
_VALID_NAME = re.compile(r"^(\d{8}(?:[a-z]|\d{6})?)_[a-z0-9_]+\.sql$")
_CONFLICT_MARKER = re.compile(r"^(?:<<<<<<<|=======|>>>>>>>)", re.MULTILINE)


def _sql_files() -> list[Path]:
    return sorted(_MIGRATIONS.glob("*.sql"))


def test_migrations_directory_is_non_empty_and_well_formed() -> None:
    files = _sql_files()
    assert files, "database/migrations/ contains no .sql files"

    bad_names: list[str] = []
    empty: list[str] = []
    conflicts: list[str] = []

    for path in files:
        if not _VALID_NAME.match(path.name):
            bad_names.append(path.name)
        text = path.read_text(encoding="utf-8")
        if not text.strip():
            empty.append(path.name)
        if _CONFLICT_MARKER.search(text):
            conflicts.append(path.name)

    assert bad_names == [], f"Unexpected migration filenames: {bad_names}"
    assert empty == [], f"Empty migration files: {empty}"
    assert conflicts == [], f"Unresolved merge conflict markers in: {conflicts}"
