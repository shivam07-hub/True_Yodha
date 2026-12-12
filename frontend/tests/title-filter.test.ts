import assert from "node:assert/strict"
import test from "node:test"

import { addPhrase, removePhrase, type TitleFilterDraft } from "../lib/target-role/title-filter"

const BASE: TitleFilterDraft = {
  positive: ["Partner Manager", "GTM Strategy"],
  negative: ["Software Engineer", "Intern"],
  seniority_boost: ["Senior"],
}

test("addPhrase appends a cleaned phrase and removes opposite-side collisions", () => {
  const res = addPhrase(BASE, "positive", "  Intern  ")
  assert.equal(res.changed, true)
  assert.equal(res.error, null)
  assert.deepEqual(res.next.positive, ["Partner Manager", "GTM Strategy", "Intern"])
  assert.deepEqual(res.next.negative, ["Software Engineer"])
})

test("addPhrase rejects 1-character noise and ignores case-insensitive duplicates", () => {
  const short = addPhrase(BASE, "positive", "a")
  assert.equal(short.changed, false)
  assert.ok(short.error)

  const dup = addPhrase(BASE, "positive", "partner manager")
  assert.equal(dup.changed, false)
  assert.equal(dup.error, null)
})

test("removePhrase refuses removing the last positive phrase", () => {
  const one: TitleFilterDraft = { positive: ["Partner Manager"], negative: [], seniority_boost: [] }
  const res = removePhrase(one, "positive", "Partner Manager")
  assert.equal(res.changed, false)
  assert.ok(res.error)
  assert.deepEqual(res.next.positive, ["Partner Manager"])
})

test("removePhrase removes negative and seniority phrases freely", () => {
  const res = removePhrase(BASE, "negative", "Intern")
  assert.equal(res.changed, true)
  assert.deepEqual(res.next.negative, ["Software Engineer"])
})
