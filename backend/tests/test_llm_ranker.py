from __future__ import annotations

from datetime import date
from typing import Any

from app.services import llm_ranker


class _FakeQuery:
    def __init__(self, tape: dict[str, Any]) -> None:
        self._tape = tape

    def upsert(self, rows: list[dict[str, Any]], on_conflict: str) -> "_FakeQuery":
        self._tape["rows"] = rows
        self._tape["on_conflict"] = on_conflict
        return self

    def execute(self) -> "_FakeQuery":
        self._tape["executed"] = True
        return self


class _FakeDB:
    def __init__(self) -> None:
        self.tape: dict[str, Any] = {}

    def table(self, name: str) -> _FakeQuery:
        self.tape["table"] = name
        return _FakeQuery(self.tape)


def _eval(**over: Any) -> dict[str, Any]:
    base = {
        "overall_score": 4.2,
        "grade": "A",
        "role_fit": 4.5,
        "comp_fit": 3.8,
        "growth_fit": 4.0,
        "culture_fit": 3.9,
        "risk_score": 1.5,
        "summary": "Strong strategy fit.",
        "strengths": ["GTM depth"],
        "concerns": ["Comp unclear"],
        "recommendation": "Apply",
        "application_angle": "Lead with consulting wins.",
    }
    base.update(over)
    return base


# ── persist_matches ────────────────────────────────────────────────────────────

def test_persist_matches_upserts_on_permanent_unique_key() -> None:
    """Backlog #36 de-weekly: permanent per-(user,job) identity (migration
    20260710) — re-evaluating a job upserts in place, not a new row per week."""
    db = _FakeDB()
    written = llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-1", "overlap_score": 82.0, "matched_skills": ["Python"]}],
        evaluations={"job-1": _eval()},
    )
    assert written == 1
    assert db.tape["table"] == "user_job_matches"
    assert db.tape["on_conflict"] == "user_id,job_id"
    assert db.tape["executed"] is True


def test_persist_matches_writes_5axis_fields() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-1", "overlap_score": 82.0, "matched_skills": ["Python"]}],
        evaluations={"job-1": _eval()},
    )
    row = db.tape["rows"][0]
    assert row["grade"] == "A"
    assert row["recommendation"] == "Apply"
    assert row["overall_score"] == 4.2
    assert row["role_fit"] == 4.5
    assert row["risk_score"] == 1.5
    assert row["application_angle"] == "Lead with consulting wins."
    assert row["summary"] == "Strong strategy fit."
    # llm_explanation mirrors summary for back-compat
    assert row["llm_explanation"] == "Strong strategy fit."
    assert row["strengths"] == ["GTM depth"]
    assert row["concerns"] == ["Comp unclear"]
    assert row["eval_outcome"] == "ok"


def test_persist_matches_writes_6block_strategy() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-1", "overlap_score": 82.0, "matched_skills": ["Python"]}],
        evaluations={"job-1": _eval(
            level_strategy="at level; apply directly",
            personalization="Lead with your backend wins.",
            star_pointers=["PDWare API", "Walmart cost-saving app"],
        )},
    )
    row = db.tape["rows"][0]
    assert row["level_strategy"] == "at level; apply directly"
    assert row["personalization"] == "Lead with your backend wins."
    assert row["star_pointers"] == ["PDWare API", "Walmart cost-saving app"]


def test_persist_matches_6block_defaults_empty_star_pointers() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-1", "overlap_score": 82.0, "matched_skills": []}],
        evaluations={"job-1": _eval()},  # no 6-block keys
    )
    row = db.tape["rows"][0]
    assert row["level_strategy"] is None
    assert row["star_pointers"] == []  # never NULL — jsonb default '[]'


def test_persist_matches_unevaluated_job_gets_null_brain_fields() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-x", "overlap_score": 50.0, "matched_skills": []}],
        evaluations={},  # eval failed for this job
    )
    row = db.tape["rows"][0]
    assert row["overall_score"] is None
    assert row["grade"] is None
    assert row["recommendation"] is None
    assert row["strengths"] == []
    assert row["overlap_score"] == 50.0
    assert "eval_outcome" not in row


def test_persist_matches_ranks_evaluated_before_unevaluated() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[
            {"job_id": "low", "overlap_score": 90.0, "matched_skills": []},   # no eval
            {"job_id": "high", "overlap_score": 40.0, "matched_skills": []},  # eval'd
        ],
        evaluations={"high": _eval(overall_score=4.8)},
    )
    by_id = {r["job_id"]: r for r in db.tape["rows"]}
    assert by_id["high"]["llm_rank"] == 1
    assert by_id["low"]["llm_rank"] == 2


def test_persist_matches_dedupes_repeated_job_ids() -> None:
    db = _FakeDB()
    written = llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[
            {"job_id": "job-1", "overlap_score": 72.0, "matched_skills": ["Python"]},
            {"job_id": "job-1", "overlap_score": 88.0, "matched_skills": ["Python", "SQL"]},
            {"job_id": "job-2", "overlap_score": 61.0, "matched_skills": ["SQL"]},
        ],
        evaluations={},
    )
    assert written == 2
    by_job_id = {row["job_id"]: row for row in db.tape["rows"]}
    assert by_job_id["job-1"]["overlap_score"] == 88.0
    assert by_job_id["job-1"]["matched_skills"] == ["Python", "SQL"]


def _target_profile(**over: Any) -> dict[str, Any]:
    profile = {
        "baseline_version_id": 7,
        # A profile as the writer leaves it: the lists, and their synced copies.
        "target_role_titles": ["Product Manager"],
        "target_role_title": "Product Manager",
        "target_seniority": "senior",
        "target_locations": ["Bengaluru, India"],
        "target_location": "Bengaluru, India",
        "target_location_countries": ["India"],
        "target_location_country": "India",
    }
    profile.update(over)
    return profile


def _target_job(job_id: str, **over: Any) -> dict[str, Any]:
    job = {
        "job_id": job_id,
        "title": "Senior Product Manager",
        "overlap_score": 82.0,
        "matched_skills": ["Product Management"],
        "location": "Bengaluru, Karnataka, India",
        "location_city": "Bengaluru",
        "location_country": "India",
        "location_mode": "onsite",
    }
    job.update(over)
    return job


def test_persist_matches_marks_at_most_three_credible_jobs() -> None:
    db = _FakeDB()
    jobs = [_target_job(f"job-{index}") for index in range(4)]
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=jobs,
        evaluations={job["job_id"]: _eval() for job in jobs},
        profile=_target_profile(),
    )

    rows = db.tape["rows"]
    assert sum(row["is_recommended"] for row in rows) == 3
    assert all(row["target_context_hash"] for row in rows)
    assert all(row["baseline_version_id"] == 7 for row in rows)


def test_persist_matches_never_recommends_low_score_or_wrong_seniority() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[
            _target_job("low"),
            _target_job("junior", title="Junior Product Manager", seniority_level="entry"),
        ],
        evaluations={
            "low": _eval(overall_score=2.8, recommendation="Apply"),
            "junior": _eval(overall_score=4.7, recommendation="Apply"),
        },
        profile=_target_profile(),
    )

    by_id = {row["job_id"]: row for row in db.tape["rows"]}
    assert by_id["low"]["recommendation"] == "Skip"
    assert by_id["low"]["is_recommended"] is False
    assert by_id["junior"]["seniority_compatibility"] == "incompatible"
    assert by_id["junior"]["is_recommended"] is False


def test_persist_matches_never_recommends_location_mismatch() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[_target_job("mismatch", location="Mumbai, India", location_city="Mumbai")],
        evaluations={"mismatch": _eval(overall_score=4.7)},
        profile=_target_profile(),
    )

    row = db.tape["rows"][0]
    assert row["is_recommended"] is False


# ── parse_eval ──────────────────────────────────────────────────────────────────

def test_parse_eval_extracts_object_from_fenced_json() -> None:
    text = '```json\n{"overall_score": 4.0, "grade": "A", "recommendation": "Apply"}\n```'
    out = llm_ranker.parse_eval(text)
    assert out is not None
    assert out["overall_score"] == 4.0
    assert out["grade"] == "A"
    assert out["recommendation"] == "Apply"


def test_parse_eval_clamps_scores_to_0_5() -> None:
    out = llm_ranker.parse_eval('{"overall_score": 9.9, "role_fit": -3, "recommendation": "Apply"}')
    assert out is not None
    assert out["overall_score"] == 5.0
    assert out["role_fit"] == 0.0


def test_parse_eval_forces_skip_below_threshold() -> None:
    out = llm_ranker.parse_eval('{"overall_score": 2.1, "recommendation": "Apply"}')
    assert out is not None
    assert out["recommendation"] == "Skip"


def test_parse_eval_rejects_unknown_recommendation() -> None:
    out = llm_ranker.parse_eval('{"overall_score": 4.0, "recommendation": "Maybe"}')
    assert out is not None
    assert out["recommendation"] is None


def test_parse_eval_strips_think_block() -> None:
    text = '<think>weighing it</think>{"overall_score": 3.6, "recommendation": "Apply"}'
    out = llm_ranker.parse_eval(text)
    assert out is not None
    assert out["overall_score"] == 3.6


def test_parse_eval_extracts_archetype_and_legitimacy() -> None:
    out = llm_ranker.parse_eval(
        '{"overall_score": 4.1, "recommendation": "Apply", "archetype": "Data Scientist",'
        ' "legitimacy_tier": "high_confidence", "legitimacy_reason": "detailed stack + scope"}'
    )
    assert out is not None
    assert out["archetype"] == "Data Scientist"
    assert out["legitimacy_tier"] == "high_confidence"
    assert out["legitimacy_reason"] == "detailed stack + scope"


def test_parse_eval_drops_invalid_legitimacy_tier() -> None:
    out = llm_ranker.parse_eval('{"overall_score": 4.0, "recommendation": "Apply", "legitimacy_tier": "totally_legit"}')
    assert out is not None
    assert out["legitimacy_tier"] is None
    assert out["archetype"] is None


def test_parse_eval_returns_none_on_garbage() -> None:
    assert llm_ranker.parse_eval("no json here") is None


def test_parse_eval_extracts_6block_strategy() -> None:
    out = llm_ranker.parse_eval(
        '{"overall_score": 4.2, "recommendation": "Apply",'
        ' "level_strategy": "at level; apply directly",'
        ' "personalization": "Lead with your backend wins.",'
        ' "star_pointers": ["PDWare API", "Walmart cost-saving app", "", "  "]}'
    )
    assert out is not None
    assert out["level_strategy"] == "at level; apply directly"
    assert out["personalization"] == "Lead with your backend wins."
    assert out["star_pointers"] == ["PDWare API", "Walmart cost-saving app"]  # blanks dropped


def test_parse_eval_6block_defaults_when_absent() -> None:
    out = llm_ranker.parse_eval('{"overall_score": 4.0, "recommendation": "Apply"}')
    assert out is not None
    assert out["level_strategy"] is None
    assert out["personalization"] is None
    assert out["star_pointers"] == []


# ── per-job reveal callback (ADR-0009) ──────────────────────────────────────────

def test_evaluate_all_fires_on_progress_per_job(monkeypatch) -> None:
    import asyncio

    async def fake_eval(job, system_prompt, provider):
        from app.services.model_outcome import ModelOutcome
        return ModelOutcome.ok({"overall_score": 1.0, "summary": "ok"})

    monkeypatch.setattr(llm_ranker, "evaluate_job", fake_eval)
    monkeypatch.setattr(llm_ranker, "build_system_prompt", lambda *a, **k: "sys")

    jobs = [
        {"job_id": "a", "title": "A", "company": "X"},
        {"job_id": "b", "title": "B", "company": "Y"},
        {"job_id": "c", "title": "C", "company": "Z"},
    ]
    calls: list[tuple[int, int, str]] = []

    def cb(done: int, total: int, job: dict) -> None:
        calls.append((done, total, job["job_id"]))

    res = asyncio.run(llm_ranker.evaluate_all({}, jobs, object(), cb))

    assert len(res) == 3
    assert sorted(c[0] for c in calls) == [1, 2, 3]   # done counts 1..3
    assert {c[1] for c in calls} == {3}                # total always 3
    assert {c[2] for c in calls} == {"a", "b", "c"}    # every job reported


# ── Tier-1 triage (pool → shortlist) ──────────────────────────────────────────

class _TriageProvider:
    def __init__(self, response: str = "", fail: bool = False) -> None:
        self._response = response
        self._fail = fail
        self.calls = 0

    async def complete(self, _messages: list[dict[str, Any]], max_tokens: int = 0) -> str:
        self.calls += 1
        if self._fail:
            raise llm_ranker.LLMProviderError("providers down")
        return self._response


def _pool(n: int) -> list[dict[str, Any]]:
    return [
        {"job_id": f"j{i}", "title": f"Role {i}", "company": "Co",
         "overlap_score": 90 - i, "matched_skills": ["python"], "description": "desc"}
        for i in range(n)
    ]


def test_parse_triage_maps_indices_dedupes_and_caps() -> None:
    out = llm_ranker.parse_triage('{"shortlist": [3, 1, 3, 99, 2]}', pool_size=5, keep_n=2)
    assert out == [2, 0]


def test_parse_triage_returns_none_on_garbage() -> None:
    assert llm_ranker.parse_triage("not json", pool_size=5, keep_n=3) is None
    assert llm_ranker.parse_triage('{"nope": []}', pool_size=5, keep_n=3) is None


def test_triage_returns_pool_unchanged_when_within_keep() -> None:
    import asyncio
    prov = _TriageProvider()
    pool = _pool(3)
    out = asyncio.run(llm_ranker.triage_shortlist({"target_roles": ["PM"]}, pool, prov, keep_n=5))
    assert out == pool
    assert prov.calls == 0


def test_triage_selects_brain_ranked_shortlist() -> None:
    import asyncio
    prov = _TriageProvider('{"shortlist": [5, 2]}')
    pool = _pool(6)
    out = asyncio.run(llm_ranker.triage_shortlist({"target_roles": ["PM"]}, pool, prov, keep_n=2))
    assert [j["job_id"] for j in out] == ["j4", "j1"]
    assert prov.calls == 1


def test_triage_falls_back_to_overlap_head_on_provider_failure() -> None:
    import asyncio
    prov = _TriageProvider(fail=True)
    pool = _pool(6)
    out = asyncio.run(llm_ranker.triage_shortlist({}, pool, prov, keep_n=3))
    assert [j["job_id"] for j in out] == ["j0", "j1", "j2"]


def test_triage_falls_back_on_unparseable_shortlist() -> None:
    import asyncio
    prov = _TriageProvider("garbage no json")
    pool = _pool(6)
    out = asyncio.run(llm_ranker.triage_shortlist({}, pool, prov, keep_n=2))
    assert [j["job_id"] for j in out] == ["j0", "j1"]


def test_triage_honours_deliberate_empty_shortlist() -> None:
    # F2: a strong model returning {"shortlist": []} means "none of these fit" —
    # honour it (never-pad). Unlike unparseable output, it does NOT fall back to the
    # overlap head, so junk never propagates on an honest "no fits here".
    import asyncio
    prov = _TriageProvider('{"shortlist": []}')
    pool = _pool(6)
    out = asyncio.run(llm_ranker.triage_shortlist({}, pool, prov, keep_n=2))
    assert out == []
    assert prov.calls == 1


def test_triage_tournament_for_large_pool() -> None:
    # Pool > _TRIAGE_CHUNK is triaged as a tournament: parallel chunk calls, then a
    # final call over the merged winners. Provider picks the first two of each pool.
    import asyncio
    prov = _TriageProvider('{"shortlist": [1, 2]}')
    pool = _pool(120)  # 3 chunks of 50/50/20
    out = asyncio.run(llm_ranker.triage_shortlist({"target_roles": ["PM"]}, pool, prov, keep_n=2))
    assert [j["job_id"] for j in out] == ["j0", "j1"]  # winners of chunk 0 survive the final
    assert prov.calls == 4  # 3 chunk calls + 1 final


def test_triage_tournament_survives_a_failed_chunk() -> None:
    # A chunk whose call fails falls back to that chunk's overlap head — the
    # tournament still completes, never raises.
    import asyncio

    class _FlakyProvider:
        def __init__(self) -> None:
            self.calls = 0

        async def complete(self, _messages: list[Any], max_tokens: int = 0) -> str:
            self.calls += 1
            if self.calls == 1:
                raise llm_ranker.LLMProviderError("chunk down")
            return '{"shortlist": [1]}'

    pool = _pool(120)
    out = asyncio.run(llm_ranker.triage_shortlist({}, pool, _FlakyProvider(), keep_n=2))
    assert len(out) <= 2


def test_the_prompt_names_every_location_the_user_targets():
    """It read `target_location or target_location_country`.

    For "Mumbai, Bangalore is also fine" that rendered one city — or, when only
    the array was set and the scalar was null, fell through to the country and
    told the brain to reward "India". It then rewarded the wrong half of the
    search it had been given.
    """
    from app.services.llm_ranker import preferred_locations

    assert preferred_locations({"target_locations": ["Mumbai", "Bengaluru"]}) == "Mumbai, Bengaluru"


def test_the_prompt_names_the_places_then_the_countries_then_flexible():
    from app.services.llm_ranker import preferred_locations

    assert preferred_locations({"target_locations": ["Mumbai", "Pune"]}) == "Mumbai, Pune"
    assert preferred_locations({"target_location_countries": ["India"]}) == "India"
    assert preferred_locations({}) == "flexible"
    # The singular columns are synced copies, never read (CONTEXT → Targeting Brief).
    assert preferred_locations({"target_location": "Mumbai", "target_location_country": "India"}) == "flexible"


def test_the_prompt_does_not_repeat_a_city():
    from app.services.llm_ranker import preferred_locations

    assert preferred_locations({"target_locations": ["Mumbai", "mumbai"]}) == "Mumbai"


def test_both_ranker_prompts_carry_the_full_location_list():
    from app.services.llm_ranker import build_system_prompt, build_triage_prompt

    profile = {"target_roles": ["Consulting"], "target_locations": ["Mumbai", "Bengaluru"]}
    for prompt in (build_system_prompt(profile, "cv"), build_triage_prompt(profile, "cv")):
        assert "Mumbai, Bengaluru" in prompt


# ── which search found this ──────────────────────────────────────────────────


def test_a_match_records_the_search_that_found_it() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[
            {"job_id": "job-1", "overlap_score": 82.0, "track_id": None},
            {"job_id": "job-2", "overlap_score": 71.0, "track_id": 4},
        ],
        evaluations={},
    )
    by_id = {row["job_id"]: row for row in db.tape["rows"]}
    assert by_id["job-1"]["track_id"] is None  # track 1 = the profile
    assert by_id["job-2"]["track_id"] == 4


def test_a_single_track_users_rows_carry_null_not_a_backfilled_id() -> None:
    """The 83%. NULL is track 1, and it costs them nothing."""
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=[{"job_id": "job-1", "overlap_score": 82.0}],
        evaluations={"job-1": _eval()},
    )
    assert db.tape["rows"][0]["track_id"] is None


def test_recommended_slots_are_counted_per_search() -> None:
    """Three slots spent entirely in one track would open the other on nothing
    recommended, which reads as "Myro found me nothing here".
    """
    db = _FakeDB()
    profile = {"target_locations": ["Mumbai"], "target_roles": ["Consulting"]}
    jobs, evals = [], {}
    for n in range(8):
        jid = f"job-{n}"
        jobs.append({
            "job_id": jid,
            "overlap_score": 90.0 - n,
            "track_id": None if n < 4 else 4,
            "location_city": "Mumbai",
            "location_country": "India",
        })
        evals[jid] = _eval()

    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 5, 25),
        top_jobs=jobs,
        evaluations=evals,
        profile=profile,
    )
    rows = db.tape["rows"]
    per_track: dict[Any, int] = {}
    for row in rows:
        if row["is_recommended"]:
            per_track[row["track_id"]] = per_track.get(row["track_id"], 0) + 1
    # Each search gets its own three, not three shared across both.
    assert per_track == {None: 3, 4: 3}


def test_no_target_is_named_not_disguised_as_a_value():
    """The prompt used to say "their stated target roles" — a self-referential
    placeholder indistinguishable from a failed interpolation, handed to the model
    under "reward alignment with the candidate's target roles; penalise roles far
    outside them". 141 users were being judged against that phrase.
    """
    from app.services.llm_ranker import NO_TARGET_ROLES, build_system_prompt, build_triage_prompt

    for prompt in (
        build_triage_prompt({}, "Sales exec, 5 years"),
        build_system_prompt({}, "Sales exec, 5 years"),
    ):
        assert "their stated target roles" not in prompt
        assert NO_TARGET_ROLES in prompt
        # The marker is useless unless the prompt also says what to do with it.
        assert "do not penalise distance from a target that does not exist" in prompt


def test_a_real_target_still_reaches_the_model_verbatim():
    from app.services.llm_ranker import NO_TARGET_ROLES, build_system_prompt

    prompt = build_system_prompt({"target_roles": ["Data and Analytics", "Sales"]}, "cv")

    assert "Data and Analytics, Sales" in prompt
    assert f"target roles: {NO_TARGET_ROLES}" not in prompt


# ── pick_reason: the one line the reader reads ───────────────────────────────

def _eval_json(pick_reason: str) -> str:
    return (
        '{"overall_score": 4.2, "grade": "A", "role_fit": 4.0, "comp_fit": 4.0, '
        '"growth_fit": 4.0, "culture_fit": 4.0, "risk_score": 1.0, '
        '"summary": "The candidate has strong overlap here.", '
        f'"pick_reason": "{pick_reason}", '
        '"recommendation": "Apply"}'
    )


def test_a_reader_line_written_to_you_is_kept() -> None:
    parsed = llm_ranker.parse_eval(_eval_json("Your renewals work is most of this JD. It is in Gurugram, which you asked for."))
    assert parsed is not None
    assert parsed["pick_reason"].startswith("Your renewals work")


def test_a_line_that_talks_about_the_reader_is_dropped_not_shipped() -> None:
    parsed = llm_ranker.parse_eval(_eval_json("The candidate has strong data skills for this role."))
    assert parsed is not None
    assert parsed["pick_reason"] is None
    # the rest of the verdict survives — one bad line is not a lost evaluation
    assert parsed["overall_score"] == 4.2
    assert parsed["recommendation"] == "Apply"


def test_third_person_pronouns_are_dropped_too() -> None:
    parsed = llm_ranker.parse_eval(_eval_json("They would bring their sales experience to this team."))
    assert parsed["pick_reason"] is None


def test_machine_filler_is_dropped() -> None:
    parsed = llm_ranker.parse_eval(_eval_json("You can leverage your skills in this evolving space."))
    assert parsed["pick_reason"] is None


def test_a_missing_reader_line_is_none_not_empty_string() -> None:
    parsed = llm_ranker.parse_eval(
        '{"overall_score": 4.2, "recommendation": "Apply", "summary": "ok"}'
    )
    assert parsed["pick_reason"] is None


# ── the prompt carries the direction rule ────────────────────────────────────

def test_the_prompt_says_past_skills_do_not_set_direction() -> None:
    prompt = llm_ranker.build_system_prompt({"target_roles": ["Sales Management"]}, "CV text")
    assert "PAST SKILLS QUALIFY A CANDIDATE; THEY DO NOT SET THEIR DIRECTION" in prompt
    assert "pick_reason" in prompt
    assert 'Use "Apply" only at 4.0+' in prompt


# ── growth_fit only when a goal is actually on file ─────────────────────────

def test_no_goal_is_omitted_rather_than_scored_as_not_specified() -> None:
    """~2,000 verdicts were generated against "Career goal: not specified"."""
    prompt = llm_ranker.build_system_prompt({}, "CV text")
    assert "not specified" not in prompt
    assert "Career goal:" not in prompt
    assert "Superpower:" not in prompt
    assert "growth_fit MUST be null" in prompt
    assert '"growth_fit": null' in prompt
    assert "application_angle" in prompt
    assert "do not invent one" in prompt


def test_a_real_goal_is_what_growth_fit_is_judged_against() -> None:
    prompt = llm_ranker.build_system_prompt(
        {"known_facts": ["aspiration: lead a platform team"]},
        "CV text",
    )
    assert "Career goal: lead a platform team" in prompt
    assert "Judge growth_fit against the career goal above (lead a platform team)." in prompt
    assert '"growth_fit": float' in prompt


def test_the_stored_goal_and_strength_no_longer_reach_the_judge() -> None:
    """Nothing has written these columns since they left the Pre-flight Order."""
    profile = {"career_goal": "lead a platform team", "superpower": "debugging production"}
    prompt = llm_ranker.build_system_prompt(profile, "CV text")

    assert llm_ranker.career_goal_of(profile) is None
    assert "lead a platform team" not in prompt
    assert "debugging production" not in prompt
    assert "growth_fit MUST be null" in prompt


def test_a_growth_score_against_no_goal_is_dropped() -> None:
    parsed = {"growth_fit": 4.2, "overall_score": 4.0}
    assert llm_ranker.gate_growth_fit({}, parsed)["growth_fit"] is None
    kept = {"growth_fit": 4.2}
    profile = {"known_facts": ["aspiration: lead a team"]}
    assert llm_ranker.gate_growth_fit(profile, kept)["growth_fit"] == 4.2


def test_prompt_version_names_the_reflection_rule() -> None:
    assert llm_ranker.PROMPT_VERSION == "v5-jd-reflection"


def test_the_job_message_carries_the_reflection_as_facts() -> None:
    text = llm_ranker.build_job_context({
        "title": "Manager",
        "description": "Deals analytics.",
        "overlap_score": 12,
        "jd_reflection": "Motions this person's own lines prove:\n- reports — Built dashboards",
    })
    assert "Motions this person's own lines prove" in text
    assert "Built dashboards" in text
    prompt = llm_ranker.build_system_prompt({}, "CV")
    assert "An unproven motion is not, by itself, a reason to Skip." in prompt


# ── Deal-Breaker: numbered won't-take lines, a pay floor, a pay band ───────────

_BREAKER_PROFILE: dict[str, Any] = {
    "target_roles": ["Sales"],
    "deal_breakers": [
        "Avoids early-stage start-ups",
        "less than 30 lakhs",
        "Avoids roles focused on financial accounting",
    ],
}


def test_the_prompt_numbers_wont_take_lines_and_states_the_floor_apart() -> None:
    prompt = llm_ranker.build_system_prompt(_BREAKER_PROFILE, "CV")
    assert (
        "- Won't take: 1) Avoids early-stage start-ups; "
        "2) Avoids roles focused on financial accounting"
    ) in prompt
    assert "- Pay floor: ₹30 LPA" in prompt
    # Pay is not a won't-take line, so it cannot be answered as a break.
    assert "3) less than 30 lakhs" not in prompt
    assert "Pay never makes a posting Skip." in prompt


def test_no_lines_reads_as_none_stated_and_no_floor_line() -> None:
    prompt = llm_ranker.build_system_prompt({"target_roles": ["Sales"]}, "CV")
    assert "- Won't take: none stated" in prompt
    assert "- Pay floor:" not in prompt


def test_parse_reads_the_pay_band_ordered_and_the_break_numbers() -> None:
    parsed = llm_ranker.parse_eval(
        '{"overall_score": 4.1, "recommendation": "Apply", '
        '"ctc_lpa": [48, 36], "ctc_basis": "estimated", "breaks": [2, "1", true, 1.5]}'
    )
    assert parsed is not None
    assert (parsed["ctc_low_lpa"], parsed["ctc_high_lpa"]) == (36.0, 48.0)
    assert parsed["ctc_basis"] == "estimated"
    # Only whole numbers are line numbers.
    assert parsed["breaks"] == [2]


def test_a_single_number_is_not_a_band() -> None:
    parsed = llm_ranker.parse_eval('{"overall_score": 4.1, "ctc_lpa": 40, "ctc_basis": "stated"}')
    assert parsed is not None
    assert parsed["ctc_low_lpa"] is None and parsed["ctc_high_lpa"] is None
    assert parsed["ctc_basis"] is None


def test_a_broken_line_is_a_skip_whatever_the_model_said() -> None:
    parsed = llm_ranker.parse_eval('{"overall_score": 4.4, "recommendation": "Apply", "breaks": [1]}')
    assert parsed is not None
    llm_ranker.gate_verdict(_BREAKER_PROFILE, parsed)
    assert parsed["recommendation"] == "Skip"
    assert parsed["breaks"] == ["Avoids early-stage start-ups"]


def test_a_break_number_with_no_line_behind_it_changes_nothing() -> None:
    parsed = llm_ranker.parse_eval('{"overall_score": 4.4, "recommendation": "Apply", "breaks": [9]}')
    assert parsed is not None
    llm_ranker.gate_verdict(_BREAKER_PROFILE, parsed)
    assert parsed["recommendation"] == "Apply"
    assert parsed["breaks"] == []


def test_persist_writes_the_pay_band_and_the_broken_lines() -> None:
    db = _FakeDB()
    llm_ranker.persist_matches(
        db=db,  # type: ignore[arg-type]
        user_id="user-1",
        batch_week=date(2026, 9, 28),
        top_jobs=[{"job_id": "job-1", "overlap_score": 60.0}],
        evaluations={"job-1": _eval(
            ctc_low_lpa=36.0, ctc_high_lpa=48.0, ctc_basis="estimated", breaks=[],
        )},
    )
    row = db.tape["rows"][0]
    assert (row["ctc_low_lpa"], row["ctc_high_lpa"], row["ctc_basis"]) == (36.0, 48.0, "estimated")
    assert row["breaks"] == []


# ── Title-only judging (#74, 2026-12-11) ─────────────────────────────────────

def test_a_job_with_only_a_title_is_judged_on_the_title() -> None:
    """The scraper's placeholder is not a description. The judge is told the
    company wrote none and not to mark the fit down for it."""
    stub = "No JD provided on the company page. Matching and skill extraction are limited for this listing."
    text = llm_ranker.build_job_context({"title": "Relationship Manager", "description": stub})
    assert llm_ranker.TITLE_ONLY_JD in text
    assert stub not in text
    assert "Do not lower any score" in text


def test_a_job_with_a_description_is_judged_on_it() -> None:
    description = "Own the branch book. " * 40
    text = llm_ranker.build_job_context({"title": "Relationship Manager", "description": description})
    assert llm_ranker.TITLE_ONLY_JD not in text
    assert description.strip()[:200] in text


def test_the_title_only_rule_is_the_paste_rule() -> None:
    """One rule for what counts as a description, on every surface."""
    from app.services.listing_description import MIN_LISTING_JD_CHARS

    from app.services.listing_description import has_description

    assert has_description("x" * MIN_LISTING_JD_CHARS)
    assert not has_description("x" * (MIN_LISTING_JD_CHARS - 1))
    assert not has_description(None)


def test_title_only_judging_leaves_the_system_prompt_alone() -> None:
    """Every stored verdict on a job with text stays current: the system prompt
    (and so `PROMPT_VERSION` and the eval key) does not move."""
    assert "only the title" not in llm_ranker.build_system_prompt({}, "CV")
