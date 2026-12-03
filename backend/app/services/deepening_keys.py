"""Every key `job_deepenings` is addressed by, in one place.

`job_deepenings` is not one cache. It is several stores sharing a table, told
apart only by a `prompt_key` string — a purchased weave proposal, a JD's parsed
coverage, a JD brief, a reach pack, a prep brief. Every one of them was
addressed by a literal typed at the call site, and two of them were typed twice:
`_PACK_PROMPT_KEY = "reach_pack"` lived privately in BOTH `jobs/reach.py` and
`jobs/reach_targets.py`, so renaming one would have left the other reading an
empty cache with no error anywhere.

**A miss** is silent and expensive: a key that matches nothing reads as "not
cached yet", and the caller pays an LLM call — or 50 coins — for work already on
the shelf. Nothing raises; the user is simply charged twice. So keys are
**declared here and imported**, never written as a literal.

(The old dashboard deepener wrote whatever key its path named, so a collision
check guarded this registry at import. It was deleted 2026-12-03; rows it
wrote under `lift_fit`, `funnel` and `compare` stay in the table, unread.)

See [[feedback_a_scoping_key_must_name_something_that_exists]]: an unmatched
equality degrades silently, forever.
"""
from __future__ import annotations

from enum import StrEnum


class DeepeningKey(StrEnum):
    """A reserved `job_deepenings.prompt_key`. One member per store.

    `StrEnum`, so a member is usable anywhere the repository wants a `str` and
    compares equal to the stored value — no call site needs `.value`.
    """

    #: The JD's parsed requirements + per-requirement story coverage.
    JD_COVERAGE = "jd_coverage"
    #: The JD understood once, boilerplate removed (locations, seniority, asks).
    JD_BRIEF = "jd_brief"
    #: A purchased Tailor-with-Mentor proposal and its Keep/Take progress.
    CV_WEAVE = "cv_weave"
    #: The reach pack — who to contact at this company, and with what.
    REACH_PACK = "reach_pack"
    #: The prep brief for this job's prep room.
    PREP_BRIEF = "prep_brief"
