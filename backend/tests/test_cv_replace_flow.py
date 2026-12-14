"""CV Replace end-to-end synchronization tests (#363).

Verifies that when an already-onboarded user replaces their Main CV:
1. `/onboarding/result` and `journey_position` open Step 1 (`awaiting_skill_confirmation`)
   instead of short-circuiting to `/market`.
2. `cv_stray_heal` never wipes old `user_skills` against an unconfirmed replacement CV.
3. Confirming the replaced CV's skills forces a fresh score recompute (never skipping on
   `score_fresh=True` over the old CV's score), updates `years_experience` when not
   user-locked, invalidates `user_piles`, and transitions to Step 2 (`awaiting_target`).
4. Confirming Target Direction on Step 2 — even when keeping the same role titles —
   stamps `target_updated_at >= baseline.created_at`, invalidates `user_piles`,
   completes the post-replace review, and enqueues `onboarding_target_refresh` (`initial_match`).
"""
from __future__ import annotations

from typing import Any

import pytest

from app.services import cv_stray_heal, onboarding_service, skill_confirmation
from tests.supabase_fake import FakeResult, InMemorySupabase


def _seed_returning_user_replacing_cv(
    *,
    skills_confirmed_at: str | None = None,
    target_updated_at: str = "2026-10-01T00:00:00+00:00",
) -> InMemorySupabase:
    return InMemorySupabase(
        tables={
            "user_onboarding_state": [
                {
                    "user_id": "u1",
                    "completed_at": "2026-10-01T00:05:00+00:00",
                    "entry_mode": "uploaded_cv",
                }
            ],
            "user_profiles": [
                {
                    "id": "u1",
                    "target_role_titles": ["Specialized Sales"],
                    "target_roles": ["Specialized Sales"],
                    "target_seniority": "mid",
                    "target_locations": ["Bengaluru"],
                    "target_career_band": "business_product_ops",
                    "explored_career_bands": ["business_product_ops"],
                    "years_experience": 6.0,
                    "years_experience_source": "cv",
                    "ninja_name": "swift-falcon-12",
                    "ninja_name_claimed_at": "2026-10-01T00:04:00+00:00",
                    "target_updated_at": target_updated_at,
                    "last_match_run_at": "2026-10-01T00:06:00+00:00",
                    "coin_balance": 800,
                }
            ],
            "cv_versions": [
                {
                    "id": 1,
                    "user_id": "u1",
                    "kind": "baseline_upload",
                    "user_version_number": 1,
                    "source": "pdf_upload",
                    "body_text": "Enterprise B2B SaaS Sales Account Executive closing deals.",
                    "cv_structured": {},
                    "skills_detected": [{"taxonomy_key": "Enterprise Sales", "evidence": "Enterprise B2B SaaS Sales"}],
                    "skills_confirmed_at": "2026-10-01T00:02:00+00:00",
                    "created_at": "2026-10-01T00:01:00+00:00",
                },
                {
                    "id": 12,
                    "user_id": "u1",
                    "kind": "baseline_upload",
                    "user_version_number": 5,
                    "source": "pdf_upload",
                    "body_text": "Freelance Video Editor delivering Premiere Pro and After Effects projects.",
                    "cv_structured": {
                        "contact": {"name": "Ashwani", "title": "Video Editor", "email": "", "phone": "", "location": "", "linkedin": ""},
                        "summary": "Video Editor",
                        "experience": [{"company": "Freelance", "role": "Video Editor", "dates": "Jan 2023 - Dec 2025", "location": "", "bullets": ["Edited videos in Premiere Pro"]}],
                        "projects": [],
                        "education": [],
                        "skills_line": "Video Editing, Adobe Premiere Pro",
                        "certs": [],
                    },
                    "skills_detected": [
                        {
                            "taxonomy_key": "Video Editing",
                            "signal_type": "project",
                            "xp_awarded": 100,
                            "evidence": "Freelance Video Editor delivering Premiere Pro and After Effects projects.",
                        }
                    ],
                    "skills_confirmed_at": skills_confirmed_at,
                    "created_at": "2026-12-14T12:00:00+00:00",
                },
            ],
            "skills": [
                {"id": 101, "taxonomy_key": "Enterprise Sales", "display_name": "Enterprise Sales"},
                {"id": 102, "taxonomy_key": "Freelance", "display_name": "Freelance"},
                {"id": 202, "taxonomy_key": "Video Editing", "display_name": "Video Editing"},
            ],
            "user_skills": [
                {
                    "id": 1,
                    "user_id": "u1",
                    "skill_id": 101,
                    "matched_level": 3,
                    "source": "cv",
                    "evidence_text": "Enterprise B2B SaaS Sales",
                    "skills": {"taxonomy_key": "Enterprise Sales"},
                },
                {
                    "id": 2,
                    "user_id": "u1",
                    "skill_id": 102,
                    "matched_level": 2,
                    "source": "cv",
                    "evidence_text": "Freelance",
                    "skills": {"taxonomy_key": "Freelance"},
                },
            ],
            "mirror_scores": [
                {
                    "user_id": "u1",
                    "total_score": 62.0,
                    "domain_scores": {},
                    "domain_skill_counts": {},
                    "gap_skills": [],
                    "rank_tier": "solid",
                    "skills_assessed": 1,
                    "version": 2,
                    "computed_at": "2026-10-01T00:03:00+00:00",
                }
            ],
            "user_piles": [
                {
                    "user_id": "u1",
                    "track_id": 0,
                    "pile_id": "old-sales-pile",
                    "followed_ids": [],
                    "rest_ids": ["sales-job-1", "sales-job-2"],
                    "followed_companies": [],
                }
            ],
            "user_memory": [],
        }
    )


def test_replaced_cv_opens_skill_confirmation_instead_of_bouncing_to_market() -> None:
    db = _seed_returning_user_replacing_cv(skills_confirmed_at=None)

    pos = onboarding_service.journey_position(db, "u1")
    assert pos["position"] == "result"

    res = onboarding_service.get_result(db, "u1")
    assert res["kind"] == "awaiting_skill_confirmation"
    assert res["baseline_version_id"] == 12
    assert [s["taxonomy_key"] for s in res["skills"]] == ["Video Editing"]


def test_stray_skill_heal_skips_unconfirmed_replacement_cv(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _seed_returning_user_replacing_cv(skills_confirmed_at=None)
    monkeypatch.setattr("app.database.get_supabase_admin", lambda: db)

    assert cv_stray_heal.enqueue_if_behind("u1") is False
    assert cv_stray_heal.heal_stray_cv_skills("u1") == 0
    assert len(db.tables["user_skills"]) == 2


def test_confirming_replaced_cv_skills_forces_recompute_and_opens_target_confirm(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = _seed_returning_user_replacing_cv(skills_confirmed_at=None)

    def _confirm_rpc(params: dict[str, Any]) -> FakeResult:
        for row in db.tables["cv_versions"]:
            if row["id"] == params["p_baseline_version_id"]:
                row["skills_confirmed_at"] = "2026-12-14T12:01:00+00:00"
        db.tables["user_skills"] = [
            {"id": idx + 1, "user_id": params["p_user_id"], **r}
            for idx, r in enumerate(params["p_skill_rows"])
        ]
        return FakeResult(data="2026-12-14T12:01:00+00:00")

    db.rpcs["confirm_cv_skills"] = _confirm_rpc
    monkeypatch.setattr("app.database.get_supabase_admin", lambda: db)
    monkeypatch.setattr(
        "app.services.taxonomy_loader.ensure_skills_in_db",
        lambda _client, keys: {k: 202 for k in keys},
    )
    monkeypatch.setattr(
        "app.services.ninja_name.suggestion_for",
        lambda *_a, **_k: {"ninja_name": "swift-falcon-12", "claimed": True},
    )

    enqueued: list[tuple[str, dict[str, Any]]] = []
    monkeypatch.setattr(
        onboarding_service.background,
        "enqueue",
        lambda _lane, job_type, payload=None, **_kw: enqueued.append((job_type, dict(payload or {}))),
    )
    monkeypatch.setattr(onboarding_service.background, "claim", lambda *_a, **_k: True)

    outcome = skill_confirmation.confirm_baseline_skills(db, "u1", 12, [])

    # Step 2 (Keep or Change Target) opens immediately after confirming a replaced CV's skills.
    assert outcome["result"]["kind"] == "awaiting_target"
    assert outcome["result"]["baseline_version_id"] == 12
    # Score refresh MUST NOT set score_fresh=True (which would skip recomputing over the old CV's score).
    score_jobs = [payload for job_type, payload in enqueued if job_type == "onboarding_target_refresh"]
    assert len(score_jobs) == 1
    assert not score_jobs[0].get("score_fresh")
    # Cached pile from the old CV is invalidated.
    assert db.tables["user_piles"] == []
    # CV-derived years_experience updates from the new CV (~3 yrs, replacing the old CV's 6 yrs).
    assert db.tables["user_profiles"][0]["years_experience"] != 6.0


def test_keeping_same_target_after_cv_replace_stamps_target_and_triggers_match_refresh(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = _seed_returning_user_replacing_cv(
        skills_confirmed_at="2026-12-14T12:01:00+00:00",
        target_updated_at="2026-10-01T00:00:00+00:00",
    )
    db.tables["role_family_labels"] = [
        {"role_family": "Specialized Sales", "is_catch_all": False}
    ]
    monkeypatch.setattr("app.database.get_supabase_admin", lambda: db)

    # Before confirming target for baseline 12, user is still on Step 2 (awaiting_target),
    # and role suggestions are NOT locked to the old CV's career band.
    seen_bands: list[Any] = []
    monkeypatch.setattr(
        "app.services.ninja_name.suggestion_for",
        lambda *_a, **_k: {"ninja_name": "swift-falcon-12", "claimed": True},
    )
    monkeypatch.setattr(
        onboarding_service,
        "RoleFamiliesRepository",
        lambda _db: type("RF", (), {
            "user_skill_ids": lambda _s, _u: [202],
            "list_families": lambda _s, *_a, **kw: (
                seen_bands.append(kw.get("bands")) or [{"family": "Video Production", "open_count": 25}]
            ),
            "resolve_families": lambda _s, *_a, **_k: [{"family": "Specialized Sales", "open_count": 40}],
            "list_bands": lambda _s, *_a, **_k: [],
            "family_flags": lambda _s, names: {n: False for n in names},
        })(),
    )
    target_step = onboarding_service.get_result(db, "u1")
    assert target_step["kind"] == "awaiting_target"
    assert seen_bands == [None]
    assert [f["family"] for f in target_step["families"]] == ["Specialized Sales", "Video Production"]

    enqueued: list[tuple[str, dict[str, Any]]] = []
    monkeypatch.setattr(
        onboarding_service.background,
        "enqueue",
        lambda _lane, job_type, payload=None, **_kw: enqueued.append((job_type, dict(payload or {}))),
    )

    # User keeps the exact same target ("Specialized Sales") on Step 2 and submits.
    onboarding_service.save_target(
        db,
        "u1",
        role_titles=["Specialized Sales"],
        role_families=["Specialized Sales"],
        seniority="mid",
        locations=["Bengaluru"],
    )

    # Target timestamp advances past baseline.created_at, pile invalidates, refresh enqueues,
    # and journey returns to onboarding_complete -> /market.
    assert db.tables["user_profiles"][0]["target_updated_at"] >= "2026-12-14T12:00:00+00:00"
    assert db.tables["user_piles"] == []
    assert any(job_type == "onboarding_target_refresh" for job_type, _ in enqueued)
    assert onboarding_service.get_result(db, "u1")["kind"] == "onboarding_complete"
    assert onboarding_service.journey_position(db, "u1")["position"] == "completed"


def test_cv_replace_match_recompute_charges_50_coins_once_and_never_on_first_cv(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import asyncio
    from app.services import coin_history, cv_workflow, xp_policy
    from app.services.jobs_workflow import MatchComputeOutcome
    from app.services.matching import feed_warm

    db = _seed_returning_user_replacing_cv(skills_confirmed_at="2026-12-14T12:01:00+00:00")
    db.tables["coin_ledger"] = []

    def _charge_coins(params: dict[str, Any]) -> FakeResult:
        prof = db.tables["user_profiles"][0]
        bal = int(prof["coin_balance"])
        amt = int(params["p_amount"])
        if bal - amt < int(params.get("p_floor", 0)):
            return FakeResult(data=None)
        prof["coin_balance"] = bal - amt
        db.tables["coin_ledger"].append(
            {
                "id": len(db.tables["coin_ledger"]) + 1,
                "user_id": params["p_user_id"],
                "delta": -amt,
                "balance_after": prof["coin_balance"],
                "action": params["p_action"],
                "ref_table": params.get("p_ref_table"),
                "ref_id": params.get("p_ref_id"),
                "created_at": "2026-12-14T12:03:00+00:00",
            }
        )
        return FakeResult(data=prof["coin_balance"])

    db.rpcs["charge_coins"] = _charge_coins
    monkeypatch.setattr(cv_workflow, "get_supabase_admin_batch", lambda: db)
    monkeypatch.setattr(feed_warm, "enqueue_feed_warm", lambda *_a, **_k: True)

    async def _fresh_outcome(*_a: Any, **_k: Any) -> MatchComputeOutcome:
        from datetime import date
        return MatchComputeOutcome(
            kind="written",
            matches_written=12,
            batch_week=date(2026, 12, 14),
            context_key="ctx-12",
        )

    monkeypatch.setattr(cv_workflow.match_run, "run_match", _fresh_outcome)

    # 1) Returning user with 2 uploaded baselines (1 -> 12): charges 50 coins once for baseline 12.
    asyncio.run(cv_workflow._trigger_initial_match_compute("u1", force_context_refresh=True))
    assert xp_policy.CV_REPLACE_MATCH_COINS == 50
    assert db.tables["user_profiles"][0]["coin_balance"] == 750
    assert len(db.tables["coin_ledger"]) == 1
    entry = db.tables["coin_ledger"][0]
    assert entry["action"] == "cv_replace_match"
    assert entry["ref_table"] == "cv_versions"
    assert entry["ref_id"] == "12"
    assert coin_history.format_ledger_label(entry) == "Recomputed jobs for new CV"

    # 2) Re-running initial_match for the same baseline 12 is idempotent (no second 50-coin charge).
    asyncio.run(cv_workflow._trigger_initial_match_compute("u1", force_context_refresh=True))
    assert db.tables["user_profiles"][0]["coin_balance"] == 750
    assert len(db.tables["coin_ledger"]) == 1

    # 3) First-time user with only 1 uploaded baseline is NEVER charged CV_REPLACE_MATCH_COINS.
    db.tables["cv_versions"] = [db.tables["cv_versions"][0]]
    db.tables["coin_ledger"] = []
    db.tables["user_profiles"][0]["coin_balance"] = 800
    asyncio.run(cv_workflow._trigger_initial_match_compute("u1", force_context_refresh=True))
    assert db.tables["user_profiles"][0]["coin_balance"] == 800
    assert db.tables["coin_ledger"] == []
