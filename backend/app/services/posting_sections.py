"""Posting Sections — which parts of a job posting are about the job.

A posting is four kinds of text: what the job requires, what it would like, what
the role is, and what the company says about itself. Only the first three are
evidence of what the job needs. Stage A used to read all four alike, so the
words of an employer's About-us paragraph — "a global leader in assurance,
consulting, law, strategy, tax", "Through our global sales force" — and an ID
line ("Requisition Id 1755790") became the job's skills (#60 S4b, 2026-12-05).

This module is the one reading of that structure. It knows nothing about the
skills taxonomy: text in, sections out. Stage A decides what a section's kind
means for a tag.

How it reads: 79% of live descriptions are ONE line (8,699-job sample,
2026-12-04), because the scraper flattens the page. So a description is cut into
segments — its lines, each cut at sentence ends — and a heading is recognised
where a flattened page leaves it: in the first words of a segment, or as a
segment ending in a colon. A heading claims the segments beneath it until a
blank line, the next heading, or a cap. A sentence can also speak for itself:
"is a plus" is optional, "is required" is a gate, and an equal-opportunity line
is the employer's wherever it sits.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

SectionKind = Literal["requirements", "preferred", "role", "company"]
_Head = Literal["requirements", "preferred", "role", "company"]


@dataclass(frozen=True)
class Section:
    """One segment of a posting: its text (ID phrases removed) and its kind."""

    text: str
    kind: SectionKind


_SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"“‘(])|(?<=[a-z]\.)(?=[A-Z][a-z])")
# A flattened page runs a heading straight on from the text before it:
# "...Language - Ability: Marwari - Elementary About Accenture Accenture is a
# global professional services company". Headings are written in Title Case, so
# a Title-Case heading phrase starts a segment of its own wherever it sits.
_INLINE_HEADING = re.compile(
    r"\s+(?=(?:About (?:Us|The|This|Our|[A-Z][a-z]+)|Who We Are|What We Offer|Why Join|Life At|Our (?:Mission|Values|Story|Culture|Purpose)"
    r"|Equal (?:Employment )?Opportunity|Benefits|Perks|What You(?:'|’)?ll Do|What You Will Do|What Would You Do"
    r"|What Are We Looking For|What We(?:'|’)?re Looking For|Roles? (?:and|&) Responsibilities|Key Responsibilities"
    r"|Responsibilities|Requirements|Preferred Qualifications|Minimum Qualifications|Basic Qualifications"
    r"|Qualifications|Nice to Have|Good to Have|Key Skills|Skills Required|Job Description|Job Summary)\b"
    # Phrases no sentence uses except as a heading split in any case: Accenture
    # writes "What would you do?" and "What are we looking for?".
    r"|(?i:what would you do|what are we looking for|what you(?:'|’)?ll do|roles? (?:and|&) responsibilities"
    r"|key responsibilities)\b"
    # An equal-opportunity sentence starts its own segment: run on from a
    # requirements list, it took the list with it (Citi, Qualcomm, Netskope).
    r"|(?:[A-Z][\w&.,'’\-]*(?: [A-Z][\w&.,'’\-]*){0,3} (?:is|are)"
    r" (?:proud to be |committed to (?:being |implementing |providing |offering )?)?(?:an? )?equal"
    r"|All qualified applicants|Qualified applicants|We are an equal|(?i:equal (?:employment )?opportunity)|EEO\b))"
)
# The employer speaks as "we"; a sentence addressed to the candidate is about
# the role, and it ends the employer's claim however the page was laid out.
_CANDIDATE_VOICE = re.compile(
    r"^(?:you|your|you(?:'|’)(?:ll|re|ve)|the (?:ideal |right |successful )?candidate|in this role|this role)\b",
    re.IGNORECASE,
)

# Headings that open what the job gates on.
_REQUIREMENTS_HEAD = re.compile(
    r"\b(required|requirements?|must[- ]haves?|mandatory|minimum qualifications?"
    r"|basic qualifications?|qualifications?|you (?:will )?(?:must )?have"
    r"|what you(?:'|’)?ll need|what you need|what (?:we(?:'|’)?re|we are|are we) looking for"
    r"|who (?:we(?:'|’)?re|we are) looking for|who you are|what you bring|essential|eligibility"
    r"|non[- ]negotiables?|key skills|skills? required|required skills|your profile"
    r"|skills (?:and|&) (?:experience|abilities|qualifications))\b",
    re.IGNORECASE,
)
# A sentence that states its own requirement, wherever it sits.
_REQUIREMENTS_INLINE = re.compile(r"\b(required|must[- ]have|mandatory|is a must)\b", re.IGNORECASE)
# "advantage" alone is not a hint: "by taking advantage of all structured data"
# is a sentence about the company, and it made a whole posting optional.
_PREFERRED = re.compile(
    r"\b(preferred|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|a plus|desirable"
    r"|an? (?:added |definite )?advantage|advantageous|would be great|ideally)\b",
    re.IGNORECASE,
)
# Headings about the work itself. They end the section above them.
_ROLE_HEAD = re.compile(
    r"\b(responsibilities|what you(?:'|’)?ll do|what you will do|what would you do"
    r"|what you(?:'|’)?ll be doing|about (?:the|this) (?:role|job|position|opportunity|team)"
    r"|job description|job summary|position summary|overview|the role|your role|your impact"
    r"|the opportunity|day[- ]to[- ]day|duties|job title|work location)\b",
    re.IGNORECASE,
)
# Headings about the employer: who they are, what they offer, their legal lines.
# Anchored at the start of a segment: "Lead Diversity, Equity, and Inclusion
# Policy Development" and "Drive benefits realisation" are work, not headings.
_COMPANY_HEAD = re.compile(
    r"^(?:about (?!(?:the|this|our) (?:role|job|position|opportunity|team|candidate|organi[sz]ation|group"
    r"|department|business|unit|function|practice)\b|you\b)\w+"
    r"|who (?:we(?:'|’)?re|we are)\b(?! looking)|our (?:company|story|mission|values|culture|purpose)\b"
    r"|company (?:overview|description|profile)\b|why (?:join|work)\b|life at\b|what we offer\b"
    r"|what(?:'|’)?s in it for you\b"
    r"|(?:benefits|perks|compensation)\b\s*(?:[:&]|and\b|$)|equal (?:employment )?opportunit|disclaimer\b)",
    re.IGNORECASE,
)
# Bullets and dashes a flattened page leaves in front of a heading.
_LEAD = " \t•●▪◦·*-–—:|"
# An equal-opportunity sentence is the employer's, wherever it sits. It is how
# "individuals with disabilities" put a Health Care skill on 27% of
# Semiconductors postings.
_EEO = re.compile(
    r"\b(equal (?:employment )?opportunit|without regard to|reasonable accommodation"
    r"|individuals with disabilities|protected veteran|affirmative action)",
    re.IGNORECASE,
)
# The employer describing itself, wherever it sits: "Accenture is a global
# professional services company", "Zinnov is a global management consulting
# firm", "As a global leader in assurance, tax, transaction and consulting".
# The subject is a proper name, never "The"/"This"/"Your" (a sentence about the
# role), and "we are looking for / hiring" is the role's own voice.
_COMPANY_VOICE = re.compile(
    r"^(?:(?!(?:The|This|That|These|Our|Your|You|It|In|As|At|For|With)\b)[A-Z][\w&.,'’\-]*"
    r"(?: [A-Z][\w&.,'’\-]*){0,4} (?:is|are) (?:a|an|the|one of)\b"
    r"|we(?: are|(?:'|’)re)\b(?! (?:looking|hiring|seeking|searching|building a team))"
    r")[^.]{0,120}?\b(?:company|firm|leader|organi[sz]ation|provider|group|enterprise|employer"
    r"|consultancy|conglomerate|bank|network|platform|startup|brand)\b"
    r"|^as (?:a|the|one of the) (?:global|leading|world)"
    r"|\b(?:founded in|headquartered in)\b",
    re.IGNORECASE,
)
# A self-description is one sentence. A run-on segment that opens with one and
# goes on into the work ("Micron Technology is a world leader ... Python") is
# the job's text the splitter could not cut.
_VOICE_MAX = 400
# What a job asks of a person, never what an employer says of itself. Inside the
# employer's claim it means the page moved on to the job without a heading:
# "Experience Range: 11 to 15 Years Role: Java Architect Technology Stack: Java".
_JOB_SIGNAL = re.compile(
    r"\b(?:\d+\s*\+?\s*(?:-|to)?\s*\d*\s*years? (?:of )?(?:relevant |hands-on )?experience|experience (?:range|in|with)"
    r"|tech(?:nology)? stack|skills? (?:required|needed|set)|role\s*:|key skills|responsibilit)",
    re.IGNORECASE,
)
# "Requisition Id 1755790", "Job ID: R-12345", "Req #4567": an identifier, not
# text. "Requisition" was a skill on 514 of 8,699 sampled jobs, all from this.
_ID_PHRASE = re.compile(
    r"\b(?:requisition|req|job|position|posting|reference|ref)\.?\s*(?:id|no|number|code|#)\.?"
    r"\s*[:#-]?\s*[A-Za-z]*[-_]?\d[\w-]*",
    re.IGNORECASE,
)

# A heading is the first few words of a segment, or a segment that ends in ":".
_HEAD_WORDS = 5
# A heading's claim has to end somewhere. Unbounded, one "Preferred" line near
# the top made every skill in the posting `preferred`, and one "Requirements"
# line made every skill a gate — both observed on real prod JDs. An About-us
# paragraph is shorter than a requirements list, and a cap that ran long would
# take the role text that follows it, so the employer's claim is shorter.
_CLAIM_MAX: dict[_Head, int] = {"requirements": 25, "preferred": 25, "role": 25, "company": 8}


def _heading(raw: str) -> _Head | None:
    """The section a segment opens, if it is a heading.

    "Preferred qualifications" matches both the preferred and the requirements
    patterns; the weaker claim wins, or every optional block would read as a
    gate. The employer's headings come before the role's, so "Company Overview"
    is the employer's; "About the role" never matches the employer's pattern.
    """
    head = " ".join(raw.split()[:_HEAD_WORDS])
    probe = raw if raw.rstrip().endswith(":") else head
    if _PREFERRED.search(probe):
        return "preferred"
    if _REQUIREMENTS_HEAD.search(probe):
        return "requirements"
    if _COMPANY_HEAD.search(raw.lstrip(_LEAD)):
        return "company"
    if _ROLE_HEAD.search(head):
        return "role"
    return None


# An equal-opportunity phrase marks its own sentence. Far into a long segment it
# is a sentence the splitter could not see the start of, and the text before it
# is still the job's.
_EEO_REACH = 100


def _kind(raw: str, current: _Head | None) -> SectionKind:
    eeo = _EEO.search(raw)
    voice = len(raw) <= _VOICE_MAX and _COMPANY_VOICE.search(raw.lstrip(_LEAD))
    if (eeo and eeo.start() < _EEO_REACH) or current == "company" or voice:
        return "company"
    if _PREFERRED.search(raw) or current == "preferred":
        return "preferred"
    if current == "requirements" or _REQUIREMENTS_INLINE.search(raw):
        return "requirements"
    return "role"


def read_posting(description: str) -> tuple[Section, ...]:
    """The description cut into segments, each with the kind of text it is."""
    sections: list[Section] = []
    current: _Head | None = None
    claimed = 0
    for line in description.splitlines():
        if not line.strip():
            current = None
            continue
        pieces = (part for sentence in _SENTENCE_END.split(line.strip()) for part in _INLINE_HEADING.split(sentence))
        for raw in pieces:
            text = _ID_PHRASE.sub(" ", raw).strip()
            if not text:
                continue
            opened = _heading(text)
            if opened is not None:
                current, claimed = opened, 0
            elif current is not None and claimed >= _CLAIM_MAX[current]:
                current = None
            elif current == "company" and (
                _CANDIDATE_VOICE.search(text.lstrip(_LEAD)) or _JOB_SIGNAL.search(text)
            ):
                current = None
            if current is not None:
                claimed += 1
            sections.append(Section(text, _kind(text, current)))
    return tuple(sections)
