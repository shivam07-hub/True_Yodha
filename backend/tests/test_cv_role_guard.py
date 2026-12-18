"""A tailored CV cannot invent an employer, a title, or a wider date span."""
from __future__ import annotations

import logging
from typing import Any

import pytest

from app.repositories.cv import CVVersionsRepository, CVVersionWriteSpec
from app.services.cv_role_guard import FabricatedRoleError, assert_matches_master, drop_invented
from app.services.cv_structured_shape import BLANK_CONTACT
from tests.supabase_fake import InMemorySupabase


def _cv(*experience: dict[str, Any]) -> dict[str, Any]:
    return {
        "contact": dict(BLANK_CONTACT),
        "summary": None,
        "education": [],
        "experience": list(experience),
        "projects": [],
        "skills_line": None,
        "achievements": [],
        "certs": [],
    }


def _role(company: str, role: str, dates: str = "2020 – 2022") -> dict[str, str]:
    return {"company": company, "role": role, "dates": dates, "location": "", "bullets": ["Did the work."]}


def test_an_invented_employer_and_title_are_refused() -> None:
    master = _cv(_role("Capgemini", "Management Consulting Intern"))
    document = _cv(_role("Capgemini", "E.L.I.T.E Manager"))
    with pytest.raises(FabricatedRoleError, match="E.L.I.T.E Manager · Capgemini is not a role on your CV"):
        assert_matches_master(master, document)


def test_a_promoted_title_is_a_different_role() -> None:
    master = _cv(_role("Capgemini", "Management Consulting Intern"))
    document = _cv(_role("Capgemini", "Strategy Consultant"))
    with pytest.raises(FabricatedRoleError, match="is not a role on your CV"):
        assert_matches_master(master, document)


def test_punctuation_and_case_still_match_the_master() -> None:
    master = _cv(_role("Capgemini", "E.L.I.T.E Manager"))
    document = _cv(_role("capgemini", "ELITE Manager", "Jan 2020 – Mar 2022"))
    assert_matches_master(master, document)


def test_dates_may_narrow_and_may_not_widen() -> None:
    master = _cv(_role("Capgemini", "Intern", "2020 – 2022"))
    assert_matches_master(master, _cv(_role("Capgemini", "Intern", "Mar 2020 – Jun 2021")))
    with pytest.raises(FabricatedRoleError, match="dates go outside"):
        assert_matches_master(master, _cv(_role("Capgemini", "Intern", "2019 – Present")))


def test_a_role_added_on_the_master_passes() -> None:
    master = _cv(_role("Capgemini", "Strategy Consultant", "2021 – 2023"))
    assert_matches_master(master, _cv(_role("Capgemini", "Strategy Consultant", "2021 – 2023")))


def test_a_model_write_drops_the_invented_role_and_logs_it(caplog: pytest.LogCaptureFixture) -> None:
    master = _cv(_role("Capgemini", "Intern"))
    document = _cv(_role("Capgemini", "Intern"), _role("Capgemini", "E.L.I.T.E Manager"))
    with caplog.at_level(logging.WARNING):
        kept = drop_invented(master, document)
    assert [row["role"] for row in kept["experience"]] == ["Intern"]
    assert "metric cv.fabricated_role_dropped" in caplog.text
    assert "E.L.I.T.E Manager" in caplog.text


def _repo(rows: dict[int, dict[str, Any]]) -> tuple[CVVersionsRepository, InMemorySupabase]:
    db = InMemorySupabase({"cv_versions": list(rows.values())}, strict_filters=False)
    repo = CVVersionsRepository(db)  # type: ignore[arg-type]
    return repo, db


def test_the_write_seam_refuses_an_invented_role_and_accepts_one_on_the_master() -> None:
    held = _role("Capgemini", "Intern")
    master = {
        "id": 1,
        "user_id": "u1",
        "kind": "baseline_upload",
        "cv_structured": _cv(held),
    }
    repo, db = _repo({1: master})
    invented = CVVersionWriteSpec(
        kind="deterministic",
        job_id="job-1",
        parent_version_id=1,
        body_text="tailored",
        cv_structured=_cv(_role("Capgemini", "E.L.I.T.E Manager")),
    )
    with pytest.raises(FabricatedRoleError):
        repo.create("u1", invented)
    assert db.inserted.get("cv_versions", []) == []

    repo.create("u1", CVVersionWriteSpec(
        kind="deterministic",
        job_id="job-1",
        parent_version_id=1,
        body_text="tailored",
        cv_structured=_cv(held),
    ))
    assert db.inserted["cv_versions"][0]["cv_structured"]["experience"][0]["role"] == "Intern"
