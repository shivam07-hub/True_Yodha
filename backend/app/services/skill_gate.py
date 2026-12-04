"""Which skills a job may carry — a controlled vocabulary per job (#60).

Stage A used to match every job against all 35,108 taxonomy skills with no idea
what kind of job it was reading, so a consulting posting came back tagged with a
genetics skill and an SEO tool. This module answers three questions about a hit
before it may become a tag, each from data rather than a hand-kept list:

1. **Is the bare word a proper noun?** "Python" stands for Python (Programming
   Language); "Transformation" does not stand for Transformation (Genetics).
   ``ordinary_words`` lists the single-word bare forms job posts write in
   lowercase ≥25% of the time — ordinary English, whatever the capital letter
   at the start of a sentence says.
2. **Does this job hire from that domain?** A job may carry skills from the
   Lightcast L1 domains its industry hires for, plus those its role function
   hires for (Shivam, 2026-12-04). Industry alone is wrong — a bank hires
   engineers — so the function, read from the title, brings Python to BFSI.
3. **Is the skill generic?** A soft skill ("Leadership", "Curiosity") or one
   every function names at a near-equal rate ("Communication") is not evidence
   of what THIS job needs unless the job puts it in its title or requirements.

The vocabulary file is generated from the live corpus by
``backend/scripts/skill_gate_draft.py``; the industry and function rows are
approved by Shivam before they gate anything.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

VOCAB_FILE = Path(__file__).with_name("skill_gate_vocab.json")

Zone = Literal["must_have", "preferred", "mentioned"]


def _words(pattern: str) -> re.Pattern[str]:
    return re.compile(rf"(?<![a-z0-9])(?:{pattern})(?![a-z0-9])", re.IGNORECASE)


# Role function from the job title, in `jobs.role_domain`'s vocabulary so the two
# can be compared. Not `role_domain` itself: the enrichment model writes it AFTER
# Stage A runs, and it is missing on 25% of live jobs. First match wins, so the
# narrow functions come first: "Data Engineer" is Data & Analytics before it is
# Software Engineering, "Risk Analyst" is Risk before it is anything else.
_FUNCTION_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Legal & Compliance", _words(
        r"legal|counsel|lawyer|attorney|paralegal|litigation|company secretary|contracts? manager")),
    ("Risk & Compliance", _words(
        r"risk|compliance|audit(?:or|ing)?|regulatory|governance|grc|aml|kyc|fraud|controls?"
        r"|underwrit(?:er|ing)|sox|fcrm|fsrm|investigat(?:or|ions?)")),
    ("HR & People", _words(
        r"hr|hrbp|human resources?|talent|recruit(?:er|ing|ment)?|people (?:partner|operations|ops)"
        r"|payroll|l&d|learning (?:and|&) development")),
    ("Data & Analytics", _words(
        r"data|analytics|business intelligence|bi|power bi|tableau|statistic(?:s|ian)|machine learning"
        r"|ml|mlops|ai|artificial intelligence|llm|genai|gen ai|nlp|computer vision|decision science|insights?")),
    ("Product Management", _words(
        r"product (?:manager|owner|lead|management|head|director|analyst)|ux|ui|designer|design lead"
        r"|user experience|user research(?:er)?")),
    ("Manufacturing", _words(
        r"mechanical|electrical|electronics?|civil|manufacturing|production|plant|maintenance"
        r"|process engineer|hardware|vlsi|asic|soc design|rtl|verification|physical design|dft|analog"
        r"|layout|silicon|chip|packaging|tooling|cad|cae|technician|welding|assembly"
        r"|quality (?:engineer|control|assurance|inspector)|qa/qc|qc|hse|ehs|safety officer"
        r"|instrumentation|piping|structural|automotive|vehicle|powertrain|r&d engineer"
        r"|design engineer|test engineer|validation engineer")),
    ("IT & Infrastructure", _words(
        r"devops|devsecops|sre|site reliability|cloud|infrastructure|infra|network(?:ing)?"
        r"|systems? administrator|sysadmin|administrator|admin|database administrator|dba|security"
        r"|cyber ?security|soc|it support|service desk|help ?desk|desktop support|technical support"
        r"|servicenow|sap basis|aws|azure|gcp|linux|windows|vmware|storage|platform engineer"
        r"|it (?:manager|analyst|specialist|operations|lead)|iam|identity")),
    ("Software Engineering", _words(
        r"software|developer|programmer|sde|sdet|full[- ]?stack|front[- ]?end|back[- ]?end|java|python"
        r"|\.net|dotnet|react|angular|node(?:\.js)?|ios|android|mobile|web|embedded|firmware|qa|tester"
        r"|test automation|automation (?:engineer|tester)|salesforce|sap|abap|oracle|mainframe|cobol"
        r"|golang|scala|c\+\+|architect(?:ure)?|test (?:lead|manager|analyst)"
        r"|application (?:engineer|developer|support)|apps? (?:engineer|developer)|engineer(?:ing)?")),
    ("Supply Chain", _words(
        r"supply chain|procurement|purchas(?:e|ing)|sourcing|logistics|warehouse|inventory|buyer|vendor"
        r"|materials? (?:manager|planner)|demand planner|supply planner|planner|fleet|shipping|freight"
        r"|import|export|scm")),
    ("Research & Science", _words(
        r"research(?:er)?|scientist|chemist|biologist|lab|laboratory|clinical|r&d|pharmacovigilance"
        r"|medical|formulation|scientific|phd")),
    # A sales title names its product line too: "Relationship Manager - Housing
    # Finance - Sales" is a sales job, so the selling words outrank "finance".
    ("Sales & Marketing", _words(
        r"sales|business development|bd|bdm|bde|account (?:executive|manager|director)|key account"
        r"|relationship (?:manager|officer|executive)|rm|acquisition|pre[- ]?sales|telesales"
        r"|tele ?caller|territory|branch (?:manager|head|banking)|teller|loan officer|mortgage")),
    ("Finance", _words(
        r"finance|financial|accountant|accounting|accounts?|tax(?:ation)?|treasury|controller|fp&a"
        r"|credit|collections?|recovery|investment|equity|portfolio|actuar(?:y|ial)|valuation|billing"
        r"|payables?|receivables?|record to report|r2r|p2p|o2c|banking operations|cash management"
        r"|loan (?:processing|operations)|cfo|chartered accountant|order to cash|procure to pay"
        r"|reconciliation")),
    ("Strategy & Consulting", _words(
        r"consultant|consulting|strategy|strategist|advisory|advisor|transformation|engagement manager"
        r"|business analyst|management trainee")),
    ("Sales & Marketing", _words(
        r"marketing|brand|growth|seo|sem|content|communications?|pr|public relations|social media"
        r"|partnerships?|channel|merchandis(?:er|ing)|advertising|media|events?|customer success"
        r"|alliances?")),
    ("Operations", _words(
        r"operations?|ops|customer (?:service|support|care|experience)|contact cent(?:re|er)"
        r"|call cent(?:re|er)|back office|process (?:associate|executive|specialist|lead|manager)"
        r"|service delivery|office (?:manager|administrator)|executive assistant|coordinator")),
    ("General Management", _words(
        r"general manager|director|head|vp|vice president|chief|ceo|coo|managing director"
        r"|country manager|business head|president|project manager|program(?:me)? manager|pmo"
        r"|scrum master|agile coach|delivery manager")),
)

FUNCTIONS: tuple[str, ...] = tuple(dict.fromkeys(name for name, _pattern in _FUNCTION_RULES))

# The industry and function rows gate nothing until Shivam approves them
# (2026-12-04). The day he does is recorded here; until then the tables ride in
# the vocabulary file for review and `allowed_l1` answers "no gate".
TABLE_APPROVED_ON: str | None = None

# Shivam, 2026-12-04: "otherwise, it needs to appear in title and requirements".
# "either" keeps a generic skill named in the title OR under the requirements;
# "both" needs the two together.
GENERIC_NEEDS: Literal["either", "both"] = "either"


def function_for_title(title: str) -> str | None:
    """The role function a job title names, or None when the title names none
    ("Senior Officer", "Team Member")."""
    text = (title or "").replace("_", " ")
    for name, pattern in _FUNCTION_RULES:
        if pattern.search(text):
            return name
    return None


@lru_cache(maxsize=1)
def _vocab() -> dict[str, object]:
    with open(VOCAB_FILE, encoding="utf-8") as handle:
        loaded: dict[str, object] = json.load(handle)
    return loaded


@lru_cache(maxsize=1)
def _industry_l1() -> dict[str, frozenset[str]]:
    rows = _vocab()["industries"]
    assert isinstance(rows, dict)
    return {name: frozenset(domains) for name, domains in rows.items()}


@lru_cache(maxsize=1)
def _function_l1() -> dict[str, frozenset[str]]:
    rows = _vocab()["functions"]
    assert isinstance(rows, dict)
    return {name: frozenset(domains) for name, domains in rows.items()}


@lru_cache(maxsize=1)
def _generic() -> frozenset[str]:
    names = _vocab()["generic"]
    assert isinstance(names, list)
    return frozenset(names)


@lru_cache(maxsize=1)
def _ordinary_words() -> frozenset[str]:
    names = _vocab()["ordinary_words"]
    assert isinstance(names, list)
    return frozenset(names)


@lru_cache(maxsize=1)
def _prevalence() -> dict[str, float]:
    shares = _vocab()["prevalence"]
    assert isinstance(shares, dict)
    return {name: float(share) for name, share in shares.items()}


def prevalence(taxonomy_key: str) -> float:
    """Share of live jobs that name this skill (0 below 0.05%). Among skills
    with the same evidence, the one more jobs ask for is the one more CVs carry."""
    return _prevalence().get(taxonomy_key, 0.0)


def allowed_l1(industry: str | None, function: str | None) -> frozenset[str] | None:
    """The L1 domains a job may carry specific skills from, or None for no gate.

    The union of what the industry hires for and what the function hires for.
    An industry the table does not know (including the literal "unknown") adds
    nothing; when neither side is known there is no basis for a gate.
    """
    if TABLE_APPROVED_ON is None:
        return None
    from_industry = _industry_l1().get(industry or "")
    from_function = _function_l1().get(function or "")
    if from_industry is None and from_function is None:
        return None
    return (from_industry or frozenset()) | (from_function or frozenset())


# Lightcast's own home for soft skills: Leadership, Curiosity, Accountability,
# Planning, Problem Solving. Every skill in it is generic by construction.
GENERIC_DOMAIN = "Physical and Inherent Abilities"


def is_generic(taxonomy_key: str, l1_domain: str) -> bool:
    """A soft skill (Lightcast's inherent-abilities domain) or one the corpus
    shows every role function naming at a near-equal rate (Communication)."""
    return l1_domain == GENERIC_DOMAIN or taxonomy_key in _generic()


def generic_earned(*, in_title: bool, zone: Zone) -> bool:
    """Whether a generic skill has the evidence to stand beside specific ones."""
    in_requirements = zone == "must_have"
    if GENERIC_NEEDS == "both":
        return in_title and in_requirements
    return in_title or in_requirements


def bare_form_allowed(taxonomy_key: str) -> bool:
    """False when the skill's bare word is ordinary English in job posts."""
    return taxonomy_key not in _ordinary_words()
