"""A saved role family that no live job carries any more.

2026-12-09, a real program manager: the direction named "Program Management", a skill
cluster no job has ever been filed under. Every reader of the pile scoped on it,
found nothing, and `/market` read 0/0 after their Search — while 135 live
"program manager" roles sat under Project Management. Nothing asked them to
re-pick, because the direction looked whole: a role and a level.

The save path already refused such a family (`targeting_write._scope_direction`),
but only for a family in the patch. A family that was valid when saved, or saved
before the check, or that empties out later, was never looked at again. This
pass looks on the visit the person is already making.
"""
from __future__ import annotations

from typing import Any

import pytest

from app.repositories import role_families
from app.services import direction, forward_pass

LIVE = frozenset({f"Family {n}" for n in range(200)} | {"Project Management", "Business Analysis"})


@pytest.fixture(autouse=True)
def _always_claim(monkeypatch):
    monkeypatch.setattr(forward_pass, "_claim", lambda name, user_id: True)


def _wire(monkeypatch, *, live=LIVE) -> list[dict[str, Any]]:
    commits: list[dict[str, Any]] = []
    monkeypatch.setattr("app.database.get_supabase_admin", lambda: object())
    monkeypatch.setattr("app.repositories.users.UsersRepository", lambda db: object())
    monkeypatch.setattr(role_families, "live_family_names", lambda db: live)
    monkeypatch.setattr(
        "app.services.targeting_write.commit",
        lambda repo, uid, patch: commits.append(patch),
    )
    return commits


def test_a_family_no_job_carries_leaves_the_scope_and_the_role_is_asked(monkeypatch) -> None:
    commits = _wire(monkeypatch)
    profile = {
        "target_role_titles": ["Program manager"],
        "target_roles": ["Program Management"],
        "target_seniority": "mid",
        "target_updated_at": "2026-09-16T11:34:54+00:00",
    }
    assert forward_pass.retire_dead_families("u1", profile)
    assert commits == [{
        "target_roles": [],
        "target_updated_at": "2026-09-16T11:34:54+00:00",
    }]
    # The page answering this request already shows the role as missing.
    assert direction.of(profile).missing == "role"
    assert profile["target_role_titles"] == ["Program manager"], "their own words stay"


def test_the_live_families_stay_and_only_the_dead_one_goes(monkeypatch) -> None:
    commits = _wire(monkeypatch)
    names = ["Business Analysis", "Project Management", "Program Management"]
    profile = {"target_role_titles": list(names), "target_roles": list(names)}
    assert forward_pass.retire_dead_families("u1", profile)
    assert commits[0]["role_families"] == ["Business Analysis", "Project Management"]
    # The picker wrote the family's name as the title; a dead family's name goes with it.
    assert commits[0]["target_role_titles"] == ["Business Analysis", "Project Management"]
    assert profile["target_roles"] == ["Business Analysis", "Project Management"]


def test_no_match_run_is_owed_for_a_family_that_recalled_nothing(monkeypatch) -> None:
    """The stamp is carried, not moved. A family with no live job added nothing to
    any pile, so the last run already covers what is left. Moving the stamp would
    make Match Freshness read `outstanding` and spend a Search nobody asked for."""
    commits = _wire(monkeypatch)
    forward_pass.retire_dead_families("u1", {
        "target_role_titles": ["Business Analysis", "Program Management"],
        "target_roles": ["Business Analysis", "Program Management"],
        "target_updated_at": None,
    })
    assert "target_updated_at" in commits[0]
    assert commits[0]["target_updated_at"] is None


def test_the_last_title_is_never_taken(monkeypatch) -> None:
    """A title that only names the dead family is still the person's direction
    as they see it. Emptying it would tell every surface they have no target."""
    commits = _wire(monkeypatch)
    profile = {
        "target_role_titles": ["Program Management"],
        "target_roles": ["Program Management"],
        "target_updated_at": None,
    }
    forward_pass.retire_dead_families("u1", profile)
    assert commits[0] == {"target_roles": [], "target_updated_at": None}
    assert profile["target_role_titles"] == ["Program Management"]


def test_no_titles_are_invented_for_a_profile_without_any(monkeypatch) -> None:
    commits = _wire(monkeypatch)
    profile = {"target_roles": ["Business Analysis", "Journalism"], "target_updated_at": None}
    forward_pass.retire_dead_families("u1", profile)
    assert commits == [{"target_roles": ["Business Analysis"], "target_updated_at": None}]


def test_a_live_direction_costs_no_write(monkeypatch) -> None:
    commits = _wire(monkeypatch)
    assert not forward_pass.retire_dead_families(
        "u1", {"target_role_titles": ["Project Management"], "target_roles": ["Project Management"]}
    )
    assert commits == []


def test_a_profile_without_families_is_not_looked_at(monkeypatch) -> None:
    def no_read(db):
        raise AssertionError("no family to check, no read")

    commits = _wire(monkeypatch)
    monkeypatch.setattr(role_families, "live_family_names", no_read)
    assert not forward_pass.retire_dead_families("u1", {"target_role_titles": ["Data Scientist"]})
    assert commits == []


@pytest.mark.parametrize("live", [frozenset(), frozenset({"Project Management"})])
def test_an_unreadable_or_broken_corpus_drops_nothing(monkeypatch, live) -> None:
    """Absence is not a verdict. A snapshot that cannot be read, or one far smaller
    than the market has ever been, is a broken refresh — dropping families on it
    would strand people whose roles are fine."""
    commits = _wire(monkeypatch, live=live)
    assert not forward_pass.retire_dead_families(
        "u1", {"target_role_titles": ["Data Scientist"], "target_roles": ["Data Science"]}
    )
    assert commits == []


def test_the_claim_is_per_dead_family_set(monkeypatch) -> None:
    claims: list[str] = []
    _wire(monkeypatch)
    monkeypatch.setattr(
        forward_pass, "_claim", lambda name, user_id: claims.append(name) or False
    )
    assert not forward_pass.retire_dead_families(
        "u1", {"target_roles": ["Program Management", "Journalism"]}
    )
    assert claims == ["dead_families:Journalism|Program Management"]


def test_a_failure_never_breaks_the_page(monkeypatch) -> None:
    _wire(monkeypatch)

    def boom(*_a):
        raise RuntimeError("down")

    monkeypatch.setattr("app.services.targeting_write.commit", boom)
    assert not forward_pass.retire_dead_families("u1", {"target_roles": ["Program Management"]})
    monkeypatch.setattr(role_families, "live_family_names", boom)
    assert not forward_pass.retire_dead_families("u1", {"target_roles": ["Program Management"]})


def test_the_profile_door_retires_a_dead_family_before_anything_else(monkeypatch) -> None:
    """Before the catch-all promotion, which could otherwise lift the dead family
    to primary, and before the match pass, which would run on it."""
    commits = _wire(monkeypatch)
    monkeypatch.setattr(forward_pass, "judge_unrated_yeses", lambda uid: 0)
    monkeypatch.setattr(
        forward_pass, "_promote_catch_all_primary",
        lambda uid, profile: (_ for _ in ()).throw(AssertionError("ran after a write")),
    )
    forward_pass.on_profile_read(
        "u1", {"target_roles": ["Program Management"], "target_updated_at": None}
    )
    assert commits == [{"target_roles": [], "target_updated_at": None}]


def test_a_profile_read_without_the_stamp_never_writes_one(monkeypatch) -> None:
    """Only a caller holding the whole row may carry the stamp. Writing a missing
    key as NULL would erase a real one and turn Match Freshness to `unknown`."""
    commits = _wire(monkeypatch)
    forward_pass.retire_dead_families("u1", {"target_roles": ["Program Management"]})
    assert commits == [{"target_roles": []}]


def test_the_corpus_read_is_memoised_and_a_failure_is_not() -> None:
    reads: list[str] = []

    class _Q:
        def select(self, *_a):
            return self

        def limit(self, *_a):
            return self

        def execute(self):
            reads.append("read")
            return type("R", (), {"data": [{"family": "Project Management"}, {"family": ""}]})()

    class _Db:
        def table(self, name):
            assert name == "role_family_labels"
            return _Q()

    role_families.reset_family_name_cache()
    assert role_families.live_family_names(_Db()) == frozenset({"Project Management"})
    assert role_families.live_family_names(_Db()) == frozenset({"Project Management"})
    assert reads == ["read"]

    class _Down:
        def table(self, name):
            raise RuntimeError("down")

    role_families.reset_family_name_cache()
    with pytest.raises(RuntimeError):
        role_families.live_family_names(_Down())
    # The failure was not remembered: the next read asks again.
    assert role_families.live_family_names(_Db()) == frozenset({"Project Management"})


def test_a_snapshot_at_the_row_cap_is_not_trusted() -> None:
    """PostgREST stops at its row cap. A cut-off set would read real families as
    gone, so a full page is treated as unreadable."""
    class _Q:
        def select(self, *_a):
            return self

        def limit(self, n):
            self.n = n
            return self

        def execute(self):
            rows = [{"family": f"F{i}"} for i in range(self.n)]
            return type("R", (), {"data": rows})()

    class _Db:
        def table(self, name):
            return _Q()

    role_families.reset_family_name_cache()
    assert role_families.live_family_names(_Db()) == frozenset()
