"""Publish reviewed baseline skills, then unlock scoring and matching."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status
from supabase import Client

from app.repositories.cv import CVVersionsRepository
from app.repositories.scores import ScoresRepository
from app.repositories.users import UsersRepository
from app.services import direction, onboarding_service, scoring
from app.services.experience_years import seniority_from_cv


_REMOVED_BY_USER = "User removed this extracted CV skill."


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalized_overrides(
    scores_repo: ScoresRepository,
    overrides: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Collapse to one ruling per skill, resolving key-identified items to ids.

    Callers may name a skill by ``taxonomy_key`` instead of ``skill_id``; keys
    that are not in the catalog are dropped rather than raising, because they
    would also be dropped by the publish path — an unresolvable skill cannot be
    included, and excluding one is already the outcome.
    """
    by_skill: dict[int, dict[str, Any]] = {}
    named = [
        key
        for item in overrides
        if item.get("skill_id") is None
        and (key := str(item.get("taxonomy_key") or "").strip())
    ]
    ids_by_key = scores_repo.get_skill_ids_for_keys(named) if named else {}
    for item in overrides:
        raw_id = item.get("skill_id")
        key = str(item.get("taxonomy_key") or "").strip()
        if raw_id is None:
            resolved = ids_by_key.get(key) if key else None
            if resolved is None:
                continue
            skill_id = resolved
        else:
            skill_id = int(raw_id)
        evidence = str(item.get("evidence_text") or "").strip()
        by_skill[skill_id] = {
            "skill_id": skill_id,
            "taxonomy_key": key,
            "action": item["action"],
            "evidence_text": evidence or _REMOVED_BY_USER,
            "source_location": item.get("source_location") or {},
        }
    return list(by_skill.values())


def _reviewed_rows(
    base_rows: list[dict[str, Any]],
    overrides: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    # `taxonomy_key` rides along: the evidence rule names the skill, and
    # dropping a key we already hold made the publish path read it back.
    rows = {
        int(row["skill_id"]): {
            "skill_id": int(row["skill_id"]),
            "taxonomy_key": str(row.get("taxonomy_key") or ""),
            "matched_level": int(row["matched_level"]),
            "source": "cv",
            "evidence_text": str(row.get("evidence_text") or ""),
        }
        for row in base_rows
    }
    for item in overrides:
        skill_id = int(item["skill_id"])
        if item["action"] == "exclude":
            rows.pop(skill_id, None)
        else:
            rows[skill_id] = {
                "skill_id": skill_id,
                "taxonomy_key": str(item.get("taxonomy_key") or ""),
                "matched_level": 1,
                "source": "user_override",
                "evidence_text": item["evidence_text"],
            }
    return list(rows.values())


def confirm_baseline_skills(
    db: Client,
    user_id: str,
    baseline_version_id: int,
    overrides: list[dict[str, Any]],
) -> dict[str, Any]:
    """Publish reviewed skills and hand the score off. Returns `{next, result}`.

    `next` is the step the user goes to, decided by whether they have a direction
    yet — NOT by whether a score came back. Those two were the same question while
    a score only existed after a direction was chosen; conflating them would route
    every first-run user past the direction step.

    `result` is that step's full payload, produced by `get_result` — the same
    function the result screen reads, so there is exactly one definition of "what
    comes next". It is here because the client used to discard this response and
    immediately GET the same thing: measured on prod 2026-08-04, that was 8.4s of
    confirm followed by 8.2s of re-asking, 16.6s of dead time on one button press.
    """
    cv_repo = CVVersionsRepository(db)
    # The user's latest baseline upload IS the row being confirmed when the ids
    # agree; a second read of it by id (`find`) answered nothing this one does not.
    baseline = cv_repo.latest_baseline(user_id)
    if not baseline or int(baseline["id"]) != baseline_version_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Confirm the latest baseline CV.",
        )
    body_text = str(baseline.get("body_text") or "")

    signals = baseline.get("skills_detected") or []
    scores_repo = ScoresRepository(db)
    base_rows = scoring.build_cv_skill_rows(
        scores_repo,
        user_id,
        signals,
        cv_text=body_text,
    )
    normalized = _normalized_overrides(scores_repo, overrides)
    reviewed = _reviewed_rows(base_rows, normalized)
    # The guard exists to stop someone unticking every real skill, NOT to punish
    # a CV we failed to read. When nothing was detected in the first place,
    # "keep at least one" is unsatisfiable and the step becomes a permanent dead
    # end: an empty list, a disabled button, and no route to a score. Three
    # users are sitting in exactly that today, one of them mid-session with 75
    # saved jobs. Nothing to review is a vacuous step, so it passes.
    if not reviewed and base_rows:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Keep at least one evidence-backed skill.",
        )

    cv_repo.confirm_skills(user_id, baseline_version_id, reviewed, normalized, body_text)

    users_repo = UsersRepository(db)
    profile = users_repo.get_profile(user_id) or {}
    has_target = bool(direction.of(profile).titles)
    # The band is written BEFORE the score is asked for, because it is an input to
    # it: `total_score` is a function of the confirmed skills and the seniority
    # band alone (the chosen role family and cities move the GAP list, never the
    # number). It comes from the CV via the same reader that pre-fills the answer
    # on the direction step, so for a user who accepts what Myro read — the common
    # case — the first score is already final, not a placeholder that shifts later.
    if not has_target:
        _persist_cv_seniority(users_repo, user_id, profile, baseline)
    else:
        _refresh_replaced_cv_years_and_pile(db, users_repo, user_id, profile, baseline)

    # Handed off, not awaited. Prefer the provisional score seeded while the user
    # reviewed skills on first-run: no excludes → skip recompute when that row
    # already exists and no target existed yet; on a returning user replacing
    # their CV (`has_target` + prior `mirror_scores`), always force a fresh score
    # recompute so the old CV's score never survives confirmation (#363).
    had_excludes = any(item.get("action") == "exclude" for item in normalized)
    if had_excludes or (has_target and scores_repo.mirror_score_exists(user_id)):
        onboarding_service.enqueue_score_refresh(
            user_id, reason="skills_confirmed", force=True,
        )
    elif not scores_repo.mirror_score_exists(user_id):
        onboarding_service.enqueue_score_refresh(user_id, reason="skills_confirmed")
    elif has_target:
        onboarding_service.enqueue_score_refresh(
            user_id, reason="skills_confirmed", score_fresh=True,
        )

    # Slim Direction payload: skip `list_role_families` on this request. The
    # Direction screen loads families itself.
    #
    # The original reason — "measured multi-second on a loaded DB" — no longer
    # holds: migration 20260825100000 moved the label taxonomy to a Tier-0
    # snapshot and the RPC measures ~6ms. The slice stays because it still
    # removes a hop from the confirm response, not because the RPC is slow.
    if has_target:
        # The confirm RPC stamps skills_confirmed_at. The row in hand was read
        # before that write; without the stamp, get_result would still think
        # the skills are unconfirmed and send the user back to this step.
        confirmed = {
            **baseline,
            "skills_confirmed_at": baseline.get("skills_confirmed_at") or _now_iso(),
        }
        return {
            "next": "shortlist_processing",
            "result": onboarding_service.get_result(
                db, user_id, profile=profile, baseline=confirmed,
            ),
        }
    # The confirm RPC stamps skills_confirmed_at. The row in hand was read
    # before that write; without the stamp, get_result would send them back
    # to the skill check. No direction yet: the next step is the job door.
    confirmed = {
        **baseline,
        "skills_confirmed_at": baseline.get("skills_confirmed_at") or _now_iso(),
    }
    return {
        "next": "job_choice",
        "result": onboarding_service.get_result(
            db, user_id, profile=profile, baseline=confirmed,
        ),
    }


def _persist_cv_seniority(
    users_repo: UsersRepository,
    user_id: str,
    profile: dict[str, Any],
    baseline: dict[str, Any],
) -> None:
    """Write the band read from the CV, so the pre-target score is banded honestly.

    Only fills an EMPTY value — a user who already chose a level owns it, and this
    must never overwrite that. When the CV says nothing, nothing is written and
    scoring falls back to its entry-band default rather than a guess.
    """
    if profile.get("target_seniority"):
        return
    suggestion = seniority_from_cv(baseline)
    if not suggestion.get("value"):
        return
    from app.services import targeting_write
    targeting_write.commit(users_repo, user_id, {"target_seniority": suggestion["value"]})


def _refresh_replaced_cv_years_and_pile(
    db: Client,
    users_repo: UsersRepository,
    user_id: str,
    profile: dict[str, Any],
    baseline: dict[str, Any],
) -> None:
    """On a returning user confirming a new baseline CV, refresh CV-derived years
    (never overwriting a user's manual correction) and invalidate cached job piles."""
    from app.services import targeting_write
    from app.services.matching import pile

    if profile.get("years_experience_source") != "user":
        years = seniority_from_cv(baseline).get("years")
        if years is not None and years != profile.get("years_experience"):
            targeting_write.commit(
                users_repo,
                user_id,
                {"years_experience": years, "years_experience_source": "cv"},
            )
            profile["years_experience"] = years
            profile["years_experience_source"] = "cv"
    if hasattr(db, "table"):
        pile.invalidate(db, user_id, all_tracks=True)
