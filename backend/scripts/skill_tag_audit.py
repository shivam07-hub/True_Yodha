#!/usr/bin/env python3
"""Before / after for Stage A's skill tags (#60 E). Read-only, writes a file.

    PYTHONPATH=backend python backend/scripts/skill_gate_draft.py --dump jobs.jsonl
    PYTHONPATH=backend python backend/scripts/skill_tag_audit.py --jobs jobs.jsonl \
        --before origin/main --out audit.json [--vocab draft_vocab.json]

`--vocab` measures a draft vocabulary (a proposed table edit) instead of the
committed one, so an edit can be checked before it ships.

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
import json
import os
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
from typing import Any

from app.services import skill_gate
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
_TRUTH_RULES = ("boilerplate", "ambiguous_word", "outside_gate", "generic")
BAD_LOSS = 0.70
# Run inside the ref's own `backend/app` tree, so "before" is every module of the
# rule as it stood (extraction, sections, gate, vocabulary), never a mix of an
# old file and today's neighbours.
_BEFORE_RUNNER = """
import inspect, json, sys
from concurrent.futures import ProcessPoolExecutor
from app.services.skill_extraction import extract_skills
_INDUSTRY = "industry" in inspect.signature(extract_skills).parameters

def tags(lines):
    out = []
    for line in lines:
        row = json.loads(line)
        kwargs = {"industry": row.get("industry")} if _INDUSTRY else {}
        found = extract_skills(row.get("job_title") or "", row.get("job_description") or "", **kwargs)
        out.append(sorted(s.taxonomy_key for s in found))
    return out

if __name__ == "__main__":
    lines = open(sys.argv[1], encoding="utf-8").read().splitlines()
    workers = int(sys.argv[3])
    size = max(1, len(lines) // (workers * 8))
    chunks = [lines[i:i + size] for i in range(0, len(lines), size)]
    with ProcessPoolExecutor(workers) as pool, open(sys.argv[2], "w", encoding="utf-8") as out:
        for part in pool.map(tags, chunks):
            for found in part:
                out.write(json.dumps(found) + "\\n")
"""


def _before_tags(ref: str, jobs_path: Path, workers: int) -> list[set[str]]:
    """Each job's tags under the rule as it stood at ``ref``."""
    root = Path(tempfile.mkdtemp())
    archive = subprocess.run(
        ["git", "archive", ref, "backend/app", "backend/lightcast_skills_taxonomy.json"],
        check=True, capture_output=True,
    ).stdout
    subprocess.run(["tar", "-x", "-C", str(root)], input=archive, check=True)
    env_file = Path(__file__).resolve().parents[1] / ".env"
    if env_file.exists():
        (root / "backend" / ".env").write_bytes(env_file.read_bytes())
    runner = root / "before_runner.py"
    runner.write_text(_BEFORE_RUNNER, encoding="utf-8")
    out = root / "before.jsonl"
    subprocess.run(
        [sys.executable, str(runner), str(jobs_path.resolve()), str(out), str(workers)],
        check=True, cwd=root / "backend", env={**os.environ, "PYTHONPATH": str(root / "backend")},
    )
    return [set(json.loads(line)) for line in out.read_text(encoding="utf-8").splitlines()]


def _init_worker(vocab: Path | None) -> None:
    if vocab is not None:
        skill_gate.VOCAB_FILE = vocab


def _audit_lines(rows: list[tuple[str, list[str]]]) -> dict[str, Any]:
    tally: dict[str, Any] = {
        "old_on": Counter(), "new_on": Counter(), "both_on": Counter(),
        "bad_scope": Counter(), "bad_both": Counter(), "verdicts": Counter(),
        "anchor_lost": {name: Counter() for name in ANCHORS},
        "jobs": 0, "old_total": 0, "new_total": 0,
    }
    bad_industries = dict(KNOWN_BAD)
    for line, before in rows:
        row = json.loads(line)
        title = str(row.get("job_title") or "")
        description = str(row.get("job_description") or "")
        industry = row.get("industry")
        old = set(before)
        receipts = explain_tags(title, description, industry=industry)
        new = {r.taxonomy_key for r in receipts if r.kept}
        verdict_of = {r.taxonomy_key: r.verdict for r in receipts}
        tally["verdicts"].update(r.verdict for r in receipts)
        tally["jobs"] += 1
        tally["old_total"] += len(old)
        tally["new_total"] += len(new)
        tally["old_on"].update(old)
        tally["new_on"].update(new)
        tally["both_on"].update(old & new)
        for name in (old - new) & tally["anchor_lost"].keys():
            tally["anchor_lost"][name][verdict_of.get(name, "not_found")] += 1
        for name in old & bad_industries.keys():
            if industry not in bad_industries[name]:
                tally["bad_scope"][name] += 1
                if name in new:
                    tally["bad_both"][name] += 1
    return tally


def audit(
    jobs_path: Path, before_ref: str, *, vocab: Path | None = None, workers: int = 6
) -> dict[str, Any]:
    lines = jobs_path.read_text(encoding="utf-8").splitlines()
    before = _before_tags(before_ref, jobs_path, workers)
    paired = [(line, sorted(tags)) for line, tags in zip(lines, before, strict=True)]
    size = max(1, len(paired) // (workers * 8))
    chunks = [paired[i:i + size] for i in range(0, len(paired), size)]
    with ProcessPoolExecutor(workers, initializer=_init_worker, initargs=(vocab,)) as pool:
        parts = list(pool.map(_audit_lines, chunks))
    total = parts[0]
    for part in parts[1:]:
        for key, value in part.items():
            if key == "anchor_lost":
                for name, lost in value.items():
                    total[key][name].update(lost)
            else:
                total[key] += value
    old_on, new_on, both_on = total["old_on"], total["new_on"], total["both_on"]
    bad_scope, bad_both, verdicts = total["bad_scope"], total["bad_both"], total["verdicts"]
    anchor_lost = total["anchor_lost"]
    jobs, old_total, new_total = total["jobs"], total["old_total"], total["new_total"]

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
    parser.add_argument("--vocab", type=Path, help="measure this vocabulary file instead of the committed one")
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()
    report = audit(args.jobs, args.before, vocab=args.vocab, workers=args.workers)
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
