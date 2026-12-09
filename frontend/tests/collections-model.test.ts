import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import type { CollectionEntry, CollectionStage, JobMatch } from "../lib/api"
import { ORIGIN_LABEL, emptyCopy, orderEntries } from "../lib/collections/model"

/** The Collection Record, client side. The stage/origin/liveness/count rules are
 *  the RESOLVER's and are tested in backend/tests/test_collection_record.py —
 *  what is testable here is what is left: the hero, the order, and the words. */

function job(over: Partial<JobMatch> = {}): JobMatch {
  return {
    id: 1, job_id: "j1", title: "Analyst", company: "Acme", location: null, remote: false,
    overlap_score: 70, match_score: 70, verdict: "strong", is_strong: true, llm_rank: 1,
    llm_explanation: null, batch_week: "2026-08-31", source_url: null, matched_skills: [],
    missing_skills: [], job_description: null, grade: "A", ...over,
  } as JobMatch
}

function entry(over: Partial<CollectionEntry> = {}): CollectionEntry {
  return {
    job_id: "j1", stage: "found", origin: "myro", liveness: "live", job: job(),
    status: null, notes: null, cv_badge: null, pending_apply: false,
    saved_at: null, applied_at: null,
    needs_user: true, ...over,
  }
}

// ── order ────────────────────────────────────────────────────────────────────

test("fit orders by the printed match score, not a second local number", () => {
  const ordered = orderEntries([
    entry({ job_id: "a", job: job({ job_id: "a", match_score: 40 }) }),
    entry({ job_id: "b", job: job({ job_id: "b", match_score: 80 }) }),
  ], "fit")
  assert.deepEqual(ordered.map((e) => e.job_id), ["b", "a"])
})

test("orderEntries does not mutate its input", () => {
  const input = [
    entry({ job_id: "a", job: job({ job_id: "a", match_score: 10 }) }),
    entry({ job_id: "b", job: job({ job_id: "b", match_score: 90 }) }),
  ]
  orderEntries(input, "fit")
  assert.deepEqual(input.map((e) => e.job_id), ["a", "b"])
})

// ── the words ────────────────────────────────────────────────────────────────

test("every stage has its own empty copy, never a blanket nothing-here", () => {
  const stages: CollectionStage[] = ["found", "saved", "tailored", "applied", "closed"]
  const seen = new Set(stages.map((s) => emptyCopy(s)))
  assert.equal(seen.size, stages.length)
})

test("origin is a label for all three kinds", () => {
  assert.deepEqual(Object.keys(ORIGIN_LABEL).sort(), ["extension", "myro", "you"])
})

// ── the contract, as code ────────────────────────────────────────────────────

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

/** Source-grep contracts assert on CODE — imports and JSX — never on any
 *  mention of a name, or the comment explaining why a rule exists trips it. */
const imports = (src: string) => src.split("\n").filter((l) => /^import\b/.test(l)).join("\n")

test("neither skin re-derives the partition it is handed", () => {
  // One read, one key: the counts, the stage and the closed split are the
  // resolver's answers (CONTEXT.md → Collection Record). Both skins used to
  // compute all three, separately, off three caches that could disagree.
  for (const path of [
    "../components/market/collection-stage-list.tsx",
  ]) {
    const src = read(path)
    assert.match(imports(src), /use-collection/, path)
    assert.doesNotMatch(src, /dataKeys\.applications\(\)/, path)
    assert.doesNotMatch(src, /dataKeys\.jobs\(\)/, path)
    // The five deleted derivations cannot be imported — tsc enforces that they
    // are gone; this catches a re-implementation under the same names.
    assert.doesNotMatch(imports(src), /splitClosedApps|buildMyroFound|chipCounts|isMyroSource/, path)
  }
})

test("grade is not on the Collections face either", () => {
  // Same collision the Jobs face locked out: a letter beside the ring is a
  // second "how good". It lives in the Why panel. Assert on the IMPORT and the
  // JSX, not on the string — prose explaining the rule must not trip it.
  const row = read("../components/collections/collection-rows.tsx")
  assert.doesNotMatch(row, /^import .*GradeBadge/m)
  assert.doesNotMatch(row, /<GradeBadge/)
  // …and it IS in the panel that explains how good the role is.
  assert.match(read("../components/jobs/card-detail-rail.tsx"), /fc-rail-grade/)
})

test("closed is not a collection chip", () => {
  const hook = read("../lib/collections/use-collection.ts")
  assert.doesNotMatch(hook, /key: "closed"/)
})

/* ── the loading contract ─────────────────────────────────────────────────────
 * Caught on the first real authed run: the page painted "0 0 0 0 0" chips and
 * "Nothing has cleared the bar yet" for ~1s, then jumped to 14/75/9/22/5 with
 * the active chip moving from Found to Applied. Every one of those was a claim
 * about the user's board made before the board arrived.
 * ────────────────────────────────────────────────────────────────────────── */

test("counts and landing are null until the record lands, never a confident zero", () => {
  const hook = read("../lib/collections/use-collection.ts")
  assert.match(hook, /counts: query\.data\?\.stages \?\? null/)
  assert.match(hook, /landing: query\.data\?\.landing \?\? null/)
  // The old fallbacks. A 0 is an answer and `found` is a choice; neither is
  // true before the request resolves.
  assert.doesNotMatch(hook, /EMPTY_COUNTS/)
  assert.doesNotMatch(hook, /landing:.*\?\? "found"/)
})

test("isEmpty is a verdict about the data, never the absence of it", () => {
  const hook = read("../lib/collections/use-collection.ts")
  assert.match(hook, /isEmpty: query\.data !== undefined && entries\.length === 0/)
  // Keyed on the DATA, so a 60s background refetch keeps rendering the record
  // instead of blanking the surface to a skeleton.
  assert.match(hook, /isLoading: query\.data === undefined/)
})

test("the stage list branches on isLoading before any empty state can speak", () => {
  for (const path of [
    "../components/market/collection-stage-list.tsx",
  ]) {
    const src = read(path)
    const loadingAt = src.indexOf("collection.isLoading")
    const emptyAt = src.indexOf("emptyCopy(stage)")
    assert.ok(loadingAt > -1, `${path} must have a loading branch`)
    assert.ok(emptyAt > -1, `${path} must still have its empty copy`)
    assert.ok(loadingAt < emptyAt, `${path} must test isLoading BEFORE rendering a verdict`)
  }
})

test("a zero match score is no fit, not a zero fit", () => {
  // `match_score` is 0 on every job the brain never evaluated. Unguarded it
  // paints a "0" ring, read as "0% match": all 22 applied cards of a real
  // board. One Home's card is the one renderer on every screen (#73 H5).
  assert.match(
    read("../components/collections/collection-rows.tsx"),
    /fit: job\.match_score > 0 \? job\.match_score : null/,
  )
})

