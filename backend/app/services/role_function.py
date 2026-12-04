"""Role Function — what kind of work a job title names. The one reader.

Myro read a title twice, with two lists of words: Stage A's skill gate (#60)
asked which of 15 functions a title names, and the Career Band fallback
(`job_eligibility`) asked which of four bands, with its own regexes. A title one
list misread the other could read right, and a fix landed in one place only.
Now every reader asks this module, and a Career Band is the band of the
function (`job_eligibility.band_for_function`).

The vocabulary is `jobs.role_domain`'s 15 names, so the two can be compared,
plus the two the four-band reader knew that role_domain has no name for:
Design & Creative and Policy & Social Impact. `role_domain` is not the source:
the enrichment model writes it after Stage A runs, and it is missing on 25% of
live jobs. Where it and this reader differ is a disagreement to flag, not to
average.
"""

from __future__ import annotations

import re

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
    # Before Product Management: "Product Designer" is a designer.
    ("Design & Creative", _words(
        r"(?:ux|ui|product|graphic|visual|brand|motion|content|creative|interaction|service)\s+"
        r"(?:designer|design|writer|artist|illustrator)|ux|ui|designer|design lead|illustrator|animator"
        r"|art director|copywriter|user experience|user research(?:er)?")),
    ("Product Management", _words(
        r"product (?:manager|owner|lead|management|head|director|analyst)")),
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
    ("Policy & Social Impact", _words(
        r"public policy|policy (?:analyst|associate|advisor|adviser|research(?:er)?|lead|manager|officer)"
        r"|public affairs|government (?:relations|affairs)|social impact|community (?:manager|development"
        r"|engagement)|education|teacher|programme? officer|csr|ngo")),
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


def for_title(title: str) -> str | None:
    """The role function a job title names, or None when the title names none
    ("Senior Officer", "Team Member")."""
    text = (title or "").replace("_", " ")
    for name, pattern in _FUNCTION_RULES:
        if pattern.search(text):
            return name
    return None
