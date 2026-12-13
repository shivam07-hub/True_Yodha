import assert from "node:assert/strict"
import test from "node:test"

import {
  diffWords,
  extractClientExcerpts,
  hasVisibleChange,
  highlightTerms,
  splitJdParagraphs,
} from "../lib/cv/word-diff"

test("diffWords highlights inserted phrase in green without marking unchanged words", () => {
  const before = "Owned the India GTM plan for South Central Europe GCC clients."
  const after = "Owned the India enterprise sales GTM plan for South Central Europe GCC clients."
  const tokens = diffWords(before, after)

  assert.equal(tokens.filter(t => t.kind === "del").length, 0)
  const inserted = tokens.filter(t => t.kind === "ins").map(t => t.text)
  assert.deepEqual(inserted, ["enterprise sales"])
  assert.equal(tokens.map(t => t.text).join(""), after)
})

test("diffWords highlights removed words in red and replacement words in green", () => {
  const before = "Built dashboards through Azure data-pipeline optimization."
  const after = "Built dashboards through Azure data management and pipeline optimization."
  const tokens = diffWords(before, after)

  assert.deepEqual(
    tokens.filter(t => t.kind === "del").map(t => t.text),
    ["data-pipeline"],
  )
  assert.deepEqual(
    tokens.filter(t => t.kind === "ins").map(t => t.text),
    ["data management and pipeline"],
  )
})

test("hasVisibleChange returns false when before and after are equivalent", () => {
  assert.equal(hasVisibleChange("Cut costs by 20%.", "Cut costs   by 20%."), false)
  assert.equal(hasVisibleChange("Cut costs by 20%.", "Cut client costs by 20%."), true)
})

test("highlightTerms marks matching skill phrases case-insensitively", () => {
  const segs = highlightTerms(
    "7 years of experience in quota-carrying enterprise sales.",
    ["Enterprise Sales"],
  )
  assert.deepEqual(segs, [
    { text: "7 years of experience in quota-carrying ", match: false },
    { text: "enterprise sales", match: true },
    { text: ".", match: false },
  ])
})

test("splitJdParagraphs separates flattened qualification headings cleanly", () => {
  const jd =
    "Deliver against quota. Minimum qualifications: 7 years in enterprise sales. Preferred qualifications: Experience in cloud data platforms."
  const paras = splitJdParagraphs(jd)
  assert.equal(paras.length, 3)
  assert.match(paras[1], /^Minimum qualifications:/)
  assert.match(paras[2], /^Preferred qualifications:/)
})

test("extractClientExcerpts pulls verbatim sentences matching the asked skill", () => {
  const jd =
    "Minimum qualifications: 7 years of experience in quota-carrying enterprise sales. Experience selling data management solutions."
  const out = extractClientExcerpts(jd, ["Enterprise Sales"])
  assert.equal(out.length, 1)
  assert.match(out[0], /quota-carrying enterprise sales/i)
})
