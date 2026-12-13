"""Types on the Notice Interface. Callers never build a cause_key."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from app.notice.site import asking_site

CauseClass = Literal[
    "unhandled_500",
    "capacity_503",
    "upload_guarantee",
    "work_lane",
    "dead_man",
    "slow_200",
    "disagreement",
]

#: A timeout of one query. Named for the caller, and opened. The read-capacity
#: refusal and a stall across callers stay unsited and blocked.
NAMED_TIMEOUT_LIMITERS = frozenset({"upstream.read_timeout", "db.statement_timeout"})

Status = Literal["open", "closed", "open-on-prod", "blocked", "failed-close"]


@dataclass(frozen=True)
class Sighting:
    """A Railway-visible failure. Fact, not identity."""

    cause_class: CauseClass
    exc: BaseException | None = None
    correlation_id: str = ""
    method: str = ""
    path: str = ""
    limiter: str | None = None
    break_kind: str | None = None
    job_type: str | None = None
    terminal_class: str | None = None
    belt: str | None = None
    slow_kind: str | None = None
    site_file: str | None = None
    site_function: str | None = None
    fact: str | None = None

    @staticmethod
    def unhandled_500(
        *,
        exc: BaseException,
        correlation_id: str,
        method: str,
        path: str,
    ) -> Sighting:
        return Sighting(
            cause_class="unhandled_500",
            exc=exc,
            correlation_id=correlation_id,
            method=method,
            path=path,
        )

    @staticmethod
    def read_capacity(
        *,
        correlation_id: str,
        method: str,
        path: str,
    ) -> Sighting:
        return Sighting(
            cause_class="capacity_503",
            correlation_id=correlation_id,
            method=method,
            path=path,
            limiter="read_capacity",
        )

    @staticmethod
    def upstream_timeout(
        *,
        correlation_id: str,
        method: str,
        path: str,
        exc: BaseException | None = None,
    ) -> Sighting:
        return Sighting(
            cause_class="capacity_503",
            correlation_id=correlation_id,
            method=method,
            path=path,
            limiter="upstream.read_timeout",
            **_caller(exc),
        )

    @staticmethod
    def statement_timeout(
        *,
        correlation_id: str,
        method: str,
        path: str,
        exc: BaseException | None = None,
    ) -> Sighting:
        """Postgres cancelled the query at `statement_timeout` (57014)."""
        return Sighting(
            cause_class="capacity_503",
            correlation_id=correlation_id,
            method=method,
            path=path,
            limiter="db.statement_timeout",
            **_caller(exc),
        )

    @staticmethod
    def capacity_stall(*, method: str, path: str) -> Sighting:
        """Several callers timed out inside one minute. The database, not a query."""
        return Sighting(
            cause_class="capacity_503",
            method=method,
            path=path,
            limiter="db_stall",
        )

    @staticmethod
    def upload_guarantee(*, break_kind: str) -> Sighting:
        return Sighting(cause_class="upload_guarantee", break_kind=break_kind)

    @staticmethod
    def work_lane(*, job_type: str, terminal_class: str) -> Sighting:
        return Sighting(
            cause_class="work_lane",
            job_type=job_type,
            terminal_class=terminal_class,
        )

    @staticmethod
    def dead_man(*, belt: str) -> Sighting:
        return Sighting(cause_class="dead_man", belt=belt)

    @staticmethod
    def disagreement(*, fact: str) -> Sighting:
        """Two sources of one fact about live jobs differ (`label_disagreements`)."""
        return Sighting(cause_class="disagreement", fact=fact)

    @staticmethod
    def slow_200(*, kind: str, method: str, path: str) -> Sighting:
        return Sighting(
            cause_class="slow_200",
            slow_kind=kind,
            method=method,
            path=path,
        )

    @staticmethod
    def slow_read(*, file: str, function: str, method: str, path: str) -> Sighting:
        """A slow 2xx whose own database round trip was the slow part."""
        return Sighting(
            cause_class="slow_200",
            slow_kind="slow_read",
            method=method,
            path=path,
            site_file=file,
            site_function=function,
        )


@dataclass(frozen=True)
class CloseProof:
    """Proof a cause is gone. Class 2 names type/file/function; others set cause_key."""

    exception_type: str = ""
    file: str = ""
    function: str = ""
    test_nodeid: str = ""
    sha: str = ""
    on_main: bool = False
    cause_key: str = ""


@dataclass(frozen=True)
class NoticeRecord:
    cause_key: str
    cause_class: CauseClass
    status: Status
    occurrence_count: int
    first_seen_at: datetime
    last_seen_at: datetime
    last_method: str
    last_path: str
    last_correlation_id: str
    closing_commit: str | None
    blocked_reason: str | None
    proof_test: str | None


def _caller(exc: BaseException | None) -> dict[str, str]:
    site = asking_site(exc) if exc is not None else None
    if site is None:
        return {}
    file, function = site
    return {"site_file": file, "site_function": function}


@dataclass(frozen=True)
class Digest:
    as_of: datetime
    rows: tuple[NoticeRecord, ...]
    closed_this_run: tuple[str, ...]
    informed: bool
    had_recipient: bool
    retired_quiet: tuple[str, ...] = ()
