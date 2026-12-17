"""cv_claims — the facts behind a CV line that only its owner can settle.

A CV line says "securing $2M+ multi-year proposals". Was it signed? Was the
€500K+ target the person's own or the team's? Did they build the bot or help
build it? Were they selected for the UK team or moved? A tailoring model cannot
know, so it guesses both ways: one draft (2026-12-18) upgraded a $100K business
case "pitched" to a deal "won across 60+ countries", while the person's own CV
undersold a deal they had in fact signed and a move they were selected for.

So Myro asks, once per claim, one tap each, and keeps the answer:

  detect  — deterministic patterns over the CV's lines → the questions not yet
            answered (a deal figure, a target figure, a thing built, a team move).
  record  — an answer lands in the career profile under `claims`, keyed by kind,
            subject and employer, so rewording the line never re-asks it.
  digest  — the confirmed facts, written as the verbs the weave may use.
  upgrades— the words a rewrite may not add unless a confirmed fact allows them
            ("signed", "won", "selected"…): the structural floor under the digest.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from app.services.cv_rewrite import plain_text

MAX_QUESTIONS = 4

# ── the four claims ───────────────────────────────────────────────────────────


@dataclass(frozen=True)
class ClaimOption:
    id: str
    label: str
    #: The sentence the weave reads when this option is the answer.
    fact: str
    #: Words a rewrite may add to this employer's lines once this is the answer.
    allows: tuple[str, ...] = ()


@dataclass(frozen=True)
class ClaimKind:
    question: str
    options: tuple[ClaimOption, ...]


KINDS: dict[str, ClaimKind] = {
    "deal": ClaimKind("What happened to {subject}?", (
        ClaimOption("signed_drove", "Signed — I drove it",
                    "{subject} was signed and they drove it: \"negotiated and signed\" is true.",
                    ("signed", "contract", "closed", "won")),
        ClaimOption("signed_team", "Signed — I was on the team",
                    "{subject} was signed; they were on the pursuit team, not its lead.",
                    ("signed", "contract", "closed", "won")),
        ClaimOption("won", "Won, not signed yet",
                    "{subject} was won but is not signed yet: \"won\" is true, \"signed\" is not.",
                    ("won",)),
        ClaimOption("proposal", "Still a proposal",
                    "{subject} is a proposal they shaped; it was not won or signed.",
                    ()),
    )),
    "target": ClaimKind("Whose {subject} target was it?", (
        ClaimOption("own", "My own target",
                    "{subject} was their own personal target.",
                    ("own target", "personal target", "quota")),
        ClaimOption("team_led", "My team's — I led it",
                    "{subject} was their team's target, and they led the team against it.",
                    ()),
        ClaimOption("team", "My team's — I contributed",
                    "{subject} was their team's target; they contributed to it.",
                    ()),
    )),
    "built": ClaimKind("Who built {subject}?", (
        ClaimOption("solo", "I built it",
                    "They built {subject} themselves.",
                    ("single-handedly",)),
        ClaimOption("led", "I led the team",
                    "They led the team that built {subject}.",
                    ()),
        ClaimOption("team", "I was part of the team",
                    "{subject} was a team build they were part of: write \"co-built\" or \"co-designed\".",
                    ()),
    )),
    "move": ClaimKind("How did you join the {subject}?", (
        ClaimOption("selected", "I was selected",
                    "They were selected for the {subject}.",
                    ("selected", "picked")),
        ClaimOption("asked", "I asked to move",
                    "They moved to the {subject} at their own request; never \"selected\" or \"promoted\".",
                    ()),
        ClaimOption("reorg", "A team change",
                    "They moved to the {subject} in a team change; never \"selected\" or \"promoted\".",
                    ()),
    )),
}

# ── detection ────────────────────────────────────────────────────────────────

_MONEY = r"[₹$€£]\s?\d[\d,.]*\s?(?:K|M|Mn|Bn|B|L|Cr|lakh|crore)?\+?"
_TARGET_RE = re.compile(
    rf"({_MONEY})[^.;]{{0,40}}?\b(?:(?:revenue |sales )?(?:targets?|quotas?)|revenue plans?)\b", re.IGNORECASE,
)
_DEAL_WORD = re.compile(
    r"\b(?:proposals?|pitch(?:ed|es)?|bids?|deals?|contracts?|won|signed|closed|secured|sold|RFPs?)\b",
    re.IGNORECASE,
)
_MONEY_RE = re.compile(_MONEY)
_BUILT_RE = re.compile(
    r"^(?:Co-?built|Co-?designed|Co-?developed|Built|Designed|Developed|Launched|Created|Engineered|Architected)\s+"
    # The thing built follows the verb directly: "Developed the GTM strategy for
    # … platforms" is a strategy, not a platform, so no preposition may intervene.
    r"(?:the |a |an )?((?:(?!(?:for|of|to|with|in|on|across|by|and)\b)[\w&-]+\s+){0,5}"
    r"(?i:platforms?|bots?|agents?|tools?|frameworks?|dashboards?|apps?|products?|engines?|models?))\b",
)
_MOVE_RE = re.compile(
    r"\b(?:[Mm]oved|[Tt]ransferred|[Jj]oined|[Ss]elected for)\s+(?:to\s+)?(?:the\s+)?"
    r"((?:[A-Z][\w&-]*\s+){1,4}team)\b",
)


@dataclass
class ClaimQuestion:
    key: str
    kind: str
    subject: str
    company: str
    line: str
    question: str
    options: list[dict[str, str]] = field(default_factory=list)


def claim_key(kind: str, subject: str, company: str) -> str:
    """Stable across rewording: the kind, the figure or thing, and the employer."""
    norm = " ".join(f"{kind}|{subject}|{company}".lower().split())
    return hashlib.sha1(norm.encode("utf-8")).hexdigest()[:16]


def _found(line: str) -> list[tuple[str, str]]:
    """(kind, subject) claims in one line, strongest first."""
    text = plain_text(line).strip()
    out: list[tuple[str, str]] = []
    target = _TARGET_RE.search(text)
    if target:
        out.append(("target", target.group(1).strip()))
    deal_at = [m.start() for m in _DEAL_WORD.finditer(text)]
    figures = [
        m for m in _MONEY_RE.finditer(text)
        if not target or m.group(0).strip() != target.group(1).strip()
    ]
    if deal_at and figures:
        # The figure the deal word is about is the one nearest it: "$2M feature
        # into a $20M book of RFP responses" is a question about the $20M.
        nearest = min(figures, key=lambda m: min(abs(m.start() - at) for at in deal_at))
        out.append(("deal", nearest.group(0).strip()))
    built = _BUILT_RE.search(text)
    if built:
        out.append(("built", built.group(1).strip()))
    move = _MOVE_RE.search(text)
    if move:
        out.append(("move", " ".join(move.group(1).split()[:-1]) + " team"))
    return out


def _blocks(cv_structured: dict | None) -> list[tuple[str, list[str]]]:
    """(employer, lines) per experience role and project, in CV order."""
    out = []
    for role in (cv_structured or {}).get("experience") or []:
        out.append((str(role.get("company") or "").strip(), [str(b) for b in role.get("bullets") or [] if b]))
    for proj in (cv_structured or {}).get("projects") or []:
        out.append((str(proj.get("name") or "").strip(), [str(b) for b in proj.get("bullets") or [] if b]))
    return out


def _all(cv_structured: dict | None) -> list[ClaimQuestion]:
    """Every claim on the CV, once each, in CV order (current role first)."""
    seen: set[str] = set()
    out: list[ClaimQuestion] = []
    for company, lines in _blocks(cv_structured):
        for line in lines:
            for kind, subject in _found(line):
                key = claim_key(kind, subject, company)
                if key in seen:
                    continue
                seen.add(key)
                spec = KINDS[kind]
                out.append(ClaimQuestion(
                    key=key, kind=kind, subject=subject, company=company, line=plain_text(line),
                    question=spec.question.format(subject=subject),
                    options=[{"id": o.id, "label": o.label} for o in spec.options],
                ))
    return out


def detect(cv_structured: dict | None, answered: dict[str, Any] | None = None) -> list[ClaimQuestion]:
    """The claims on this CV nobody has settled yet, current role first, capped:
    the interview is a door, not a toll."""
    answered = answered or {}
    return [q for q in _all(cv_structured) if q.key not in answered][:MAX_QUESTIONS]


def find(cv_structured: dict | None, key: str) -> ClaimQuestion | None:
    """The claim this CV makes under `key` — the server's own reading, so an
    answer can only settle a claim the CV actually makes."""
    return next((q for q in _all(cv_structured) if q.key == key), None)


# ── record ───────────────────────────────────────────────────────────────────

def record(claims: dict[str, Any] | None, question: ClaimQuestion, answer: str) -> dict[str, Any]:
    """`claims` with this answer added; an answer outside the kind's options is refused."""
    if answer not in {o.id for o in KINDS[question.kind].options}:
        raise ValueError(f"no answer {answer!r} for claim kind {question.kind!r}")
    return {
        **(claims or {}),
        question.key: {
            "kind": question.kind, "subject": question.subject, "company": question.company,
            "line": question.line[:600], "answer": answer,
            "at": datetime.now(timezone.utc).isoformat(),
        },
    }


# ── what the weave reads ─────────────────────────────────────────────────────

def _option(fact: dict[str, Any]) -> ClaimOption | None:
    spec = KINDS.get(str(fact.get("kind") or ""))
    return next((o for o in spec.options if o.id == fact.get("answer")), None) if spec else None


def digest(claims: dict[str, Any] | None) -> str:
    """The confirmed facts as lines the weave prompt reads, by employer."""
    lines = []
    for fact in (claims or {}).values():
        option = _option(fact)
        if option:
            where = f" ({fact.get('company')})" if fact.get("company") else ""
            lines.append(f"- {option.fact.format(subject=fact.get('subject', ''))}{where}")
    return "\n".join(lines)


def allowed_words(claims: dict[str, Any] | None, company: str | None = None) -> str:
    """The upgrade words confirmed facts allow — for one employer, or for all when
    `company` is None (the CV-wide summary)."""
    words: list[str] = []
    for fact in (claims or {}).values():
        option = _option(fact)
        if option and (company is None or _same(fact.get("company"), company)):
            words.extend(option.allows)
    return " ".join(words)


def _same(a: Any, b: Any) -> bool:
    return " ".join(str(a or "").lower().split()) == " ".join(str(b or "").lower().split())


# Words that turn a pitched, shaped or team claim into a stronger one.
_UPGRADES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("signed", re.compile(r"\bsign(?:ed|ing)\b", re.IGNORECASE)),
    ("contract", re.compile(r"\bcontracts?\b", re.IGNORECASE)),
    ("closed", re.compile(r"\bclosed\b", re.IGNORECASE)),
    ("won", re.compile(r"\bwon\b", re.IGNORECASE)),
    ("selected", re.compile(r"\bselected\b", re.IGNORECASE)),
    ("picked", re.compile(r"\b(?:hand-?)?picked\b", re.IGNORECASE)),
    ("promoted", re.compile(r"\bpromoted\b", re.IGNORECASE)),
    ("quota", re.compile(r"\bquotas?\b", re.IGNORECASE)),
    ("own target", re.compile(r"\b(?:own|personal) (?:revenue |sales )?target\b", re.IGNORECASE)),
    ("single-handedly", re.compile(r"\bsingle-?handedly\b|\bsolely\b", re.IGNORECASE)),
)


def upgrades(source: str, rewrite: str, allowed: str = "") -> list[str]:
    """Claim words in `rewrite` that `source` never states and no confirmed fact
    allows: "securing $2M+ proposals" → "signed $2M+ contracts" is two."""
    src, new = plain_text(source), plain_text(rewrite)
    return [
        word for word, pattern in _UPGRADES
        if pattern.search(new) and not pattern.search(src) and word not in allowed
    ]
