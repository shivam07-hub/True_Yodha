"""Notice Module — tests at the Interface (CONTEXT.md)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from app.notice.board import NoticeBook
from app.notice.clock import FrozenClock
from app.notice.memory import MemoryNoticeStore
from app.notice.types import CloseProof, Sighting


def _alpha() -> None:
    raise RuntimeError("notice-test")


def _beta() -> None:
    raise RuntimeError("notice-test")


def _exc(raise_fn: Any) -> RuntimeError:
    try:
        raise_fn()
    except RuntimeError as exc:
        return exc
    raise AssertionError("unreachable")


def test_route_is_evidence_not_identity() -> None:
    book = NoticeBook.testing()
    exc = _exc(_alpha)
    book.observe(
        Sighting.unhandled_500(
            exc=exc, correlation_id="a", method="GET", path="/users/me"
        )
    )
    book.observe(
        Sighting.unhandled_500(
            exc=exc, correlation_id="b", method="GET", path="/jobs/feed"
        )
    )
    rows = book.snapshot()
    assert len(rows) == 1
    assert rows[0].occurrence_count == 2
    assert "/users/me" not in rows[0].cause_key
    assert "/jobs/feed" not in rows[0].cause_key
    assert rows[0].last_path == "/jobs/feed"
    assert rows[0].status == "open"


def test_different_functions_are_different_causes() -> None:
    book = NoticeBook.testing()
    book.observe(
        Sighting.unhandled_500(
            exc=_exc(_alpha), correlation_id="a", method="GET", path="/x"
        )
    )
    book.observe(
        Sighting.unhandled_500(
            exc=_exc(_beta), correlation_id="b", method="GET", path="/x"
        )
    )
    keys = {row.cause_key for row in book.snapshot()}
    assert len(keys) == 2


def test_capacity_503_opens_blocked() -> None:
    book = NoticeBook.testing()
    book.observe(
        Sighting.read_capacity(
            correlation_id="c", method="GET", path="/jobs/feed"
        )
    )
    rows = book.snapshot()
    assert len(rows) == 1
    assert rows[0].status == "blocked"
    assert rows[0].cause_key == "capacity_503:read_capacity"
    assert "/jobs/feed" not in rows[0].cause_key


def test_a_timeout_with_a_caller_opens_named_for_that_caller() -> None:
    import httpx

    book = NoticeBook.testing()

    def fetch_company_jobs_page() -> None:
        raise httpx.ReadTimeout("timed out")

    try:
        fetch_company_jobs_page()
    except httpx.ReadTimeout as exc:
        book.observe(
            Sighting.upstream_timeout(
                correlation_id="d", method="GET", path="/companies/Bain/jobs", exc=exc
            )
        )

    rows = book.snapshot()
    assert len(rows) == 1
    assert rows[0].status == "open"
    assert rows[0].cause_key == (
        "capacity_503:upstream.read_timeout:test_notice_board.py:fetch_company_jobs_page"
    )
    assert "/companies/Bain/jobs" not in rows[0].cause_key


def test_a_timeout_stall_stays_blocked() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.capacity_stall(method="GET", path="/jobs/matches"))
    rows = book.snapshot()
    assert [(r.cause_key, r.status) for r in rows] == [("capacity_503:db_stall", "blocked")]
    assert "/jobs/matches" not in rows[0].cause_key


def test_timeout_is_a_different_cause_than_read_capacity() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.read_capacity(correlation_id="c", method="GET", path="/a"))
    book.observe(
        Sighting.upstream_timeout(correlation_id="d", method="GET", path="/b")
    )
    keys = {row.cause_key for row in book.snapshot()}
    assert keys == {
        "capacity_503:read_capacity",
        "capacity_503:upstream.read_timeout",
    }


def test_reopen_after_close_is_failed_close() -> None:
    book = NoticeBook.testing()
    exc = _exc(_alpha)
    book.observe(
        Sighting.unhandled_500(
            exc=exc, correlation_id="a", method="GET", path="/x"
        )
    )
    row = book.snapshot()[0]
    digest = book.settle(
        [
            CloseProof(
                exception_type="RuntimeError",
                file=_file_of(row.cause_key),
                function=_alpha.__name__,
                test_nodeid="tests/test_notice_board.py::test_reopen",
                sha="abc123",
                on_main=True,
            )
        ]
    )
    assert row.cause_key in digest.closed_this_run
    assert book.snapshot()[0].status == "closed"

    book.observe(
        Sighting.unhandled_500(
            exc=exc, correlation_id="b", method="GET", path="/x"
        )
    )
    assert book.snapshot()[0].status == "failed-close"
    assert book.snapshot()[0].occurrence_count == 2


def test_proof_only_on_develop_is_open_on_prod() -> None:
    book = NoticeBook.testing()
    exc = _exc(_alpha)
    book.observe(
        Sighting.unhandled_500(
            exc=exc, correlation_id="a", method="GET", path="/x"
        )
    )
    row = book.snapshot()[0]
    book.settle(
        [
            CloseProof(
                exception_type="RuntimeError",
                file=_file_of(row.cause_key),
                function=_alpha.__name__,
                test_nodeid="tests/test_notice_board.py::test_develop",
                sha="def456",
                on_main=False,
            )
        ]
    )
    assert book.snapshot()[0].status == "open-on-prod"


def test_settle_does_not_close_blocked_capacity() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.read_capacity(correlation_id="c", method="GET", path="/a"))
    digest = book.settle(
        [
            CloseProof(
                exception_type="ReadCapacityExceeded",
                file="app/services/read_capacity.py",
                function="claim",
                test_nodeid="x",
                sha="abc",
                on_main=True,
            )
        ]
    )
    assert digest.closed_this_run == ()
    assert book.snapshot()[0].status == "blocked"


def test_slow_200_is_kind_not_route() -> None:
    book = NoticeBook.testing()
    book.observe(
        Sighting.slow_200(kind="capacity_queue", method="GET", path="/users/me")
    )
    book.observe(
        Sighting.slow_200(kind="reads_over_budget", method="GET", path="/jobs/feed")
    )
    rows = {row.cause_key: row for row in book.snapshot()}
    assert set(rows) == {
        "slow_200:capacity_queue",
        "slow_200:reads_over_budget",
    }
    assert rows["slow_200:capacity_queue"].status == "blocked"
    assert rows["slow_200:reads_over_budget"].status == "open"
    assert "/users/me" not in rows["slow_200:capacity_queue"].cause_key
    assert rows["slow_200:capacity_queue"].last_path == "/users/me"


def test_upload_and_work_lane_and_dead_man_identity() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.upload_guarantee(break_kind="object_no_job"))
    book.observe(Sighting.upload_guarantee(break_kind="job_never_claimed"))
    book.observe(
        Sighting.work_lane(job_type="cv_upload_analysis", terminal_class="RuntimeError")
    )
    book.observe(Sighting.dead_man(belt="skill_floor"))
    keys = {row.cause_key for row in book.snapshot()}
    assert keys == {
        "upload_guarantee:object_no_job",
        "upload_guarantee:job_never_claimed",
        "work_lane:cv_upload_analysis:RuntimeError",
        "dead_man:skill_floor",
    }


def test_a_harvest_proof_does_not_erase_a_failed_close() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    book.settle([
        CloseProof(
            cause_key="dead_man:listing_verifier",
            test_nodeid="harvest:listing_verifier_ok",
            sha="abc",
            on_main=True,
        )
    ])
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    assert book.snapshot()[0].status == "failed-close"
    digest = book.settle([
        CloseProof(
            cause_key="dead_man:listing_verifier",
            test_nodeid="harvest:listing_verifier_ok",
            sha="def",
            on_main=True,
        )
    ])
    assert digest.closed_this_run == ()
    assert book.snapshot()[0].status == "failed-close"


def _ingestion_book() -> tuple[NoticeBook, FrozenClock]:
    clock = FrozenClock(datetime(2026, 10, 14, 2, 30, tzinfo=timezone.utc))
    book = NoticeBook(store=MemoryNoticeStore(), clock=clock, persist=True)
    return book, clock


def _ingestion_ran() -> CloseProof:
    return CloseProof(
        cause_key="dead_man:job_ingestion",
        test_nodeid="harvest:job_ingestion_ran",
        sha="main",
        on_main=True,
    )


def test_a_belt_whose_recovery_held_a_week_closes_its_failed_close() -> None:
    """dead_man:job_ingestion was last seen dead 2026-10-14 02:30; the scraper
    has landed every morning since 10-15. Its cause lives in another repo, so
    no test here can prove it — and one healthy sample may not. A week without
    a dead sighting is a recovery that held."""
    book, clock = _ingestion_book()
    book.observe(Sighting.dead_man(belt="job_ingestion"))
    book.settle([_ingestion_ran()])
    book.observe(Sighting.dead_man(belt="job_ingestion"))
    assert book.snapshot()[0].status == "failed-close"

    clock.advance(timedelta(days=6, hours=23))
    assert book.settle([_ingestion_ran()]).closed_this_run == ()

    clock.advance(timedelta(hours=1))
    digest = book.settle([_ingestion_ran()])

    assert digest.closed_this_run == ("dead_man:job_ingestion",)
    assert book.snapshot()[0].status == "closed"


def test_a_belt_seen_dead_again_restarts_its_week() -> None:
    book, clock = _ingestion_book()
    book.observe(Sighting.dead_man(belt="job_ingestion"))
    book.settle([_ingestion_ran()])
    book.observe(Sighting.dead_man(belt="job_ingestion"))

    clock.advance(timedelta(days=5))
    book.observe(Sighting.dead_man(belt="job_ingestion"))
    clock.advance(timedelta(days=5))

    assert book.settle([_ingestion_ran()]).closed_this_run == ()
    assert book.snapshot()[0].status == "failed-close"


def test_a_proof_on_main_still_closes_a_failed_close() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    book.settle([
        CloseProof(
            cause_key="dead_man:listing_verifier",
            test_nodeid="harvest:listing_verifier_ok",
            sha="abc",
            on_main=True,
        )
    ])
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    digest = book.settle([
        CloseProof(
            cause_key="dead_man:listing_verifier",
            test_nodeid="backend/tests/test_notice_close_verifier.py::NOTICE_CAUSE_KEY",
            sha="def",
            on_main=True,
        )
    ])
    assert digest.closed_this_run == ("dead_man:listing_verifier",)
    assert book.snapshot()[0].status == "closed"


_ONE_TRIP = "/app/tests/test_company_jobs_one_trip.py::NOTICE_CAUSE_KEY"
_COMPANY_PAGE = "slow_200:slow_read:app/repositories/jobs.py:fetch_company_jobs_page"


def _company_page_slow() -> Sighting:
    return Sighting.slow_read(
        file="app/repositories/jobs.py",
        function="fetch_company_jobs_page",
        method="GET",
        path="/companies/Axis Bank/jobs",
    )


def test_the_proof_that_failed_does_not_close_its_cause_again() -> None:
    """2026-10-17 and 10-18: the digest said this cause closed, twice, while it
    had happened 701 times and fired again that morning. The proof was the test
    that had already failed to hold; the next deploy re-presented it."""
    book = NoticeBook.testing()
    book.observe(_company_page_slow())
    book.settle([CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="a", on_main=True)])
    book.observe(_company_page_slow())
    assert book.snapshot()[0].status == "failed-close"

    digest = book.settle(
        [CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="b", on_main=True)]
    )

    assert digest.closed_this_run == ()
    assert book.snapshot()[0].status == "failed-close"
    assert _COMPANY_PAGE in _digest_lines(digest, "failed-close")


def test_a_new_proof_closes_a_failed_close() -> None:
    book = NoticeBook.testing()
    book.observe(_company_page_slow())
    book.settle([CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="a", on_main=True)])
    book.observe(_company_page_slow())

    fix = "/app/tests/test_notice_close_company_page.py::NOTICE_CAUSE_KEY"
    digest = book.settle([
        CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="b", on_main=True),
        CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=fix, sha="b", on_main=True),
    ])

    assert digest.closed_this_run == (_COMPANY_PAGE,)
    assert book.snapshot()[0].proof_test == fix


def test_a_cause_two_tests_claim_closes_whichever_order_they_arrive() -> None:
    """Two files carry the same cause key. The old dict kept whichever file
    sorted last, so which proof a row was judged by depended on file names."""
    book = NoticeBook.testing()
    book.observe(_company_page_slow())
    book.settle([CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="a", on_main=True)])
    book.observe(_company_page_slow())

    fix = "/app/tests/test_jobs_list_router.py::NOTICE_CAUSE_KEY"
    digest = book.settle([
        CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=fix, sha="b", on_main=True),
        CloseProof(cause_key=_COMPANY_PAGE, test_nodeid=_ONE_TRIP, sha="b", on_main=True),
    ])

    assert digest.closed_this_run == (_COMPANY_PAGE,)
    assert book.snapshot()[0].proof_test == fix


def _digest_lines(digest: Any, status: str) -> set[str]:
    return {row.cause_key for row in digest.rows if row.status == status}


def test_settle_closes_dead_man_by_cause_key() -> None:
    book = NoticeBook.testing()
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    digest = book.settle(
        [
            CloseProof(
                cause_key="dead_man:listing_verifier",
                test_nodeid="harvest:listing_verifier_ok",
                sha="abc",
                on_main=True,
            )
        ]
    )
    assert digest.closed_this_run == ("dead_man:listing_verifier",)
    assert book.snapshot()[0].status == "closed"


def test_named_timeout_is_settleable_by_proof() -> None:
    import httpx

    book = NoticeBook.testing()

    def _job_demand_counts() -> None:
        raise httpx.ReadTimeout("timed out")

    try:
        _job_demand_counts()
    except httpx.ReadTimeout as exc:
        book.observe(
            Sighting.upstream_timeout(
                correlation_id="d", method="GET", path="/jobs/my-skills/demand", exc=exc
            )
        )

    key = book.snapshot()[0].cause_key
    digest = book.settle([
        CloseProof(
            cause_key=key,
            test_nodeid="tests/test_notice_close_demand_counts.py::NOTICE_CAUSE_KEY",
            sha="abc123",
            on_main=True,
        )
    ])
    assert digest.closed_this_run == (key,)
    assert book.snapshot()[0].status == "closed"


def test_quiet_notices_older_than_seven_days_are_pruned() -> None:
    clock = FrozenClock(datetime(2026, 12, 1, 2, 30, tzinfo=timezone.utc))
    store = MemoryNoticeStore()
    book = NoticeBook(store=store, clock=clock, persist=True)
    book.observe(Sighting.work_lane(job_type="story_ingest", terminal_class="TransientJobError"))

    clock.advance(timedelta(days=8))
    book.observe(Sighting.dead_man(belt="listing_verifier"))

    digest = book.settle([])
    assert digest.retired_quiet == ("work_lane:story_ingest:TransientJobError",)
    assert [row.cause_key for row in book.snapshot()] == ["dead_man:listing_verifier"]


def test_digest_separates_errors_from_slowness() -> None:
    from app.notice.mailer import RecordingMailer

    clock = FrozenClock(datetime(2026, 12, 13, 2, 30, tzinfo=timezone.utc))
    mailer = RecordingMailer()
    book = NoticeBook(store=MemoryNoticeStore(), clock=clock, persist=True, mailer=mailer)
    book.observe(Sighting.dead_man(belt="listing_verifier"))
    book.observe(
        Sighting.slow_read(
            file="app/repositories/jobs.py",
            function="fetch_company_jobs_page",
            method="GET",
            path="/companies/Zeta/jobs",
        )
    )

    book.settle([])
    assert len(mailer.sent) == 1
    body = mailer.sent[0][1]
    err_pos = body.index("errors (action required):")
    slow_pos = body.index("slowness / backpressure:")
    assert err_pos < slow_pos
    assert "dead_man:listing_verifier" in body[err_pos:slow_pos]
    assert "fetch_company_jobs_page" in body[slow_pos:]
    assert "seen=2026-12-13" in body


def test_observe_never_raises_when_store_is_down() -> None:
    book = NoticeBook(
        store=_BoomStore(),
        clock=FrozenClock(datetime(2026, 9, 6, tzinfo=timezone.utc)),
        persist=True,
    )
    book.observe(Sighting.read_capacity(correlation_id="c", method="GET", path="/a"))


def test_observe_is_noop_when_persist_is_off() -> None:
    book = NoticeBook(
        store=MemoryNoticeStore(),
        clock=FrozenClock(datetime(2026, 9, 6, tzinfo=timezone.utc)),
        persist=False,
    )
    book.observe(Sighting.read_capacity(correlation_id="c", method="GET", path="/a"))
    assert book.snapshot() == ()


def _file_of(cause_key: str) -> str:
    # unhandled_500:RuntimeError:{file}:{function}
    parts = cause_key.split(":")
    return parts[2]


class _BoomStore:
    def get(self, cause_key: str) -> None:
        raise RuntimeError("store down")

    def put(self, row: object) -> None:
        raise RuntimeError("store down")

    def delete(self, cause_key: str) -> None:
        raise RuntimeError("store down")

    def list_all(self) -> tuple[()]:
        raise RuntimeError("store down")

    def list_not_closed(self) -> tuple[()]:
        raise RuntimeError("store down")


def test_notices_migration_is_service_role_only() -> None:
    from pathlib import Path

    path = Path(__file__).parents[2] / "database" / "migrations" / "20260906_notices.sql"
    sql = path.read_text(encoding="utf-8")
    assert "CREATE TABLE IF NOT EXISTS notices" in sql
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "NOTIFY pgrst, 'reload schema'" in sql
    assert "PRIMARY KEY" in sql
    assert "cause_key" in sql
