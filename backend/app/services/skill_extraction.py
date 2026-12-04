"""Stage A — deterministic skill extraction. The floor no job falls below.

Myro's product is the skill it reads out of a job and the gap it shows against a
CV. That means one rule, and this module exists to make it enforceable:

    No code path may create a job without skills.

Skills are an OUTPUT of ingest, not an enrichment of it. Before this module the
only writer of ``job_skills`` was the scraper's LM Studio pass — 1-2 minutes per
job — and 6,252 prod jobs (10% of the corpus) ended up with none: 2,218 died
waiting in the queue while the verifier marked their listing inactive, 1,654
were never enqueued, and 1,088 were stamped ``complete`` having written nothing.
Their descriptions averaged 3,572 characters. The text was always there.

What this does is deliberately small: match the job's text against the Lightcast
taxonomy, read WHERE in the document each hit appears, and keep only the hits
that can say why they exist (#60, ``specs/ARCHITECTURE_SKILL_EVIDENCE.md``). No
model, no network, ~15ms per job against real prod postings. A judgment model
(Stage B) still ranks and levels these later and upgrades them in place — but it
upgrades a floor instead of being the only thing between a job and being
matchable.

Every hit gets a receipt (:func:`explain_tags`): where it matched, what it
matched as, and the verdict that kept or dropped it. :func:`extract_skills` is
the kept receipts and nothing else, so the explanation and the tags can never
disagree.

What this is NOT for: inventing skills outside the taxonomy, deciding liveness,
or replacing Stage B's judgment.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Literal

from app.services import skill_gate
from app.services.taxonomy_loader import LightcastSkill, get_all_skills

# The rule version a floor was written under. Recorded in receipts so a future
# re-floor can tell which rule produced a tag. v1 ranked by name length and read
# the whole taxonomy; v2 is the evidence rule (#60).
FLOOR_VERSION = 2

# Characters that END a phrase. "TMT, Automotive, Manufacturing, Telecom" is a
# list of four industries, not the skill "Automotive Manufacturing": when the
# comma became a space, the list read as the skill's full name (Zinnov, prod,
# 2026-12-04). Every boundary is rewritten to one comma token, on the text AND
# on the taxonomy names, so the three names that contain a comma ("Diversity,
# Equity, and Inclusion Policy Development") still match their own text. A slash
# is NOT a boundary: "CI/CD" and "TCP/IP" are one skill each.
_BOUNDARY = re.compile(r"[;|•●▪◦·]")
_COMMA_RUN = re.compile(r"\s*,[\s,]*")

# Hyphens are KEPT as part of a token, and appear in the boundary class below.
# "flexible work-life support" must not yield the skill "Life Support": dropping
# the hyphen glues `life` to `support` into a phrase the posting never wrote.
# Keeping it also makes "E-Commerce" match "e-commerce" exactly, on both sides.
_NON_WORD = re.compile(r"[^A-Za-z0-9+#.\-, ]+")
_SPACE = re.compile(r"\s+")

# A dot is both an intra-token character ("Node.js") and sentence punctuation
# ("Strong Python."). Treating it as always-intra-token made every skill at the
# end of a sentence unmatchable; treating it as always-punctuation would split
# "Node.js". So a dot only binds when a word character follows it.
_LEFT_GUARD = r"(?<![A-Za-z0-9+#\-])(?<![A-Za-z0-9]\.)"
_RIGHT_GUARD = r"(?![A-Za-z0-9+#\-])(?!\.[A-Za-z0-9])"

# 79% of live job descriptions are ONE line (8,699-job sample, 2026-12-04): the
# scraper flattens the page. Reading zones line by line therefore read the whole
# posting as one zone — one "qualifications" anywhere made every skill a gate,
# one "advantage" made every skill preferred. So a description is read as
# SEGMENTS: its lines, each cut at sentence ends. A heading opens a section at
# the start of a segment, which is where a flattened page leaves it.
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"“‘(])")

# Where in a job description a skill is named is the cheapest honest signal of
# how much it matters. A skill under "Requirements" is a gate; the same word in
# a paragraph about the team is not.
_MUST_HEAD = re.compile(
    r"\b(required|requirements?|must[- ]haves?|mandatory|minimum qualifications?"
    r"|basic qualifications?|qualifications?|you (?:will )?(?:must )?have"
    r"|what you(?:'|’)?ll need|what you need|what we(?:'|’)?re looking for"
    r"|who you are|what you bring|essential|eligibility|non[- ]negotiables?"
    r"|key skills|skills? required|required skills|skills (?:and|&) (?:experience|abilities))\b",
    re.IGNORECASE,
)
# A sentence that states its own requirement, wherever it sits.
_MUST_INLINE = re.compile(r"\b(required|must[- ]have|mandatory|is a must)\b", re.IGNORECASE)
# "advantage" alone is not a hint: "by taking advantage of all structured data"
# is a sentence about the company, and it made a whole posting optional.
_PREFERRED_HINT = re.compile(
    r"\b(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|a plus|desirable"
    r"|an? (?:added |definite )?advantage|advantageous|would be great|ideally)\b",
    re.IGNORECASE,
)
# A heading that names neither: it ends the section above it.
_NEUTRAL_HEAD = re.compile(
    r"\b(responsibilities|what you(?:'|’)?ll do|what you will do|about (?:us|the|our)"
    r"|who we are|why join|benefits|perks|what we offer|job description|overview"
    r"|the role|your role|day[- ]to[- ]day|duties|compensation|equal opportunity)\b",
    re.IGNORECASE,
)
# A heading is the first few words of a segment, or a segment that ends in ":".
_HEAD_WORDS = 5

# A heading's claim has to end somewhere. Unbounded, one "Preferred" line near
# the top made every skill in the posting `preferred`, and one "Requirements"
# line made every skill a gate — both observed on real prod JDs.
_ZONE_BLOCK_MAX_LINES = 25

Zone = Literal["must_have", "preferred", "mentioned"]
Verdict = Literal["kept", "outside_gate", "generic", "ambiguous_word", "over_limit"]

# Required level by zone. Deliberately coarse: Stage A can see WHERE a skill is
# named, never how deep the role needs it. Stage B replaces these with a real
# 1-4 read. These match the levels the import path already used, so the number
# means one thing across every writer.
_LEVEL_BY_ZONE: dict[str, int] = {"must_have": 4, "preferred": 2, "mentioned": 2}
_CONFIDENCE_BY_ZONE: dict[str, float] = {"must_have": 0.82, "preferred": 0.72, "mentioned": 0.68}
_ZONE_RANK: dict[str, int] = {"must_have": 3, "preferred": 2, "mentioned": 1}

DEFAULT_LIMIT = 12


@dataclass(frozen=True)
class ExtractedSkill:
    """One taxonomy skill found in a job, with where it was found."""

    taxonomy_key: str
    zone: Zone
    required_level: int
    confidence: float

    @property
    def is_must_have(self) -> bool:
        return self.zone == "must_have"


@dataclass(frozen=True)
class TagReceipt:
    """Why one skill is, or is not, on a job. Recomputed on demand, never stored:
    the same text, industry and rule version always give the same receipts."""

    taxonomy_key: str
    l1_domain: str
    matched_as: Literal["name", "bare"]
    matched_text: str
    zone: Zone
    in_title: bool
    count: int
    generic: bool
    verdict: Verdict
    floor_version: int = FLOOR_VERSION

    @property
    def kept(self) -> bool:
        return self.verdict == "kept"


@dataclass(frozen=True)
class _Segment:
    prepared: str
    lowered: str
    zone: Zone
    is_title: bool


def prepare_text(text: str) -> str:
    """Punctuation-normalized, CASE-PRESERVED text, every phrase boundary a
    lone comma token.

    Case is preserved because it is the only cheap signal that separates the
    proper-noun sense of an ambiguous skill name from the ordinary English word
    — see `_bare_form_present`. Everything downstream derives its lowercase form
    from this exact string, so character offsets stay comparable between the
    case-sensitive and case-insensitive passes.
    """
    text = _NON_WORD.sub(" ", _BOUNDARY.sub(",", text))
    return _SPACE.sub(" ", _COMMA_RUN.sub(" , ", text)).strip(" ,")


def normalize_skill_label(label: str) -> str:
    return prepare_text(label).lower()


def _skill_terms(skill_name: str) -> tuple[str, str | None]:
    """(full name lowercased, bare pre-parenthetical form or None).

    The two forms are matched under different rules — that split is the point.
    """
    full = normalize_skill_label(skill_name)
    if len(full) < 3 and full not in {"c++", "c#", "go"}:
        return "", None
    bare: str | None = None
    if "(" in skill_name:
        candidate = prepare_text(skill_name.split("(", 1)[0])
        if candidate and candidate.lower() != full and (len(candidate) >= 3 or candidate.lower() in {"c++", "c#", "go"}):
            bare = candidate
    return full, bare


@lru_cache(maxsize=16_384)
def _term_pattern(needle: str) -> re.Pattern[str]:
    """One compiled pattern per taxonomy term, kept across jobs (~0.9KB each).

    `re.search` with a string compiles through `re`'s own cache, which holds
    512 patterns. A single JD probes ~550 terms, so that cache cycled on every
    job and every term was recompiled every time: 89% of Stage A's CPU went to
    `re._compile`, ~230ms a job, and a 4,827-job drain spent 18 minutes of CPU
    (2026-10-03). The patterns did not change; only where they are kept.
    """
    return re.compile(rf"{_LEFT_GUARD}{re.escape(needle)}{_RIGHT_GUARD}")


def _find(haystack: str, needle: str) -> tuple[int, int] | None:
    # The pattern is the escaped literal between two guards, so it can only
    # match where the literal occurs. A substring test is that question at C
    # speed: it changes the cost, never the answer. Most of the ~2,500 terms a
    # real JD's first tokens nominate are absent, and each regex scan of a
    # 5.7KB description costs ~110µs.
    if needle not in haystack:
        return None
    match = _term_pattern(needle).search(haystack)
    return match.span() if match else None


def _find_all(haystack: str, needle: str) -> list[tuple[int, int]]:
    if needle not in haystack:
        return []
    return [match.span() for match in _term_pattern(needle).finditer(haystack)]


def _bare_form_present(prepared: str, bare: str) -> list[tuple[int, int]]:
    """Locate the pre-parenthetical form CASE-SENSITIVELY.

    The parenthetical exists to disambiguate, so stripping it puts the ambiguity
    straight back: matched case-insensitively against prod JDs, this produced
    "Tracking (Commercial Airline Flight)" and "Scheme (Programming Language)"
    on a software role and "Derivatives" on a microfinance sales role.

    Case is necessary, not sufficient: a heading, a title or the first word of a
    sentence capitalises "Transformation" and "International" too. Whether a
    bare form may stand at all is `skill_gate.bare_form_allowed` — a property of
    how the corpus writes the word, not of this one posting.
    """
    return _find_all(prepared, bare)


@lru_cache(maxsize=1)
def _term_index() -> dict[str, tuple[tuple[LightcastSkill, str, str | None], ...]]:
    """First-token → (skill, full term, bare term), longest name first.

    Testing 35,108 regexes against every job is what turns a corpus backfill
    from minutes into hours. A term can only be present if its FIRST token is
    present, so bucketing by that token is an exact prefilter — it changes the
    cost, never the answer.
    """
    buckets: dict[str, list[tuple[LightcastSkill, str, str | None]]] = {}
    for skill in sorted(get_all_skills(), key=lambda item: len(item.name), reverse=True):
        full, bare = _skill_terms(skill.name)
        if not full:
            continue
        entry = (skill, full, bare)
        tokens = {full.split(" ", 1)[0]}
        if bare:
            tokens.add(bare.lower().split(" ", 1)[0])
        for token in tokens:
            buckets.setdefault(token, []).append(entry)
    return {token: tuple(entries) for token, entries in buckets.items()}


def _lookup_tokens(lowered: str) -> set[str]:
    """Index keys to probe for one document.

    A word ending a sentence arrives as "python." because the dot is a legal
    intra-token character, and "python." is not an index key — so the edge forms
    are probed too. Without this every skill named at the end of a sentence is
    invisible to the prefilter, whatever the matcher would have said.
    """
    tokens: set[str] = set()
    for piece in lowered.split(" "):
        if not piece:
            continue
        tokens.add(piece)
        trimmed = piece.strip(".-")
        if trimmed:
            tokens.add(trimmed)
    return tokens


def _heading(raw: str) -> Literal["must", "preferred", "neutral"] | None:
    """What section a segment opens, if it is a heading.

    A heading is where a flattened page leaves it: in the first words of a
    segment ("Qualifications & Experience Bachelor's degree ..."), or a segment
    ending in a colon. "Preferred qualifications" matches both the preferred and
    the must patterns; the weaker claim wins, or every optional block would
    read as a gate.
    """
    head = " ".join(raw.split()[:_HEAD_WORDS])
    probe = raw if raw.rstrip().endswith(":") else head
    if _PREFERRED_HINT.search(probe):
        return "preferred"
    if _MUST_HEAD.search(probe):
        return "must"
    if _NEUTRAL_HEAD.search(head):
        return "neutral"
    return None


def _segments(role_name: str, job_description: str) -> list[_Segment]:
    """The title, then the description cut into zoned segments.

    A heading claims the segments beneath it, because postings list the skills
    they gate on UNDER "Requirements" rather than in the heading itself. The
    claim ends at a blank line (the document's own block separator), at the
    next heading, or after `_ZONE_BLOCK_MAX_LINES` segments. A sentence that
    says "preferred" or "a plus" is optional wherever it sits; one that says
    "required" is a gate wherever it sits.
    """
    segments: list[_Segment] = []
    title = prepare_text(role_name)
    if title:
        segments.append(_Segment(title, title.lower(), "mentioned", True))
    current: Literal["must", "preferred", "neutral"] | None = None
    claimed = 0
    for line in job_description.splitlines():
        if not line.strip():
            current = None
            continue
        for raw in _SENTENCE_END.split(line.strip()):
            prepared = prepare_text(raw)
            if not prepared:
                continue
            opened = _heading(raw)
            if opened is not None:
                current, claimed = opened, 0
            elif current is not None and claimed >= _ZONE_BLOCK_MAX_LINES:
                current = None
            if current is not None:
                claimed += 1
            zone: Zone
            if _PREFERRED_HINT.search(raw) or current == "preferred":
                zone = "preferred"
            elif current == "must" or _MUST_INLINE.search(raw):
                zone = "must_have"
            else:
                zone = "mentioned"
            segments.append(_Segment(prepared, prepared.lower(), zone, False))
    return segments


@dataclass
class _Hit:
    skill: LightcastSkill
    matched_as: Literal["name", "bare"]
    matched_text: str
    zone: Zone
    in_title: bool
    count: int


def _context(text: str, span: tuple[int, int]) -> str:
    start = max(0, span[0] - 20)
    return text[start:start + 60].strip()


def _gather(segments: list[_Segment]) -> list[_Hit]:
    """Every taxonomy skill the text names, with where and how often.

    Longest name wins its span: "Business Transformation" claims the words, so
    "Transformation (Genetics)" cannot also claim them. Without that suppression
    a consulting role is tagged with a genetics skill, which is how a taxonomy
    stops being believable.
    """
    lowered_doc = " , ".join(segment.lowered for segment in segments)
    prepared_doc = " , ".join(segment.prepared for segment in segments)
    index = _term_index()
    candidates: list[tuple[LightcastSkill, str, str | None]] = []
    for token in _lookup_tokens(lowered_doc):
        candidates.extend(index.get(token, ()))
    candidates.sort(key=lambda item: len(item[0].name), reverse=True)

    claimed: list[list[tuple[int, int]]] = [[] for _ in segments]
    seen: set[str] = set()
    hits: list[_Hit] = []
    for skill, full, bare in candidates:
        if skill.name in seen:
            continue
        matched_as: Literal["name", "bare"] = "name"
        if full in lowered_doc:
            found = [(i, span) for i, seg in enumerate(segments) for span in _find_all(seg.lowered, full)]
        else:
            found = []
        if not found and bare and bare in prepared_doc:
            matched_as = "bare"
            found = [(i, span) for i, seg in enumerate(segments) for span in _bare_form_present(seg.prepared, bare)]
        free = [
            (i, span)
            for i, span in found
            if not any(span[0] < end and start < span[1] for start, end in claimed[i])
        ]
        if not free:
            continue
        seen.add(skill.name)
        for i, span in free:
            claimed[i].append(span)
        zones = {segments[i].zone for i, _span in free if not segments[i].is_title}
        zone: Zone = max(zones, key=lambda z: _ZONE_RANK[z]) if zones else "mentioned"
        first_i, first_span = free[0]
        hits.append(
            _Hit(
                skill=skill,
                matched_as=matched_as,
                matched_text=_context(segments[first_i].prepared, first_span),
                zone=zone,
                in_title=any(segments[i].is_title for i, _span in free),
                count=len(free),
            )
        )
    return hits


def _evidence(hit: _Hit, generic: bool) -> tuple[float, float, str]:
    """Rank key: strongest evidence first.

    Named in the title beats named under a requirements heading beats named in
    passing; repetition and a specific skill add to it. A bare form that
    survived `skill_gate.bare_form_allowed` is a proper noun ("Python") and
    counts as fully as a name. Ties go to the skill more live jobs ask for —
    the one more CVs carry. Name length is not evidence: ranking by it kept
    "Verbal Communication Skills" and dropped "Private Equity" (Zinnov).
    """
    score = (
        (4.0 if hit.in_title else 0.0)
        + _ZONE_RANK[hit.zone]
        + 0.5 * min(hit.count, 3)
        + (0.0 if generic else 1.0)
    )
    return -score, -skill_gate.prevalence(hit.skill.name), hit.skill.name


def explain_tags(
    role_name: str,
    job_description: str,
    *,
    industry: str | None = None,
    limit: int = DEFAULT_LIMIT,
) -> list[TagReceipt]:
    """Every taxonomy skill the job's text names, and the verdict on each.

    Deterministic and pure — the same text always yields the same receipts,
    which is what lets anyone be told *why* a skill is listed ("it is in their
    must-have section") instead of being asked to trust a model.

    The verdicts, in order (#60, Shivam 2026-12-04):

    - ``ambiguous_word`` — matched only by the bare form of a qualified name
      ("Transformation" for "Transformation (Genetics)") and the corpus writes
      that word as ordinary English.
    - ``generic`` — a soft or everywhere skill ("Communication") that this job
      does not put in its title or requirements, while it has specific skills.
      No domain gate can judge a generic skill, so none is applied to it.
    - ``outside_gate`` — a specific skill whose L1 domain is not one the job's
      industry or role function hires for (`skill_gate`).
    - ``over_limit`` — beyond ``limit`` in its zone, by evidence rank.
    """
    segments = _segments(role_name, job_description)
    if not segments:
        return []
    hits = _gather(segments)
    allowed = skill_gate.allowed_l1(industry, skill_gate.function_for_title(role_name))
    generic = {hit.skill.name: skill_gate.is_generic(hit.skill.name, hit.skill.l1_domain) for hit in hits}

    verdicts: dict[str, Verdict] = {}
    for hit in hits:
        name = hit.skill.name
        if hit.matched_as == "bare" and not skill_gate.bare_form_allowed(name):
            verdicts[name] = "ambiguous_word"
        elif generic[name]:
            # Every function names a generic skill, so no domain gate can judge
            # it; only where THIS job names it can.
            earned = skill_gate.generic_earned(in_title=hit.in_title, zone=hit.zone)
            verdicts[name] = "kept" if earned else "generic"
        elif allowed is not None and hit.skill.l1_domain not in allowed:
            verdicts[name] = "outside_gate"
        else:
            verdicts[name] = "kept"
    # A generic skill stands only when it is all the job asks for.
    if not any(verdicts[h.skill.name] == "kept" and not generic[h.skill.name] for h in hits):
        for hit in hits:
            if verdicts[hit.skill.name] == "generic":
                verdicts[hit.skill.name] = "kept"

    ranked = sorted(hits, key=lambda hit: _evidence(hit, generic[hit.skill.name]))
    per_zone: dict[str, int] = {"must_have": 0, "preferred": 0, "mentioned": 0}
    receipts: list[TagReceipt] = []
    for hit in ranked:
        verdict = verdicts[hit.skill.name]
        if verdict == "kept":
            if per_zone[hit.zone] >= limit:
                verdict = "over_limit"
            else:
                per_zone[hit.zone] += 1
        receipts.append(
            TagReceipt(
                taxonomy_key=hit.skill.name,
                l1_domain=hit.skill.l1_domain,
                matched_as=hit.matched_as,
                matched_text=hit.matched_text,
                zone=hit.zone,
                in_title=hit.in_title,
                count=hit.count,
                generic=generic[hit.skill.name],
                verdict=verdict,
            )
        )
    return receipts


def extract_skills(
    role_name: str,
    job_description: str,
    *,
    industry: str | None = None,
    limit: int = DEFAULT_LIMIT,
) -> list[ExtractedSkill]:
    """The kept receipts, strongest zone first and strongest evidence within it.

    ``limit`` caps each zone rather than the total, so a job listing many
    must-haves does not crowd out the preferred skills it also names.
    """
    kept = [r for r in explain_tags(role_name, job_description, industry=industry, limit=limit) if r.kept]
    kept.sort(key=lambda r: -_ZONE_RANK[r.zone])
    return [
        ExtractedSkill(
            taxonomy_key=r.taxonomy_key,
            zone=r.zone,
            required_level=_LEVEL_BY_ZONE[r.zone],
            confidence=_CONFIDENCE_BY_ZONE[r.zone],
        )
        for r in kept
    ]


def merge_zones(skills: list[ExtractedSkill]) -> list[ExtractedSkill]:
    """Collapse duplicate taxonomy keys, strongest zone winning.

    ``job_skills`` is UNIQUE (job_id, skill_id); a duplicate inside one upsert
    batch is a Postgres error, not a silent dedupe. Callers that concatenate
    several extractions for one job must pass through here first.
    """
    best: dict[str, ExtractedSkill] = {}
    for skill in skills:
        current = best.get(skill.taxonomy_key)
        if current is None or _ZONE_RANK[skill.zone] > _ZONE_RANK[current.zone]:
            best[skill.taxonomy_key] = skill
    return sorted(
        best.values(),
        key=lambda item: (-_ZONE_RANK[item.zone], -len(item.taxonomy_key), item.taxonomy_key),
    )


def suggest_skills(
    role_name: str, job_description: str, limit: int = DEFAULT_LIMIT, *, industry: str | None = None
) -> dict[str, list[dict[str, Any]]]:
    """Extension-preview shape over the same extraction.

    Primary is what the posting gates on; secondary is everything else it names.
    One extractor, so the skills a contributor confirms in the popup are the
    same skills the matcher will later rank.
    """
    found = extract_skills(role_name, job_description, industry=industry, limit=limit)

    def _shape(skill: ExtractedSkill) -> dict[str, Any]:
        return {
            "label": skill.taxonomy_key,
            "taxonomy_key": skill.taxonomy_key,
            "confidence": skill.confidence,
        }

    return {
        "primary_skills": [_shape(s) for s in found if s.is_must_have][:limit],
        "secondary_skills": [_shape(s) for s in found if not s.is_must_have][:limit],
        "emerging_skills": [],
    }
