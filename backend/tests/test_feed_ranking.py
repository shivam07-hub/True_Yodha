"""The Match Verdict attached to a pick — routers/jobs/match.py:_attach_verdicts.

A pick keeps the editor's order; the brain's verdict rides on it as information.
Until 2026-12-11 this was `list._rank_feed_rows`, whose reorder branch (brain-read
cards first, by verdict, grouped by search) had no caller once /market began
ordering by the judge's score. Its tests went with it.
"""
from __future__ import annotations

from app.routers.jobs.match import _attach_verdicts


def _row(job_id: str) -> dict:
    return {"job_id": job_id, "job_title": f"Role {job_id}", "matched_skill_count": 1}


def _ev(overall: float, *, overlap: float = 70.0, rec: str = "Apply", sen: str = "compatible") -> dict:
    return {"overall_score": overall, "overlap_score": overlap, "recommendation": rec,
            "grade": "A", "seniority_compatibility": sen, "legitimacy_tier": "high_confidence",
            "archetype": "builder"}


def test_the_order_is_kept_and_the_verdicts_are_shown() -> None:
    rows = [_row("b"), _row("a"), _row("c")]
    evals = {"a": _ev(4.5), "c": _ev(3.6), "b": _ev(3.1)}
    _attach_verdicts(rows, evals)
    assert [r["job_id"] for r in rows] == ["b", "a", "c"]
    # The badge is information; withholding it would be a second wrong answer.
    assert rows[1]["verdict"] == "strong"
    assert rows[1]["match_score"] == 90


def test_no_evals_leaves_the_rows_untouched() -> None:
    rows = [_row("a"), _row("b")]
    _attach_verdicts(rows, {})
    assert rows == [_row("a"), _row("b")]


def test_the_pick_carries_pick_reason_from_the_badge_read() -> None:
    from app.repositories.jobs import JobsRepository

    assert "pick_reason" in JobsRepository._MATCH_EVAL_BADGE_COLS
    rows = [_row("a"), _row("b")]
    evals = {
        "a": _ev(4.0) | {"pick_reason": " You already ran this billing rewrite. "},
        "b": _ev(3.2) | {"pick_reason": None, "summary": "internal note"},
    }
    _attach_verdicts(rows, evals)
    by_id = {r["job_id"]: r for r in rows}
    assert by_id["a"]["pick_reason"] == " You already ran this billing rewrite. "
    assert by_id["b"]["pick_reason"] is None


def test_the_pick_carries_which_search_found_it() -> None:
    rows = [_row("a")]
    _attach_verdicts(rows, {"a": _ev(4.0) | {"track_id": 7}})
    assert rows[0]["track_id"] == 7


def test_a_pick_says_when_the_company_published_only_a_title() -> None:
    """The picks route sets it beside `rereading`; the card draws "Title only"."""
    from pathlib import Path

    src = (Path(__file__).parents[1] / "app/routers/jobs/match.py").read_text()
    assert 'row["title_only"] = not has_description(row.get("job_description"))' in src
