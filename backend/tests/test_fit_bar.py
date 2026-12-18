"""Fit Bar: the one owner of the judge's scale and its lines (ARCHITECTURE_JUDGE_CRITERIA §3.1)."""
from __future__ import annotations

import pytest

from app.services.matching import fit_bar


def test_the_lines_are_todays_bars_doubled() -> None:
    assert fit_bar.stored(fit_bar.QUALIFIED) == 3.5
    assert fit_bar.stored(fit_bar.LEAD) == 4.0
    assert fit_bar.stored(fit_bar.WORTH_IT) == 3.0
    assert fit_bar.stored(fit_bar.BULLSEYE) == 4.3


@pytest.mark.parametrize(
    ("overall", "qualified", "lead"),
    [
        (3.49, False, False),
        (3.5, True, False),
        (3.99, True, False),
        (4.0, True, True),
        (4.8, True, True),
        ("3.5", True, False),
        (None, False, False),
        ("n/a", False, False),
        (True, False, False),
    ],
)
def test_a_pre_v6_verdict_reads_its_stored_score_on_todays_lines(overall, qualified, lead) -> None:
    assert fit_bar.qualified(overall) is qualified
    assert fit_bar.lead(overall) is lead
    assert fit_bar.qualified({"overall_score": overall}) is qualified


def test_a_v6_verdict_is_read_from_its_fit_score() -> None:
    row = {"fit_score": 70, "overall_score": 1.0}
    assert fit_bar.fit(row) == 70
    assert fit_bar.qualified(row) is True
    assert fit_bar.lead(row) is False
    assert fit_bar.qualified({"fit_score": 69, "overall_score": 4.9}) is False


def test_fit_is_the_whole_number_people_read() -> None:
    assert fit_bar.fit(3.5) == 70
    assert fit_bar.fit({"overall_score": 4.13}) == 83
    assert fit_bar.fit(None) is None
    assert fit_bar.fit({"overall_score": None}) is None
    assert fit_bar.fit(9.0) == 100
    assert fit_bar.fit(-1) == 0


def test_shown_is_out_of_ten_with_one_decimal() -> None:
    assert fit_bar.shown(3.5) == "7.0"
    assert fit_bar.shown({"fit_score": 74}) == "7.4"
    assert fit_bar.shown(None) is None


def test_mirror_round_trips_a_fit_through_the_stored_column() -> None:
    for value in range(0, 101):
        assert fit_bar.fit(fit_bar.mirror(value)) == value
        assert fit_bar.qualified(fit_bar.mirror(value)) is (value >= fit_bar.QUALIFIED)
