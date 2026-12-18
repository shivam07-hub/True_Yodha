"""The weekly split read (ARCHITECTURE_JUDGE_CRITERIA §4): per arm, the share of
judged jobs acted on above and below the line, each job on its own judge."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]


def _split() -> Any:
    spec = importlib.util.spec_from_file_location(
        "judge_split", ROOT / "backend" / "scripts" / "judge_split.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses resolve their module by name
    spec.loader.exec_module(module)
    return module


ARMS = {"a": "v5", "b": "v6"}


def test_each_job_counts_on_its_persons_arm_and_its_own_judge() -> None:
    split = _split()
    shown = [("a", "1"), ("a", "2"), ("b", "1"), ("b", "2"), ("b", "3"), ("a", "9")]
    verdicts = {
        ("a", "1"): {"overall_score": 4.0},                    # v5, above
        ("a", "2"): {"overall_score": 2.0},                    # v5, below
        ("b", "1"): {"overall_score": 4.1, "fit_score": 82},   # v6, above
        ("b", "2"): {"overall_score": 3.0, "fit_score": 60},   # v6, below
        ("b", "3"): {"overall_score": 4.5},                    # still v5 on a v6 person
    }
    acted = {("a", "1"), ("b", "1"), ("b", "3")}
    read = split.read_split(shown, verdicts, acted, arm_of=ARMS.__getitem__)
    assert (read["v5"].above.shown, read["v5"].above.acted, read["v5"].below.shown) == (1, 1, 1)
    assert (read["v6"].above.shown, read["v6"].above.acted, read["v6"].below.shown) == (1, 1, 1)
    assert read["v6"].other_judge == 1
    assert read["v5"].people == {"a"}


def test_a_scored_criterion_without_evidence_is_counted() -> None:
    split = _split()
    good = {"fit_score": 80, "criteria": [
        {"key": "role", "score": 90, "evidence": {"jd": "Lead pre-sales"}},
        {"key": "must_haves", "score": 50, "evidence": {"asks": [{"ask": "SQL", "cv": None}]}},
        {"key": "growth", "score": None, "evidence": {}},
    ]}
    bad = {"fit_score": 70, "criteria": [{"key": "role", "score": 90, "evidence": {"jd": None}}]}
    check = split.integrity([good, bad])
    assert (check.rows, check.unevidenced, check.distinct_scores) == (2, 1, 2)
