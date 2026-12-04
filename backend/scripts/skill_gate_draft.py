#!/usr/bin/env python3
"""Draft the skill gate's vocabulary from the live corpus (#60). Read-only.

    PYTHONPATH=backend python backend/scripts/skill_gate_draft.py --dump jobs.jsonl
    PYTHONPATH=backend python backend/scripts/skill_gate_draft.py --jobs jobs.jsonl --out draft.json

`--dump` pages every live job (title, description, industry) to a local file;
nothing is written to the database. The draft reads that file and measures:

- **ordinary_words** — single-word bare forms ("Transformation" for
  Transformation (Genetics)) that job posts write in lowercase ≥25% of the time.
  Proper nouns sit at 0-10% (Python 2%, Java 1%); ordinary English at 50-93%.
- **generic** — skills named by ≥1% of jobs at a near-equal rate in every role
  function (highest function share ÷ lowest ≤ 12): Communication, Leadership.
- **prevalence** — the share of live jobs naming each skill (≥0.05%), the
  tie-break between two skills with the same evidence.
- **industries / functions** — per row, the share of jobs that name a specific
  skill of each L1 domain with strong evidence (in the title, under the
  requirements, or twice). A domain at ≥ `--allow` is allowed.

Every row also allows office tools, business and IT skills; a cell that crosses
the share only through boilerplate (an EEO line naming "disabilities") is
struck; an industry with too few jobs borrows its parents' rows. Soft skills are
not gated by domain at all — the generic rule governs them.

The output is a DRAFT. The industry and function rows gate nothing until
Shivam approves them; `--vocab` writes the copy the gate reads,
`app/services/skill_gate_vocab.json`.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

from app.services import role_function, skill_gate
from app.services.skill_extraction import _gather, _segments, _term_index
from app.services.taxonomy_loader import get_all_skills

_LOWER_SHARE = 0.25
_MIN_OCCURRENCES = 5
_GENERIC_DF = 0.01
_GENERIC_RATIO = 12.0
_FUNCTION_MIN_JOBS = 300
_PREVALENCE_FLOOR = 0.0005

# Domains every industry may carry: office tools (Excel is "Administration"),
# business and IT skills are named by every kind of employer.
_UNIVERSAL = ("Administration", "Business", "Information Technology")
# Cells that cross the share only through boilerplate, not through the work.
_EEO = "EEO boilerplate: 'individuals with disabilities'"
_BOILERPLATE: dict[tuple[str, str], str] = {
    **{
        (industry, "Health Care"): _EEO
        for industry in (
            "Semiconductors", "Technology", "Aerospace & Defense", "Cybersecurity",
            "Data Center Infrastructure", "Automotive Technology", "Engineering & Technology",
        )
    },
    ("Consumer Goods", "Property and Real Estate"): "one company's About-us: its real-estate business",
    ("Consumer Goods", "Agriculture, Horticulture, and Landscaping"): "one company's About-us: its agri business",
}
_FUNCTION_BOILERPLATE: dict[tuple[str, str], str] = {
    ("IT & Infrastructure", "Health Care"): _EEO + "; 'Triage' here is incident triage",
    ("Manufacturing", "Health Care"): _EEO,
    ("General Management", "Health Care"): _EEO,
    ("IT & Infrastructure", "Environment"): "'risk mitigation' read as environmental mitigation",
}
# Industries with too few jobs to read a row from borrow their parents' rows.
_SMALL_ROW = 150
_PARENTS: dict[str, tuple[str, ...]] = {
    "Logistics Technology": ("Shipping & Logistics", "Technology"),
    "Media & Technology": ("Media & Entertainment", "Technology"),
    "Hospitality Technology": ("Technology",),
    "Travel Technology": ("Technology",),
    "Retail Technology": ("Retail", "Technology"),
    "HR Technology": ("Technology",),
    "Developer Tools": ("Technology",),
    "Energy Technology": ("Energy", "Technology"),
    "Commodities & Trading": ("BFSI",),
    "Consumer Health": ("Pharmaceutical", "Consumer Goods"),
    "Agri Inputs": ("Consumer Goods", "Industrial & Agriculture"),
    "Industrial Distribution": ("Industrial", "Shipping & Logistics"),
    "FMCG": ("Consumer Goods",),
    "AI": ("Technology",),
    "Media & Entertainment": ("Technology",),
    "Real Estate": ("Engineering & Infrastructure",),
    "Industrial & Technology": ("Engineering & Industrial", "Technology"),
    "Industrial": ("Engineering & Industrial",),
}
# A role function added after Shivam approved the table (2026-12-04) takes the
# row its titles were counted in when he approved it, until he approves its own:
# designer titles were Product Management's then.
_FUNCTION_INHERITS: dict[str, str] = {"Design & Creative": "Product Management"}
# What a row's own name says it hires for, where its few jobs cannot show it.
_NAMED: dict[str, tuple[str, ...]] = {
    "Shipping & Logistics": ("Transportation, Supply Chain, and Logistics", "Finance", "Sales", "Customer and Client Support"),
    "Real Estate": ("Property and Real Estate", "Architecture and Construction", "Sales", "Finance"),
    "Media & Entertainment": ("Media and Communications", "Marketing and Public Relations", "Performing Arts, Sports, and Recreation", "Design"),
    "Hospitality Technology": ("Hospitality and Food Services",),
    "Travel Technology": ("Hospitality and Food Services", "Transportation, Supply Chain, and Logistics"),
    "HR Technology": ("Human Resources",),
    "Healthcare Technology": ("Health Care",),
}


def _dump(path: Path) -> int:
    from dotenv import load_dotenv
    from supabase import create_client

    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
    written, last = 0, ""
    with open(path, "w", encoding="utf-8") as out:
        while True:
            rows = (
                db.table("jobs")
                .select("job_id,job_title,job_description,industry,role_domain,company_name")
                .eq("is_active", True)
                .gt("job_id", last)
                .order("job_id")
                .limit(500)
                .execute()
            ).data or []
            if not rows:
                return written
            last = str(rows[-1]["job_id"])
            for row in rows:
                out.write(json.dumps(row) + "\n")
                written += 1


def _bare_forms() -> dict[str, str]:
    forms: dict[str, str] = {}
    for entries in _term_index().values():
        for skill, _full, bare in entries:
            if bare and " " not in bare:
                forms[skill.name] = bare
    return forms


def draft(jobs_path: Path, allow: float) -> dict[str, Any]:
    bare_forms = _bare_forms()
    by_first: dict[str, list[str]] = defaultdict(list)
    for name, bare in bare_forms.items():
        by_first[bare.lower()].append(name)
    lower_uses: Counter[str] = Counter()
    capital_uses: Counter[str] = Counter()

    jobs: list[dict[str, Any]] = []
    with open(jobs_path, encoding="utf-8") as handle:
        for line in handle:
            row = json.loads(line)
            segments = _segments(str(row.get("job_title") or ""), str(row.get("job_description") or ""))
            for segment in segments:
                for word in {piece.strip(".-") for piece in segment.prepared.split(" ")}:
                    for name in by_first.get(word.lower(), ()):
                        if word == bare_forms[name]:
                            capital_uses[name] += 1
                        elif word == bare_forms[name].lower():
                            lower_uses[name] += 1
            hits = _gather(segments) if segments else []
            jobs.append(
                {
                    "industry": row.get("industry") or "unknown",
                    "function": role_function.for_title(str(row.get("job_title") or "")),
                    "hits": [
                        (
                            h.candidate.taxonomy_key,
                            h.candidate.l1_domain,
                            h.candidate.matched_as,
                            h.candidate.in_title or h.candidate.zone == "must_have" or h.candidate.count >= 2,
                        )
                        for h in hits
                        if not h.candidate.boilerplate
                    ],
                }
            )

    ordinary = sorted(
        name
        for name in bare_forms
        if lower_uses[name] + capital_uses[name] >= _MIN_OCCURRENCES
        and lower_uses[name] / (lower_uses[name] + capital_uses[name]) >= _LOWER_SHARE
    )
    ordinary_set = set(ordinary)

    def _names(job: dict[str, Any]) -> set[str]:
        return {name for name, _l1, how, _strong in job["hits"] if not (how == "bare" and name in ordinary_set)}

    per_function: Counter[str] = Counter(job["function"] or "-" for job in jobs)
    named_in: dict[str, Counter[str]] = defaultdict(Counter)
    df: Counter[str] = Counter()
    for job in jobs:
        for name in _names(job):
            df[name] += 1
            named_in[name][job["function"] or "-"] += 1
    big = [f for f in role_function.FUNCTIONS if per_function[f] >= _FUNCTION_MIN_JOBS]
    generic: list[str] = []
    for name, count in df.items():
        if count < _GENERIC_DF * len(jobs):
            continue
        shares = [named_in[name][f] / per_function[f] for f in big]
        if min(shares) > 0 and max(shares) / min(shares) <= _GENERIC_RATIO:
            generic.append(name)
    domain = {skill.name: skill.l1_domain for skill in get_all_skills()}
    generic_set = set(generic) | {n for n, l1 in domain.items() if l1 == skill_gate.GENERIC_DOMAIN}

    def _table(key: str) -> tuple[dict[str, dict[str, float]], dict[str, int]]:
        named: dict[str, Counter[str]] = defaultdict(Counter)
        totals: Counter[str] = Counter()
        for job in jobs:
            row = job[key]
            if not row or row == "unknown":
                continue
            totals[row] += 1
            domains = {
                l1
                for name, l1, how, strong in job["hits"]
                if strong and name not in generic_set and not (how == "bare" and name in ordinary_set)
            }
            for l1 in domains:
                named[row][l1] += 1
        shares = {
            row: {l1: round(n / totals[row], 4) for l1, n in sorted(named[row].items(), key=lambda kv: -kv[1])}
            for row in sorted(totals, key=lambda r: -totals[r])
        }
        return shares, dict(totals)

    industries, industry_jobs = _table("industry")
    functions, function_jobs = _table("function")

    return {
        **propose(industries, industry_jobs, functions, allow),
        "generic": sorted(generic),
        "prevalence": {
            name: round(count / len(jobs), 5)
            for name, count in sorted(df.items())
            if count / len(jobs) >= _PREVALENCE_FLOOR
        },
        "ordinary_words": ordinary,
        "_shares": {"industries": industries, "functions": functions},
        "_rows": {"industries": industry_jobs, "functions": function_jobs},
        "_jobs": len(jobs),
    }


def _allowed(
    shares: dict[str, dict[str, float]], allow: float, struck: dict[tuple[str, str], str]
) -> dict[str, set[str]]:
    rows = {row: {l1 for l1, share in cells.items() if share >= allow} | set(_UNIVERSAL) for row, cells in shares.items()}
    for row, l1 in struck:
        rows.get(row, set()).discard(l1)
    return rows


def propose(
    industries: dict[str, dict[str, float]],
    industry_jobs: dict[str, int],
    functions: dict[str, dict[str, float]],
    allow: float,
) -> dict[str, Any]:
    """The two tables, from the measured shares and the rules in this file."""
    by_industry = _allowed(industries, allow, _BOILERPLATE)
    for row, parents in _PARENTS.items():
        if industry_jobs.get(row, 0) < _SMALL_ROW:
            by_industry[row] = by_industry.get(row, set()).union(*(by_industry.get(p, set()) for p in parents))
    for row, named in _NAMED.items():
        by_industry[row] = by_industry.get(row, set()) | set(named)
    for row, l1 in _BOILERPLATE:
        by_industry.get(row, set()).discard(l1)
    by_function = _allowed(functions, allow, _FUNCTION_BOILERPLATE)
    for row, parent in _FUNCTION_INHERITS.items():
        by_function[row] = set(by_function.get(parent, set()))
    soft = skill_gate.GENERIC_DOMAIN
    return {
        "industries": {row: sorted(domains - {soft}) for row, domains in by_industry.items()},
        "functions": {row: sorted(domains - {soft}) for row, domains in by_function.items()},
        "_boilerplate": {
            "industries": {f"{row}|{l1}": why for (row, l1), why in _BOILERPLATE.items()},
            "functions": {f"{row}|{l1}": why for (row, l1), why in _FUNCTION_BOILERPLATE.items()},
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dump", type=Path, help="page every live job to this JSONL file, then stop")
    parser.add_argument("--jobs", type=Path, help="JSONL of live jobs from --dump")
    parser.add_argument("--out", type=Path, help="write the draft vocabulary here")
    parser.add_argument("--vocab", type=Path, help="also write the vocabulary file the gate reads")
    parser.add_argument("--from-draft", type=Path, help="re-propose the tables from a saved draft's shares")
    parser.add_argument("--allow", type=float, default=0.05, help="share of a row's jobs that allows a domain")
    args = parser.parse_args()
    if args.dump:
        print(f"{_dump(args.dump)} live jobs written to {args.dump}")
        return 0
    if not args.out or not (args.jobs or args.from_draft):
        parser.error("--out and one of --jobs / --from-draft are required unless --dump")
    if args.from_draft:
        result = json.loads(args.from_draft.read_text(encoding="utf-8"))
        result.update(
            propose(result["_shares"]["industries"], result["_rows"]["industries"], result["_shares"]["functions"], args.allow)
        )
    else:
        result = draft(args.jobs, args.allow)
    args.out.write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    if args.vocab:
        vocab = {key: value for key, value in result.items() if not key.startswith("_")}
        args.vocab.write_text(json.dumps(vocab, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(
        f"{result['_jobs']} jobs · {len(result['ordinary_words'])} ordinary words · "
        f"{len(result['generic'])} generic skills · draft at {args.out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
