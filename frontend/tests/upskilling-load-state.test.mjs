import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const read = (...parts) => readFileSync(join(__dirname, "..", ...parts), "utf8")
// The graded-set kit a Preparation room's step 2 runs (ONE_PREP P2; the
// /practice page that also ran it retired in P7).
const setResultSource = read("components", "skills", "upskilling", "set-result.ts")
const resultsSource = read("components", "skills", "upskilling", "results.tsx")
const levelPracticeSource = read("components", "preparations", "level-practice.tsx")

test("results keep every level open for practice", () => {
  assert.doesNotMatch(resultsSource, /stays locked until/)
  assert.match(resultsSource, /Levels stay available for practice/)
})

test("graded results render source-backed correct and distractor rationales", () => {
  assert.match(setResultSource, /rationales: r\?\.rationales/)
  assert.match(levelPracticeSource, /resultOf\(set, res, answers, elapsedSeconds\)/)
  assert.match(resultsSource, /it\.rationales\.correct/)
  assert.match(resultsSource, /it\.rationales\?\.distractors/)
})
