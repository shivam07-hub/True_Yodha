import test from "node:test"
import assert from "node:assert/strict"

import {
  asksProved,
  projectCoverage,
  provedPct,
} from "../components/cv/builder/match-score"

// ── MATCH1 (Shivam, 2026-11-30) ──────────────────────────────────────────────
// "Match" is the judge's number on the card and in Apply. The CV page counts the
// job's asks this CV proves: covered rows only, no content penalty, and no count
// at all before coverage lands.

test("asksProved: proved is covered; partial and missing are not", () => {
  assert.deepEqual(asksProved({ covered: 7, weak: 2, gap: 2 }), { proved: 7, total: 11 })
  assert.deepEqual(asksProved({ covered: 0, weak: 5, gap: 0 }), { proved: 0, total: 5 })
  assert.deepEqual(asksProved({ covered: 4, weak: 0, gap: 0 }), { proved: 4, total: 4 })
})

test("asksProved: null when there is nothing to count against", () => {
  assert.equal(asksProved(null), null)
  assert.equal(asksProved(undefined), null)
  assert.equal(asksProved({ covered: 0, weak: 0, gap: 0 }), null)
})

test("a partial turned covered moves the count by one", () => {
  const before = asksProved({ covered: 6, weak: 3, gap: 2 })!
  const after = asksProved({ covered: 7, weak: 2, gap: 2 })!
  assert.equal(after.proved - before.proved, 1)
  assert.equal(after.total, before.total)
})

test("a hidden CV line no longer proves its ask", () => {
  const rows = [
    { status: "covered", source: "cv", story_pointer: "Closed 14 enterprise deals." },
    { status: "covered", source: "story", story_pointer: "Led the APAC launch." },
    { status: "weak", source: "cv", story_pointer: "Ran demos." },
  ]
  assert.deepEqual(asksProved(projectCoverage(rows, new Set())), { proved: 2, total: 3 })
  assert.deepEqual(
    asksProved(projectCoverage(rows, new Set(["Closed 14 enterprise deals."]))),
    { proved: 1, total: 3 },
  )
})

test("provedPct is the meter's fill", () => {
  assert.equal(provedPct({ proved: 7, total: 11 }), 64)
  assert.equal(provedPct({ proved: 0, total: 3 }), 0)
  assert.equal(provedPct({ proved: 3, total: 3 }), 100)
})
