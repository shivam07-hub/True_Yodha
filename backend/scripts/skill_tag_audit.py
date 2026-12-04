#!/usr/bin/env python3
"""Before / after for Stage A's skill tags (#60 E). Read-only, writes a file.

    PYTHONPATH=backend python backend/scripts/skill_gate_draft.py --dump jobs.jsonl
    PYTHONPATH=backend python backend/scripts/skill_tag_audit.py --jobs jobs.jsonl \
        --before origin/main --out audit.json

"Before" is the extractor exactly as it stands at a git ref, loaded from that
ref's source; "after" is the working tree. Both read the same jobs, so every
difference is the rule. Nothing touches the database.

Pass or fail is two invariants (spec §4 E):

- **anchors lose ≤3% to the rules that judge a tag true** (ordinary word,
  outside the job's domains, generic): a rule that kills Python is wrong;
- **known-bad lose ≥70%** of their jobs.

An anchor can also move past the 12-per-zone cap when the job names more
skills with stronger evidence ("Java" ×11 outranks "JavaScript" ×1). That is
ranking, not truth, and the report counts it separately.

Exits 1 when either fails.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path
from types import ModuleType
from typing import Any

from app.services.skill_extraction import explain_tags

ANCHORS = (
    "Python (Programming Language)",
    "Java (Programming Language)",
    "SQL (Programming Language)",
    "Microsoft Excel",
    "JavaScript (Programming Language)",
    "Amazon Web Services",
)
# (skill, industries where it is legitimately expected). A known-bad tag is
# counted only on jobs outside those industries.
KNOWN_BAD: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Transformation (Genetics)", ("Pharmaceutical", "Healthcare Technology", "Consumer Health")),
    ("Tracking (Commercial Airline Flight)", ()),
    ("Scheme (Programming Language)", ()),
    ("International (SEO Software)", ()),
    ("Automotive Manufacturing", ("Automotive", "Automotive Technology")),
)
ANCHOR_RULE_LOSS = 0.03
_TRUTH_RULES = ("ambiguous_word", "outside_gate", "generic")
BAD_LOSS = 0.70
_SOURCE = "backend/app/services/skill_extraction.py"


def _load_before(ref: str) -> ModuleType:
    source = subprocess.run(
        ["git", "show", f"{ref}:{_SOURCE}"], check=True, capture_output=True, text=True
    ).stdout
    path = Path(tempfile.mkdtemp()) / "skill_extraction_before.py"
    path.write_text(source, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("skill_extraction_before", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    # A dataclass resolves its annotations through its module's entry here.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def audit(jobs_path: Path, before: ModuleType) -> dict[str, Any]:
    old_on: Counter[str] = Counter()
    new_on: Counter[str] = Counter()
    both_on: Counter[str] = Counter()
    bad_scope: Counter[str] = Counter()
    bad_both: Counter[str] = Counter()
    verdicts: Counter[str] = Counter()
    anchor_lost: dict[str, Counter[str]] = {name: Counter() for name in ANCHORS}
    jobs = old_total = new_total = 0
    bad_industries = dict(KNOWN_BAD)
    with open(jobs_path, encoding="utf-8") as handle:
        for line in handle:
            row = json.loads(line)
            title = str(row.get("job_title") or "")
            description = str(row.get("job_description") or "")
            industry = row.get("industry")
            old = {s.taxonomy_key for s in before.extract_skills(title, description)}
            receipts = explain_tags(title, description, industry=industry)
            new = {r.taxonomy_key for r in receipts if r.kept}
            verdict_of = {r.taxonomy_key: r.verdict for r in receipts}
            verdicts.update(r.verdict for r in receipts)
            jobs += 1
            old_total += len(old)
            new_total += len(new)
            old_on.update(old)
            new_on.update(new)
            both_on.update(old & new)
            for name in (old - new) & anchor_lost.keys():
                anchor_lost[name][verdict_of.get(name, "not_found")] += 1
            for name in old & bad_industries.keys():
                if industry not in bad_industries[name]:
                    bad_scope[name] += 1
                    if name in new:
                        bad_both[name] += 1

    anchors = {
        name: {
            "before": old_on[name],
            "kept": both_on[name],
            "share": round(both_on[name] / old_on[name], 4) if old_on[name] else None,
            "lost": dict(anchor_lost[name]),
            "lost_to_rules": round(
                sum(anchor_lost[name][v] for v in _TRUTH_RULES) / old_on[name], 4
            ) if old_on[name] else None,
        }
        for name in ANCHORS
    }
    known_bad = {
        name: {"before": bad_scope[name], "still_on": bad_both[name], "lost": round(1 - bad_both[name] / bad_scope[name], 4) if bad_scope[name] else None}
        for name, _industries in KNOWN_BAD
    }
    removed = Counter({name: old_on[name] - both_on[name] for name in old_on})
    added = Counter({name: new_on[name] - both_on[name] for name in new_on})
    passed = all(a["lost_to_rules"] is None or a["lost_to_rules"] <= ANCHOR_RULE_LOSS for a in anchors.values()) and all(
        b["lost"] is None or b["lost"] >= BAD_LOSS for b in known_bad.values()
    )
    return {
        "jobs": jobs,
        "tags_before": old_total,
        "tags_after": new_total,
        "verdicts": dict(verdicts),
        "anchors": anchors,
        "known_bad": known_bad,
        "most_removed": removed.most_common(60),
        "most_added": added.most_common(60),
        "passed": passed,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--jobs", type=Path, required=True, help="JSONL from skill_gate_draft.py --dump")
    parser.add_argument("--before", default="origin/main", help="git ref holding the 'before' extractor")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = audit(args.jobs, _load_before(args.before))
    args.out.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    print(f"{report['jobs']} jobs · tags {report['tags_before']} → {report['tags_after']}")
    for name, row in report["anchors"].items():
        print(f"  anchor  kept {row['share']!s:>6} · lost to rules {row['lost_to_rules']!s:>6}  {name} ({row['before']} before) {row['lost']}")
    for name, row in report["known_bad"].items():
        print(f"  bad     {row['lost']!s:>6}  {name} ({row['before']} before)")
    print("PASS" if report["passed"] else "FAIL")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
