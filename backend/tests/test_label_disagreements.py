"""Two sources of one fact about a job: counted daily, flagged as a Notice,
closed when they agree again (Shivam, 2026-12-05: flag every disagreement)."""

from __future__ import annotations

from pathlib import Path

from app.notice.board import NoticeBook
from app.notice.harvest import harvest_disagreements
from app.notice.types import Sighting
from app.services import label_disagreements
from app.services.label_disagreements import Disagreement

_MIGRATION = Path(__file__).parents[2] / "database/migrations/20261205120000_role_function_on_jobs.sql"


def _row(function: str | None, band: str | None, domain: str | None, unknown: bool = False, jobs: int = 1) -> dict[str, object]:
    return {"role_function": function, "career_band": band, "role_domain": domain, "industry_unknown": unknown, "jobs": jobs}


def test_a_stored_band_that_is_not_the_role_functions_band_disagrees() -> None:
    found = label_disagreements.count([
        _row("Software Engineering", "engineering_data", None, jobs=9),
        _row("Software Engineering", "business_product_operations", None, jobs=1),
    ])
    assert found["career_band"] == Disagreement("career_band", 1, 10)


def test_an_enrichment_domain_that_is_not_the_role_function_disagrees() -> None:
    found = label_disagreements.count([
        _row("Sales & Marketing", None, "Sales & Marketing", jobs=3),
        _row("Sales & Marketing", None, "Finance", jobs=2),
    ])
    assert found["role_domain"] == Disagreement("role_domain", 2, 5)


def test_a_band_the_sql_feed_cannot_see_is_a_disagreement_between_paths() -> None:
    found = label_disagreements.count([_row("Finance", None, None, jobs=4), _row("Finance", "business_product_operations", None)])
    assert found["career_band_unstored"] == Disagreement("career_band_unstored", 4, 5)


def test_a_job_with_no_industry_counts_whether_or_not_it_was_stamped() -> None:
    found = label_disagreements.count([_row(None, None, None, unknown=True, jobs=2), _row("Finance", None, None)])
    assert found["industry"] == Disagreement("industry", 2, 3)


def test_an_unstamped_job_takes_no_part_in_the_label_facts() -> None:
    # Forward pass: role_function is written from Stage A on, never backfilled.
    found = label_disagreements.count([_row(None, "engineering_data", "Finance", jobs=50)])
    assert (found["career_band"].compared, found["role_domain"].compared) == (0, 0)


def test_harvest_opens_a_disagreement_closes_an_agreement_and_leaves_the_untested_alone() -> None:
    sightings, proofs = harvest_disagreements(
        {
            "career_band": Disagreement("career_band", 3, 10),
            "role_domain": Disagreement("role_domain", 0, 10),
            "industry": Disagreement("industry", 0, 0),
        },
        sha="abc",
        on_main=True,
    )
    assert sightings == [Sighting.disagreement(fact="career_band")]
    assert [proof.cause_key for proof in proofs] == ["disagreement:role_domain"]


def test_a_disagreement_notice_is_keyed_by_fact_and_closes_on_agreement() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.disagreement(fact="career_band"))
    book.observe(Sighting.disagreement(fact="not_a_fact"))
    assert {row.cause_key for row in book.snapshot()} == {"disagreement:career_band", "disagreement:unknown"}

    _, proofs = harvest_disagreements(
        {"career_band": Disagreement("career_band", 0, 10)}, sha="abc", on_main=True
    )
    book.settle(proofs)
    status = {row.cause_key: row.status for row in book.snapshot()}
    assert status["disagreement:career_band"] == "closed"


def test_stage_a_stamps_the_role_function_when_it_settles_a_job() -> None:
    # The live settle (Skill Floor Queue): the verdict on the queue, the label on
    # the job, written only when it changes.
    sql = (_MIGRATION.parent / "20261209121000_skill_floor_queue_owns_the_lifecycle.sql").read_text()
    assert "SET role_function = p.role_function" in sql
    assert "j.role_function IS DISTINCT FROM p.role_function" in sql
    assert "SET attempted_at = now()" in sql
    assert "p_role_functions TEXT[] DEFAULT NULL" in sql, "a worker on the old code must keep settling"


def test_the_label_rpcs_are_worker_only() -> None:
    sql = _MIGRATION.read_text()
    for signature in ("settle_skill_floor_claims(TEXT[], TEXT[])", "job_label_crosstab()"):
        assert f"REVOKE ALL ON FUNCTION public.{signature} FROM PUBLIC, anon, authenticated;" in sql
        assert f"GRANT EXECUTE ON FUNCTION public.{signature} TO service_role;" in sql


def test_the_crosstab_counts_live_jobs_by_the_one_live_rule() -> None:
    assert "WHERE public.listing_is_live(j)" in _MIGRATION.read_text()
