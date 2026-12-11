"""List Reading's read target (ADR-0027): how far the /market drain reads."""
from __future__ import annotations


import pytest

from app.services.matching import list_reading

# ── the read target (ADR-0027 points 3 and 5) ─────────────────────────────────

@pytest.fixture
def _local_store(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(list_reading.settings, "redis_url", "")
    list_reading._LOCAL.clear()


def test_a_list_is_read_until_it_holds_fifteen_good_jobs(_local_store) -> None:
    assert list_reading.read_target("u1", "ctx") == list_reading.LIST_FULL == 15


def test_read_more_asks_for_one_more_list_past_what_is_on_it(_local_store) -> None:
    assert list_reading.ask_for_more("u1", "ctx", cleared=18) == 18 + list_reading.LIST_FULL
    assert list_reading.read_target("u1", "ctx") == 18 + list_reading.LIST_FULL


def test_a_change_to_what_the_judge_was_told_reads_to_a_full_list_again(_local_store) -> None:
    list_reading.ask_for_more("u1", "old-ctx", cleared=list_reading.LIST_FULL)
    assert list_reading.read_target("u1", "new-ctx") == list_reading.LIST_FULL


def test_read_more_never_lowers_the_target(_local_store) -> None:
    full = list_reading.LIST_FULL
    list_reading.ask_for_more("u1", "ctx", cleared=full)   # two lists
    assert list_reading.ask_for_more("u1", "ctx", cleared=3) == 3 * full


def test_an_unreachable_store_reads_as_one_list_not_more(monkeypatch: pytest.MonkeyPatch) -> None:
    """Not knowing means not spending — the same rule presence follows."""
    monkeypatch.setattr(list_reading.settings, "redis_url", "redis://127.0.0.1:9/0")
    assert list_reading.read_target("u1", "ctx") == list_reading.LIST_FULL
