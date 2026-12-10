"""The role picker finds a family from the title a person types (#74 F2).

Measured 2026-12-10: typing "program manager" offered one family, Industrial
Engineering (5 jobs). The search read each family's one sample title and its
name, and families are named for skills, not titles. 35 live program manager
roles sat under Project Management, which the search never offered; a real
direction ended on a family no job carries (#74 F1).

The refresh already reads every live title once a day, so it keeps them in
`role_family_titles`, and the search reads that table.
"""

from __future__ import annotations

from pathlib import Path

MIGRATION_PATH = (
    Path(__file__).parents[2] / "database" / "migrations" / "20261210140000_family_search_reads_titles.sql"
)
MIGRATION = MIGRATION_PATH.read_text(encoding="utf-8").lower()
BASE = (
    Path(__file__).parents[2] / "database" / "migrations" / "20261123120000_snapshot_refresh_fits_its_budget.sql"
).read_text(encoding="utf-8").lower()


def _refresh(text: str) -> str:
    body = text.split("create or replace function public.refresh_role_family_labels(")[1]
    return body.split("$function$;")[0]


def _search() -> str:
    body = MIGRATION.split("create or replace function public.list_role_families(")[1]
    return body.split("$$;")[0]


def test_the_titles_are_corpus_data_anyone_may_read() -> None:
    assert "create table if not exists public.role_family_titles" in MIGRATION
    assert "primary key (family, title)" in MIGRATION
    assert "alter table public.role_family_titles enable row level security" in MIGRATION
    assert "on public.role_family_titles for select using (true)" in MIGRATION
    # No user column: this table must never hold per-person data.
    table = MIGRATION.split("create table if not exists public.role_family_titles (")[1].split(");")[0]
    assert "user" not in table


def test_the_refresh_still_reads_the_live_jobs_once() -> None:
    fn = _refresh(MIGRATION)

    assert fn.count("from public.jobs") == 1
    assert fn.count("public.listing_is_live(") == 1
    # The titles are cleaned once and feed both the label and the new table.
    assert fn.count("regexp_replace(job_title") == 1
    assert "create temp table _rf_titles on commit drop" in fn
    assert "from pg_temp._rf_titles" in fn


def test_the_refresh_keeps_titles_only_for_families_it_kept() -> None:
    fn = _refresh(MIGRATION)

    rebuild = fn.split("delete from public.role_family_titles;")[1]
    assert rebuild.index("insert into public.role_family_titles") < rebuild.index("get diagnostics v_titles")
    # After the stale families are deleted, so no title outlives its family.
    assert fn.index("delete from public.role_family_labels where refreshed_at <> v_now") < fn.index(
        "insert into public.role_family_titles"
    )
    assert "exists (select 1 from public.role_family_labels f where f.family = t.family)" in fn
    assert "'titles', v_titles" in fn


def test_the_refresh_is_otherwise_the_body_it_replaces() -> None:
    """Every table the 20261123120000 refresh rebuilt, it still rebuilds, the same way."""
    new, old = _refresh(MIGRATION), _refresh(BASE)

    for unchanged in (
        "delete from public.role_family_skill_weights;",
        "delete from public.career_band_scope;",
        "delete from public.role_family_profile;",
        "delete from public.role_family_scope;",
        "on conflict (family) do update",
        "row_number() over (partition by family order by title_count desc, cleaned_title asc)",
    ):
        assert unchanged in old, unchanged
        assert unchanged in new, unchanged
    assert old.split("delete from public.role_family_skill_weights;")[1] == new.split(
        "delete from public.role_family_skill_weights;"
    )[1].replace("'bands', v_bands, 'titles', v_titles,\n    'refreshed_at'", "'bands', v_bands, 'refreshed_at'")


def test_search_matches_a_word_start_in_a_live_title() -> None:
    fn = _search()

    assert "join public.role_family_titles t" in fn
    # A word start, so "hr" finds HR Executive and not Shri or Chhattisgarh.
    assert "'\\m' ||" in fn
    # What was typed is escaped: "c++" is text, never a pattern.
    assert "regexp_replace(typed.q, '([.^$*+?()\\[\\]{}|\\\\])', '\\\\\\1', 'g')" in fn
    # Restore names families; it types nothing.
    assert "where p_families is null" in fn
    assert "or ti.family is not null" in fn


def test_search_ranks_a_named_family_first_then_where_the_title_is_hired() -> None:
    fn = _search()
    order = fn.split("order by", 1)[1]

    named = order.index("(snap.family ilike '%' || btrim(p_query) || '%')::integer")
    hired = order.index("coalesce(ti.hits, 0)::numeric")
    assert named < hired
    # Restore keeps its inventory order; suggestions keep fit x volume.
    assert "when p_families is not null then snap.open_count::numeric" in order
    assert "* ln(1 + snap.open_count)" in order


def test_search_keeps_its_signature_and_grants() -> None:
    fn = MIGRATION.split("create or replace function public.list_role_families(")[1].split("as $$")[0]

    for arg in ("p_skill_ids integer[]", "p_query     text", "p_limit     integer", "p_families  text[]", "p_bands     text[]"):
        assert arg in fn, arg
    assert "security definer" in fn
    assert "set search_path = ''" in fn
    # create or replace keeps the grants; no drop would lose them.
    assert "drop function" not in MIGRATION


def test_the_table_is_filled_by_the_migration_not_the_next_day() -> None:
    assert MIGRATION.rstrip().endswith("select public.refresh_role_family_labels();")
