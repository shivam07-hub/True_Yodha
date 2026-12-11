"""The /market pile in the order List Reading reads it (ADR-0027, #72 M0).

One place answers "which jobs, in what order" for both readers of the pile: the
drain that judges it (`feed_warm.run_feed_warm`) and the list that reports how
much of it is read (`published_list.assemble`). Before this each built the pile
itself, so a change to one would have let the list and the drain disagree.

**Followed companies first (Shivam, 2026-12-02).** Live jobs at companies the
person follows, inside their role families, country and level, lead the pile and
are read even when the list already holds its 40. The same judge and the same
3.5 bar decide whether they reach the list.

They are read for those companies before the ordinary page cut, so a followed
company's role is found however deep it sits in the family; and each company
contributes at most `FOLLOWED_PER_COMPANY`, newest first, so one employer with
hundreds of openings cannot flood the list or the judge (measured 2026-12-03:
three followed names in two families returned 493 live jobs).

**The person's words come first after that (#74, 2026-12-10).** career-ops scans
a listing's title before it judges it. Until now the pile reached a job only
through its family, computed from skills read off the description, so a job with
a placeholder description and a title naming no skill was in no pile, and a job
filed under another family was never read whatever its title said. The pile now
reads the person's words (`targeting.keywords`) against every live title:
strongest wording first, family jobs after, and a title with a rare word enters
from any family.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.services import direction
from app.services.matching import targeting

#: Most jobs any one followed company puts at the front of the pile. The rest of
#: its jobs stay in the ordinary pile at their place by freshness.
FOLLOWED_PER_COMPANY = 10

#: The ordinary pile: this many, the person's wording first (ADR-0027).
ASPIRATION_READ = 1000


@dataclass(frozen=True)
class Pile:
    #: At followed companies; read first, and even when the list is full.
    followed: list[str]
    #: The ordinary pile, the person's wording first, without the followed block.
    rest: list[str]
    #: The company names the person follows, as stored. A card at one of them
    #: says so (`published_list._card`).
    companies: frozenset[str]

    @property
    def ids(self) -> list[str]:
        return self.followed + self.rest


def read(repo: Any, user_id: str, profile: dict[str, Any]) -> Pile:
    """The pile for this person's families and words, followed companies first.

    A direction with role titles and no family is read by its words alone
    (`live_pile` widens on every word when no family is given); a person with
    neither has no pile."""
    names = (
        sorted(repo.get_followed_company_names(user_id))
        if hasattr(repo, "get_followed_company_names") else []
    )
    aim = direction.of(profile)
    if not aim.is_set:
        return Pile(followed=[], rest=[], companies=frozenset(names))
    roles = list(aim.families)
    words = targeting.keywords(repo, user_id, profile)
    countries = profile.get("target_location_countries") or None
    followed = _ids(repo.get_candidate_job_ids_for_roles(
        roles,
        titles=words,
        target_location_countries=countries,
        profile=profile,
        limit=FOLLOWED_PER_COMPANY * len(names),
        companies=names,
        per_company=FOLLOWED_PER_COMPANY,
    )) if names else []
    lead = set(followed)
    rest = [
        job_id for job_id in _ids(repo.get_candidate_job_ids_for_roles(
            roles,
            titles=words,
            target_location_countries=countries,
            profile=profile,
            limit=ASPIRATION_READ,
        ))
        if job_id not in lead
    ]
    return Pile(followed=followed, rest=rest, companies=frozenset(names))


def _ids(raw: list[Any] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for job_id in raw or []:
        text = str(job_id or "")
        if text and text not in seen:
            seen.add(text)
            out.append(text)
    return out
