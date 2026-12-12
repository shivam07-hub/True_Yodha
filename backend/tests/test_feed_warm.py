"""The "best jobs" rule — services/matching/feed_warm.py.

Guards the feed shortlist warmer: it brain-ranks the fit-top candidates that
aren't cached yet in ONE batched pass, persists each with is_recommended=False
(so a warmed feed pick never floods the dashboard top-3), skips already-cached
candidates (idempotent / cost-free re-warm), respects the shortlist cap, and
fails soft to 0 when the brain returns nothing.
"""
from __future__ import annotations

import asyncio
from typing import Any

import pytest

from app.services import llm_ranker, presence
from app.services.matching import feed_warm, published_list
from app.services.onboarding_service import eval_context_key


@pytest.fixture(autouse=True)
def _u1_is_on_myro(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests are about the drain's mechanics, so the person is here. Pausing
    when they leave is `test_presence_drain.py`'s."""
    monkeypatch.setattr(presence.settings, "redis_url", "")
    presence._LOCAL.clear()
    presence.mark("u1")

# The key the code derives for _FakeRepo's profile (baseline 7, no memory — the
# fake has no `_db`, so the Targeting Brief carries no facts).
_CTX = eval_context_key({"baseline_version_id": 7})


class _FakeRepo:
    def __init__(self, *, cached: set[str] | None = None, cached_ctx: str | None = _CTX) -> None:
        self._cached = cached or set()
        self._cached_ctx = cached_ctx
        self.persisted: list[dict[str, Any]] = []

    def get_cached_match_evals(self, _uid: str, job_ids: list[str], *, full: bool = False) -> dict[str, Any]:
        # A cached row records WHICH targeting context produced it; without that the
        # skip gate cannot tell a live verdict from a superseded one.
        return {
            j: {"overall_score": 4.0, "eval_context_hash": self._cached_ctx}
            for j in job_ids if j in self._cached
        }

    def get_jobs_by_ids(self, job_ids: list[str]) -> list[dict[str, Any]]:
        return [
            {"job_id": j, "job_title": f"Role {j}", "company_name": "Acme",
             "industry": "AI", "location": "Remote", "job_description": "Build."}
            for j in job_ids
        ]

    def get_all_job_skill_rows(self, *, job_ids: list[str] | None = None) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for j in job_ids or []:
            rows.append({"job_id": j, "is_primary": True, "skills": {"taxonomy_key": "Python"}})
            rows.append({"job_id": j, "is_primary": False, "skills": {"taxonomy_key": "Rust"}})
        return rows

    def get_user_skill_rows(self, _uid: str) -> list[dict[str, Any]]:
        return [{"matched_level": 3, "skills": {"taxonomy_key": "Python"}}]

    def get_user_profile_targeting(self, _uid: str) -> dict[str, Any]:
        return {"target_roles": ["MLE"], "cv_markdown": "CV"}

    def get_latest_baseline_id(self, _uid: str) -> int | None:
        return 7

    def upsert_single_match_eval(self, _uid: str, row: dict[str, Any]) -> None:
        self.persisted.append(row)


def _fake_evaluate_all(monkeypatch: Any, scores: dict[str, float] | None = None) -> None:
    async def _eval_all(_profile: dict[str, Any], jobs: list[dict[str, Any]], _prov: Any, _cb: Any = None, **_kw: Any) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for job in jobs:
            jid = job["job_id"]
            out[jid] = {"overall_score": (scores or {}).get(jid, 4.0), "grade": "A",
                        "recommendation": "Apply", "summary": "solid", "strengths": [], "concerns": []}
        return out

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _eval_all)


def test_warms_uncached_candidates_and_persists_unrecommended(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached=set())
    _fake_evaluate_all(monkeypatch)

    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b", "c"]))  # type: ignore[arg-type]
    assert warmed == 3
    assert len(repo.persisted) == 3
    assert all(row["is_recommended"] is False for row in repo.persisted)
    assert {row["job_id"] for row in repo.persisted} == {"a", "b", "c"}
    assert all(row["baseline_version_id"] == 7 for row in repo.persisted)


def test_already_cached_candidates_are_skipped(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached={"a", "b"})

    async def _boom(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("fully-cached shortlist must not call the brain")

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _boom)

    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b"]))  # type: ignore[arg-type]
    assert warmed == 0
    assert repo.persisted == []


def test_only_uncached_reach_the_brain(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached={"a"})
    seen: list[str] = []

    async def _eval_all(_p: dict[str, Any], jobs: list[dict[str, Any]], _prov: Any, _cb: Any = None, **_kw: Any) -> dict[str, Any]:
        seen.extend(j["job_id"] for j in jobs)
        return {j["job_id"]: {"overall_score": 4.0, "recommendation": "Apply"} for j in jobs}

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _eval_all)

    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b", "c"]))  # type: ignore[arg-type]
    assert warmed == 2
    assert set(seen) == {"b", "c"}  # 'a' was cached — never re-evaluated


def test_empty_brain_result_persists_nothing(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached=set())

    async def _eval_all(*_a: Any, **_k: Any) -> dict[str, Any]:
        return {}

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _eval_all)

    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b"]))  # type: ignore[arg-type]
    assert warmed == 0
    assert repo.persisted == []


def test_a_live_match_run_does_not_take_the_brain(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached=set())
    monkeypatch.setattr(
        "app.services.job_refresh._dispatch.user_has_live_refresh",
        lambda _uid: True,
    )

    async def _boom(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("ranking owns the lane — warm must not call the brain")

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _boom)
    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b"]))  # type: ignore[arg-type]
    assert warmed == 0
    assert repo.persisted == []


def test_no_candidates_is_a_noop() -> None:
    repo = _FakeRepo()
    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", []))  # type: ignore[arg-type]
    assert warmed == 0


# ── the Targeting Brief reaches the warmer ───────────────────────────────────
#
# Same contract as on_demand: these evals persist permanently per (user, job),
# so a memory-blind one here is a memory-blind verdict forever.

def test_warm_sees_memory_facts_via_targeting_brief(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached=set())
    monkeypatch.setattr(
        feed_warm.targeting,
        "_facts",
        lambda _db, _uid: [feed_warm.targeting.MemoryFact(kind="aspiration", text="move into platform work")],
    )
    seen: dict[str, Any] = {}

    async def _capture(profile: dict[str, Any], jobs: list[dict[str, Any]], _prov: Any, _cb: Any = None, **_kw: Any) -> dict[str, Any]:
        seen.update(profile)
        return {j["job_id"]: {"overall_score": 4.0, "grade": "A", "recommendation": "Apply",
                             "summary": "s", "strengths": [], "concerns": []} for j in jobs}

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _capture)
    asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a"]))  # type: ignore[arg-type]

    assert seen["known_facts"] == ["aspiration: move into platform work"]
    assert seen["cv_markdown"] == "CV"  # _eval_profile still resolves the CV


# ── the warm re-rates across a context change, and stays free within one ────────

def test_a_shortlist_cached_under_a_superseded_context_is_re_warmed(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached={"a", "b", "c"}, cached_ctx="a-context-we-have-moved-past")
    _fake_evaluate_all(monkeypatch)
    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b", "c"]))  # type: ignore[arg-type]
    assert warmed == 3
    assert all(row["eval_context_hash"] == _CTX for row in repo.persisted)


def test_a_shortlist_cached_under_the_current_context_still_costs_nothing(monkeypatch: Any) -> None:
    repo = _FakeRepo(cached={"a", "b", "c"})

    async def _boom(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("a current-context shortlist must not call the brain")

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _boom)
    warmed = asyncio.run(feed_warm.warm_feed_shortlist(repo, object(), "u1", ["a", "b", "c"]))  # type: ignore[arg-type]
    assert warmed == 0
    assert repo.persisted == []


def test_one_batch_is_smaller_than_one_full_list() -> None:
    assert feed_warm.DRAIN_BATCH < published_list.LIST_FULL


def test_enqueue_feed_warm_queues_the_job_and_does_not_rank(monkeypatch: Any) -> None:
    """The request's only job. Awaiting `warm_feed_shortlist` here is the ~100s
    call the client used to abandon at 7s."""
    enqueued: list[tuple[Any, ...]] = []

    monkeypatch.setattr(feed_warm.background, "claim", lambda _key, _ttl: True)
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda lane, job_type, **kwargs: enqueued.append((lane, job_type, kwargs)),
    )
    monkeypatch.setattr(
        "app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: False,
    )

    async def _boom(*_args: Any, **_kwargs: Any) -> int:
        raise AssertionError("enqueue ranked inside the caller")

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _boom)
    assert feed_warm.enqueue_feed_warm("u1") is True
    assert enqueued == [(
        "fast",
        "feed_warm",
        {"payload": {"user_id": "u1", "announce": False}},
    )]


def test_enqueue_feed_warm_yields_to_a_live_match_run(monkeypatch: Any) -> None:
    monkeypatch.setattr(
        "app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: True,
    )
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("yielded into a queue")),
    )
    assert feed_warm.enqueue_feed_warm("u1") is False


def test_the_drain_finishes_on_the_cv_it_started_with(monkeypatch: Any) -> None:
    """A save during the run does not mix the new CV into this ranking."""
    seen: dict[str, Any] = {}
    enqueued: list[dict[str, Any]] = []

    class _Repo:
        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return {
                "target_roles": ["Data Engineer"],
                "cv_markdown": "the cv they just saved",
            }

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 2

        def get_baseline_cv_markdown(self, _user_id: str, baseline_id: int) -> str:
            assert baseline_id == 1
            return "the cv this read started with"

        def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
            return {
                "pile_id": "pid-cv",
                "followed_ids": [],
                "rest_ids": [f"j{i}" for i in range(20)],
                "followed_companies": [],
            }

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            return []

        def get_cached_match_evals(self, _user_id: str, _ids: list[str]) -> dict[str, Any]:
            return {}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            return []  # nothing judged yet: the list is short of full

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **kw: Any) -> int:
        seen["ids"] = ids
        seen["profile"] = kw["profile"]
        return len(ids)

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda _lane, _job, **kwargs: enqueued.append(kwargs["payload"]),
    )

    written = asyncio.run(feed_warm.run_feed_warm(
        _Repo(), object(), "u1", baseline_version_id=1,  # type: ignore[arg-type]
    ))

    # Nothing judged yet, so this is the first screen's round.
    assert written == feed_warm.FIRST_SCREEN_BATCH
    assert seen["profile"]["baseline_version_id"] == 1
    assert seen["profile"]["cv_markdown"] == "the cv this read started with"
    assert enqueued == [{"user_id": "u1", "baseline_version_id": 1, "announce": False}]


def test_an_unwatched_drain_tells_the_bell_only_what_the_list_will_show(monkeypatch: Any) -> None:
    """Saved a direction and left: each round announces the rows it cleared
    that Admission lets through — not the Skips, not a city they never named."""
    announced: list[list[str]] = []
    enqueued: list[dict[str, Any]] = []

    class _Repo:
        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return {
                "target_roles": ["Sales"],
                "target_locations": ["Bengaluru"],
                "target_location_countries": ["India"],
                "cv_markdown": "cv",
            }

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 1

        def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
            return {
                "pile_id": "pid-bell",
                "followed_ids": [],
                "rest_ids": ["keep", "skip", "chennai"],
                "followed_companies": [],
            }

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            return []

        def get_cached_match_evals(self, _user_id: str, _ids: list[str]) -> dict[str, Any]:
            return {}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            if "profile" not in seen:
                return []  # the stop rule reads the list before the round: nothing judged yet
            ctx = feed_warm.onboarding_service.eval_context_key(seen["profile"])
            here = {"is_active": True, "location_city": "Bengaluru", "location_country": "India"}
            return [
                {"job_id": "keep", "eval_context_hash": ctx, "overall_score": 4.1,
                 "recommendation": "Apply", "jobs": here},
                {"job_id": "skip", "eval_context_hash": ctx, "overall_score": 4.4,
                 "recommendation": "Skip", "jobs": here},
                {"job_id": "chennai", "eval_context_hash": ctx, "overall_score": 4.0,
                 "recommendation": "Apply",
                 "jobs": {**here, "location_city": "Chennai"}},
                {"job_id": "older", "eval_context_hash": ctx, "overall_score": 4.9,
                 "recommendation": "Apply", "jobs": here},
            ]

    seen: dict[str, Any] = {}

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **kw: Any) -> int:
        seen["profile"] = kw["profile"]
        return len(ids)

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda _lane, _job, **kwargs: enqueued.append(kwargs["payload"]),
    )
    from app.services.matching import match_run

    monkeypatch.setattr(
        match_run, "announce_fresh",
        lambda _repo, _uid, rows: announced.append([r["job_id"] for r in rows]),
    )

    asyncio.run(feed_warm.run_feed_warm(
        _Repo(), object(), "u1", announce=True,  # type: ignore[arg-type]
    ))

    assert announced == [["keep"]]
    assert enqueued == []  # three jobs fit in one round


def test_a_drain_someone_is_watching_does_not_ring_the_bell(monkeypatch: Any) -> None:
    class _Repo:
        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return {"target_roles": ["Sales"], "cv_markdown": "cv"}

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 1

        def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
            return {
                "pile_id": "pid-watched",
                "followed_ids": [],
                "rest_ids": ["a"],
                "followed_companies": [],
            }

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            return []

        def get_cached_match_evals(self, _user_id: str, _ids: list[str]) -> dict[str, Any]:
            return {}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            return []  # read by the stop rule (List Reading), not to announce

    async def _warm(*_args: Any, **_kw: Any) -> int:
        return 1

    from app.services.matching import match_run

    def _no_bell(*_args: Any, **_kw: Any) -> None:
        raise AssertionError("a watched drain rang the bell")

    monkeypatch.setattr(match_run, "announce_fresh", _no_bell)
    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    assert asyncio.run(feed_warm.run_feed_warm(_Repo(), object(), "u1")) == 1  # type: ignore[arg-type]


def test_a_warm_already_in_flight_is_pending_and_not_queued_again(monkeypatch: Any) -> None:
    monkeypatch.setattr(
        "app.services.job_refresh._dispatch.user_has_live_refresh", lambda _uid: False,
    )
    monkeypatch.setattr(feed_warm.background, "claim", lambda _key, _ttl: False)
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("double enqueue")),
    )
    assert feed_warm.enqueue_feed_warm("u1") is True


# Three AbandonedJobErrors, 09:42–10:08 UTC on 2026-10-06, while Develop was
# pushed seven times. A tick of 8 jobs outlived the 60s deploy drain.
NOTICE_CAUSE_KEY = "work_lane:feed_warm:AbandonedJobError"


def test_one_tick_is_one_judgment_wave() -> None:
    assert feed_warm.DRAIN_BATCH <= llm_ranker._CONCURRENCY


def test_an_abandoned_tick_reenqueues_the_drain(monkeypatch: Any) -> None:
    enqueued: list[dict[str, Any]] = []
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda _lane, _job, **kwargs: enqueued.append(kwargs["payload"]),
    )

    asyncio.run(feed_warm._feed_warm_failed({
        "user_id": "u1",
        "baseline_version_id": 4,
        "announce": True,
        "_abandoned": True,
    }))
    asyncio.run(feed_warm._feed_warm_failed({"user_id": "u1", "_abandoned": False}))

    assert enqueued == [{
        "user_id": "u1",
        "baseline_version_id": 4,
        "announce": True,
    }]


def test_a_returning_drain_rereads_the_cards_on_the_list_first(monkeypatch: Any) -> None:
    """#55 S3, decision 3: the stale cards a person can already see are read
    before the unread pile — including one the pool window no longer holds — and
    re-reading a card already on the list is not news for the bell."""
    rated: list[list[str]] = []
    announced: list[list[str]] = []
    enqueued: list[dict[str, Any]] = []
    profile = {
        "target_role_title": "Account Executive",
        "target_roles": ["Sales"],
        "target_location_countries": ["India"],
        "cv_markdown": "cv",
    }
    keyed = {**profile, "baseline_version_id": 1}
    direction_key = feed_warm.onboarding_service.context_key(keyed)

    def stale(job_id: str, score: float) -> dict[str, Any]:
        return {"job_id": job_id, "overall_score": score, "recommendation": "Apply",
                "eval_context_hash": "an-older-prompt", "target_context_hash": direction_key}

    class _Repo:
        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return dict(profile)

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 1

        def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
            return {
                "pile_id": "pid-stale",
                "followed_ids": [],
                "rest_ids": ["pool-a", "pool-b", "on-list-low"],
                "followed_companies": [],
            }

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            # "outside-pool" is on their list and no longer in the pool window.
            return [stale("on-list-low", 3.7), stale("outside-pool", 4.6)]

        def get_cached_match_evals(self, _user_id: str, ids: list[str]) -> dict[str, Any]:
            return {"on-list-low": stale("on-list-low", 3.7)} if "on-list-low" in ids else {}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            ctx = feed_warm.onboarding_service.eval_context_key(keyed)
            here = {"is_active": True}
            # A returning person: their first screen is already on the list
            # (the two `held-` rows), so this round is the narrow one.
            return [{"job_id": j, "eval_context_hash": ctx, "overall_score": 4.2,
                     "recommendation": "Apply", "jobs": here}
                    for j in ("outside-pool", "on-list-low", "pool-a", "held-1", "held-2")]

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **_kw: Any) -> int:
        rated.append(list(ids))
        return len(ids)

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(
        feed_warm.background, "enqueue",
        lambda _lane, _job, **kwargs: enqueued.append(kwargs["payload"]),
    )
    from app.services.matching import match_run

    monkeypatch.setattr(
        match_run, "announce_fresh",
        lambda _repo, _uid, rows: announced.append([r["job_id"] for r in rows]),
    )

    asyncio.run(feed_warm.run_feed_warm(_Repo(), object(), "u1", announce=True))  # type: ignore[arg-type]

    assert rated == [["outside-pool", "on-list-low", "pool-a"]]
    assert announced == [["pool-a"]]
    assert len(enqueued) == 1  # pool-b is next round


# ── List Reading (ADR-0027): the drain stops when the list is full ──────────

def _list_reading_repo(cleared: int, pile: list[str], stale: list[str] | None = None) -> Any:
    profile = {"target_roles": ["Sales"], "cv_markdown": "cv"}
    keyed = {**profile, "baseline_version_id": 1}
    ctx = feed_warm.onboarding_service.eval_context_key(keyed)
    direction = feed_warm.onboarding_service.context_key(keyed)
    here = {"is_active": True}

    class _Repo:
        rated: list[list[str]] = []

        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return dict(profile)

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 1

        def get_cached_pile(self, _user_id: str, **_kw: Any) -> dict[str, Any]:
            return {
                "pile_id": "pid-lr",
                "followed_ids": [],
                "rest_ids": [f"good-{i}" for i in range(cleared)] + list(pile),
                "followed_companies": [],
            }

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            return [{"job_id": j, "overall_score": 4.0, "recommendation": "Apply",
                     "eval_context_hash": "an-older-prompt", "target_context_hash": direction}
                    for j in (stale or [])]

        def get_cached_match_evals(self, _user_id: str, ids: list[str]) -> dict[str, Any]:
            return {j: {"overall_score": 4.2, "eval_context_hash": ctx} for j in ids if j.startswith("good-")}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            return [{"job_id": f"good-{i}", "eval_context_hash": ctx, "target_context_hash": direction,
                     "baseline_version_id": 1, "overall_score": 4.2, "recommendation": "Apply", "jobs": here}
                    for i in range(cleared)]

    return _Repo(), ctx


def _drain(monkeypatch: Any, repo: Any) -> tuple[list[list[str]], list[dict[str, Any]]]:
    rated: list[list[str]] = []
    enqueued: list[dict[str, Any]] = []

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **_kw: Any) -> int:
        rated.append(list(ids))
        return len(ids)

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(feed_warm.background, "enqueue", lambda _l, _j, **kw: enqueued.append(kw["payload"]))
    asyncio.run(feed_warm.run_feed_warm(repo, object(), "u1"))  # type: ignore[arg-type]
    return rated, enqueued


@pytest.fixture
def _local_target(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.services.matching import list_reading

    monkeypatch.setattr(list_reading.settings, "redis_url", "")
    list_reading._LOCAL.clear()


def test_a_full_list_does_not_read_the_pile(monkeypatch: Any, _local_target: None) -> None:
    repo, _ = _list_reading_repo(cleared=40, pile=["p1", "p2", "p3", "p4"])
    rated, enqueued = _drain(monkeypatch, repo)
    assert rated == [] and enqueued == []


def test_a_list_short_of_full_reads_the_pile(monkeypatch: Any, _local_target: None) -> None:
    repo, _ = _list_reading_repo(cleared=published_list.LIST_FULL - 1, pile=["p1", "p2", "p3", "p4"])
    rated, enqueued = _drain(monkeypatch, repo)
    assert rated == [["p1", "p2", "p3"]] and len(enqueued) == 1


# ── The first screen: a person on an empty list ─────────────────────────────
# Measured 2026-11-27, real people who saved a direction in the last 30 days:
# the first job worth showing landed at a median 74 s, the fifth at 8.6 min, and
# 12 of 36 ever saw five. 11% of judged jobs clear 3.5, and a round read 3, so
# the wait was the number of rounds. While the list is short of a first screen,
# a round reads FIRST_SCREEN_BATCH, judged as one wave.

def test_an_empty_list_reads_a_wider_first_round(monkeypatch: Any, _local_target: None) -> None:
    pile = [f"p{i}" for i in range(10)]
    repo, _ = _list_reading_repo(cleared=0, pile=pile)
    rated, enqueued = _drain(monkeypatch, repo)
    assert feed_warm.FIRST_SCREEN_BATCH > feed_warm.DRAIN_BATCH
    assert rated == [pile[: feed_warm.FIRST_SCREEN_BATCH]] and len(enqueued) == 1


def test_a_list_one_short_of_the_first_screen_still_reads_wide(monkeypatch: Any, _local_target: None) -> None:
    pile = [f"p{i}" for i in range(10)]
    repo, _ = _list_reading_repo(cleared=feed_warm.FIRST_SCREEN - 1, pile=pile)
    rated, _ = _drain(monkeypatch, repo)
    assert rated == [pile[: feed_warm.FIRST_SCREEN_BATCH]]


def test_the_round_narrows_once_the_first_screen_is_on_the_list(monkeypatch: Any, _local_target: None) -> None:
    pile = [f"p{i}" for i in range(10)]
    repo, _ = _list_reading_repo(cleared=feed_warm.FIRST_SCREEN, pile=pile)
    rated, _ = _drain(monkeypatch, repo)
    assert rated == [pile[: feed_warm.DRAIN_BATCH]]


def test_a_round_is_judged_as_one_wave(monkeypatch: Any, _local_target: None) -> None:
    """The wide round only shortens the wait if its jobs are judged at once."""
    asked: list[tuple[int, int | None]] = []

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **kw: Any) -> int:
        asked.append((len(ids), kw.get("concurrency")))
        return len(ids)

    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(feed_warm.background, "enqueue", lambda *_a, **_kw: None)
    for cleared in (0, feed_warm.FIRST_SCREEN):
        repo, _ = _list_reading_repo(cleared=cleared, pile=[f"p{i}" for i in range(10)])
        asyncio.run(feed_warm.run_feed_warm(repo, object(), "u1"))  # type: ignore[arg-type]
    assert asked == [
        (feed_warm.FIRST_SCREEN_BATCH, feed_warm.FIRST_SCREEN_BATCH),
        (feed_warm.DRAIN_BATCH, feed_warm.DRAIN_BATCH),
    ]


def test_the_shortlist_hands_its_concurrency_to_the_judge(monkeypatch: Any) -> None:
    seen: list[int | None] = []

    async def _eval_all(_p: dict[str, Any], jobs: list[dict[str, Any]], _prov: Any, _cb: Any = None, **kw: Any) -> dict[str, Any]:
        seen.append(kw.get("concurrency"))
        return {j["job_id"]: {"overall_score": 4.0, "recommendation": "Apply"} for j in jobs}

    monkeypatch.setattr(feed_warm.llm_ranker, "evaluate_all", _eval_all)
    ids = [str(i) for i in range(6)]
    asyncio.run(feed_warm.warm_feed_shortlist(_FakeRepo(), object(), "u1", ids, concurrency=6))  # type: ignore[arg-type]
    assert seen == [6]


def test_the_judge_runs_a_wide_round_at_once(monkeypatch: Any) -> None:
    """Six evaluations in flight together: with the old cap of three, the
    barrier below never opens and the wave times out."""
    from app.services.model_outcome import ModelOutcome

    width = feed_warm.FIRST_SCREEN_BATCH
    in_flight = 0
    opened = asyncio.Event()

    async def _one(_job: Any, _system: str, _provider: Any) -> ModelOutcome:
        nonlocal in_flight
        in_flight += 1
        if in_flight == width:
            opened.set()
        await asyncio.wait_for(opened.wait(), timeout=2)
        return ModelOutcome.ok({"overall_score": 4.0, "summary": "ok"})

    monkeypatch.setattr(llm_ranker, "evaluate_job", _one)
    monkeypatch.setattr(llm_ranker, "build_system_prompt", lambda *_a, **_k: "sys")
    monkeypatch.setattr(llm_ranker, "gate_verdict", lambda *_a, **_k: None)
    jobs = [{"job_id": str(i)} for i in range(width)]
    found = asyncio.run(llm_ranker.evaluate_all({}, jobs, object(), concurrency=width))  # type: ignore[arg-type]
    assert len(found) == width


def test_a_full_list_still_rereads_its_own_stale_cards(monkeypatch: Any, _local_target: None) -> None:
    repo, _ = _list_reading_repo(cleared=40, pile=["p1", "p2"], stale=["s1"])
    rated, enqueued = _drain(monkeypatch, repo)
    assert rated == [["s1"]] and enqueued == []


def test_read_more_lets_a_full_list_read_on(monkeypatch: Any, _local_target: None) -> None:
    from app.services.matching import list_reading

    repo, ctx = _list_reading_repo(cleared=40, pile=["p1", "p2", "p3", "p4"])
    list_reading.ask_for_more("u1", ctx, cleared=40)
    rated, enqueued = _drain(monkeypatch, repo)
    assert rated == [["p1", "p2", "p3"]] and len(enqueued) == 1


def test_read_more_raises_the_target_and_starts_a_drain(monkeypatch: Any, _local_target: None) -> None:
    from app.services.matching import list_reading

    repo, ctx = _list_reading_repo(cleared=40, pile=["p1"])
    enqueued: list[dict[str, Any]] = []
    monkeypatch.setattr(feed_warm.background, "claim", lambda _key, _seconds: True)
    monkeypatch.setattr(feed_warm.background, "enqueue", lambda _l, job, **kw: enqueued.append({"job": job, **kw["payload"]}))
    assert feed_warm.read_more(repo, "u1") is True
    assert list_reading.read_target("u1", ctx) == 40 + published_list.LIST_FULL
    assert enqueued == [{"job": "feed_warm", "user_id": "u1", "announce": False}]


def test_a_second_click_inside_the_window_does_not_start_a_second_drain(monkeypatch: Any, _local_target: None) -> None:
    repo, _ = _list_reading_repo(cleared=40, pile=["p1"])
    enqueued: list[Any] = []
    monkeypatch.setattr(feed_warm.background, "claim", lambda _key, _seconds: False)
    monkeypatch.setattr(feed_warm.background, "enqueue", lambda *a, **kw: enqueued.append(kw))
    assert feed_warm.read_more(repo, "u1") is True
    assert enqueued == []


def test_the_read_more_route_starts_the_drain_and_does_not_rank(monkeypatch: Any) -> None:
    from fastapi.testclient import TestClient

    from app.deps import Principal, get_principal
    from app.main import app
    from app.repositories.jobs import get_token_jobs_repository
    from app.routers.jobs import list as list_router

    asked: list[str] = []
    monkeypatch.setattr(list_router.feed_warm, "read_more", lambda _repo, uid: asked.append(uid) or True)
    app.dependency_overrides[get_principal] = lambda: Principal(id="u1")
    app.dependency_overrides[get_token_jobs_repository] = lambda: object()
    try:
        with TestClient(app) as client:
            r = client.post("/jobs/feed/read-more")
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 200
    assert r.json()["pending"] is True and r.json()["warmed"] == 0
    assert asked == ["u1"]


def test_the_drain_asks_for_a_pile_within_the_persons_reach(monkeypatch: Any) -> None:
    """The judge reads only roles the list could show: `ensure_for_worker`
    receives the full profile so `title_scan` admits by the person's year span."""
    asked: dict[str, Any] = {}

    class _Repo:
        def get_user_profile_targeting(self, _user_id: str) -> dict[str, Any]:
            return {"target_roles": ["Banking Services"], "target_seniority": "intern", "years_experience": 0}

        def get_latest_baseline_id(self, _user_id: str) -> int:
            return 1

        def get_shown_verdict_keys(self, _user_id: str, *, floor: float) -> list[dict[str, Any]]:
            return []

        def get_cached_match_evals(self, _user_id: str, _ids: list[str]) -> dict[str, Any]:
            return {}

        def get_user_match_stack(self, _user_id: str) -> list[dict[str, Any]]:
            return []

    async def _ensure(_repo: Any, _uid: str, profile: dict[str, Any], **_kw: Any) -> Any:
        asked["profile"] = dict(profile)
        return feed_warm.pile.CachedPile(
            pile_id="pid-reach", followed=[], rest=["j1"], companies=frozenset()
        )

    async def _warm(_repo: Any, _provider: Any, _user_id: str, ids: list[str], **_kw: Any) -> int:
        return len(ids)

    monkeypatch.setattr(feed_warm.pile, "ensure_for_worker", _ensure)
    monkeypatch.setattr(feed_warm, "warm_feed_shortlist", _warm)
    monkeypatch.setattr(feed_warm.background, "enqueue", lambda *_a, **_kw: None)

    asyncio.run(feed_warm.run_feed_warm(_Repo(), object(), "u1"))  # type: ignore[arg-type]

    assert asked["profile"]["years_experience"] == 0
    assert asked["profile"]["target_seniority"] == "intern"


# ── #74: verdicts judged without the job's description are re-read next visit ─

def test_verdicts_read_without_text_are_reread_next_even_on_a_full_list(
    monkeypatch: Any, _local_target: None,
) -> None:
    """The 1,464 full-rubric verdicts on placeholder jobs, and any verdict on a
    job whose text landed since, carry `~` on their eval key. On a full list
    the pile is not read, but these are: after the cards on the list, before
    anything else, best first."""
    repo, _ = _list_reading_repo(cleared=40, pile=["p1"], stale=["s1"])
    direction = feed_warm.onboarding_service.context_key(
        {"target_roles": ["Sales"], "cv_markdown": "cv", "baseline_version_id": 1}
    )

    def owed(_user_id: str) -> list[dict[str, Any]]:
        return [
            {"job_id": "low", "overall_score": 2.1, "eval_context_hash": "abc~title-only",
             "target_context_hash": direction},
            {"job_id": "high", "overall_score": 3.0, "eval_context_hash": "abc~text-landed",
             "target_context_hash": direction},
            # Judged for another direction: not this list's to re-read.
            {"job_id": "elsewhere", "overall_score": 4.0, "eval_context_hash": "abc~title-only",
             "target_context_hash": "another-direction"},
        ]

    repo.get_verdicts_read_without_text = owed  # type: ignore[attr-defined]
    rated, enqueued = _drain(monkeypatch, repo)
    assert rated == [["s1", "high", "low"]]
    assert enqueued == []
