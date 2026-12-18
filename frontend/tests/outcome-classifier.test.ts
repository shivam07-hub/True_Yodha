/**
 * S2 (#51) — Outcome vs size classifier and `scope-only` content check.
 *
 * Fixture table weighted heavily toward outcome lines that must NOT be flagged.
 */
import assert from "node:assert/strict"
import test from "node:test"

import type { CVStructured } from "../lib/api"
import { classify, type OutcomeClass } from "../lib/cv/outcome-classifier"
import {
  contentFindingPoints,
  runContentChecks,
} from "../components/cv/builder/content-checks"
import { buildFixes } from "../components/cv/builder/fix-model"
import { buildIssues } from "../components/cv/builder/issue-model"

const FIXTURES: readonly { line: string; expected: OutcomeClass }[] = [
  // ── Spec scope fixtures (must classify as "scope") ──────────────────────────
  { line: "Built a five-level maturity framework for EV charging platforms.", expected: "scope" },
  { line: "Single point of contact for 50+ enterprise clients.", expected: "scope" },
  { line: "Ran 70+ events for 30,000+ visitors.", expected: "scope" },
  { line: "Authored the 2030 robotics point of view.", expected: "scope" },
  // Additional scope shapes: team size, inventory total, tenure, bare quarter
  { line: "Managed a team of 14 backend engineers across two offices.", expected: "scope" },
  { line: "Maintained an inventory of 12,000 SKUs across 6 regional warehouses.", expected: "scope" },
  { line: "Drafted the Q3 2025 partner enablement playbook.", expected: "scope" },

  // ── Spec outcome fixtures (must classify as "outcome", never flagged) ───────
  { line: "Cut client costs ~20% with expense KPIs.", expected: "outcome" },
  { line: "Took revenue from ₹10L to ₹2Cr in a year.", expected: "outcome" },
  { line: "Personal target of €500K, 100% achieved.", expected: "outcome" },
  { line: "Signed $2M+ in multi-year contracts.", expected: "outcome" },
  { line: "Cut bounce rate 15% in two weeks.", expected: "outcome" },

  // ── Extra outcome lines (weighted toward NOT flagging false positives) ──────
  { line: "Reduced checkout latency from 420ms to 95ms across 12 services.", expected: "outcome" },
  { line: "Grew self-serve ARR by $1.4M across 80+ mid-market accounts.", expected: "outcome" },
  { line: "Increased 30-day retention 14 percentage points on Android.", expected: "outcome" },
  { line: "Saved 180 engineering hours per month by automating release checks.", expected: "outcome" },
  { line: "Lifted trial-to-paid conversion from 4.2% to 7.9%.", expected: "outcome" },
  { line: "Doubled weekly qualified demos per rep in two quarters.", expected: "outcome" },
  { line: "Won 6 competitive enterprise renewals worth ₹4.5Cr.", expected: "outcome" },
  { line: "Achieved 99.95% payment API uptime during peak festive traffic.", expected: "outcome" },
  { line: "Shipped a Go ingestion service handling 25,000 events/sec at p99 < 40ms.", expected: "outcome" },
  { line: "Ran 40 workshops for 600 users, growing weekly adoption 3x.", expected: "outcome" },
  { line: "Booked €850K in net-new expansion deals across 15 accounts.", expected: "outcome" },
  { line: "Exceeded annual quota by +28% across three consecutive quarters.", expected: "outcome" },

  // ── Spec numberless fixture (must classify as "none" for `unquantified`) ────
  { line: "Presented the roadmap to the CEO.", expected: "none" },
  { line: "Worked as one of the leads on the platform migration.", expected: "none" },
]

test("classify separates outcome, scope, and numberless bullets across the fixture table", () => {
  for (const { line, expected } of FIXTURES) {
    assert.equal(classify(line), expected, `expected ${expected} for: ${line}`)
  }
})

function cvWithBullets(bullets: string[]): CVStructured {
  return {
    summary: null,
    education: [],
    experience: [{ company: "Example Co", role: "PM", dates: "2023 – Present", location: "", bullets }],
    projects: [],
    skills_line: null,
    achievements: [],
    certs: [],
  }
}

test("runContentChecks raises scope-only (weight 2) with exact message and keeps unquantified separate", () => {
  const cv = cvWithBullets([
    "Single point of contact for 50+ enterprise clients.",
    "Presented the roadmap to the CEO.",
    "Cut bounce rate 15% in two weeks.",
  ])

  const findings = runContentChecks(cv)
  const scopeFindings = findings.filter(f => f.category === "scope-only")
  const unquantFindings = findings.filter(f => f.category === "unquantified")

  assert.equal(scopeFindings.length, 1)
  assert.equal(scopeFindings[0]?.bulletIndex, 0)
  assert.equal(scopeFindings[0]?.detail, "This says how big it was, not what changed.")
  assert.equal(contentFindingPoints(scopeFindings[0]!), 2)

  assert.equal(unquantFindings.length, 1)
  assert.equal(unquantFindings[0]?.bulletIndex, 1)
  assert.equal(contentFindingPoints(unquantFindings[0]!), 3)

  // Outcome line raises neither finding
  assert.equal(findings.filter(f => f.bulletIndex === 2).length, 0)

  const fixes = buildFixes(cv, findings)
  const issues = buildIssues({ cv, fixes, atsChecks: [] })
  const scopeIssue = issues.find(i => i.fix?.category === "scope-only")
  assert.ok(scopeIssue)
  assert.equal(scopeIssue.title, "This says how big it was, not what changed.")
  assert.ok(scopeIssue.brief.reasons.length > 0)
  assert.ok(scopeIssue.brief.example?.before && scopeIssue.brief.example?.after)
})
