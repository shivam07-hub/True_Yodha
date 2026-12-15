/**
 * Operator Distribution Tracker — Competitions tab:
 * Verifies through the component interface (ADR-0028 Rule 1) that tracked
 * competitor teardowns (starting with SeekWise #story), real-asset vs. Myro
 * comparisons, and the 3 archived Nano Banana UI showcase concepts render
 * cleanly without source-grep file reads.
 */
import assert from "node:assert/strict"
import test from "node:test"

import { renderToStaticMarkup } from "react-dom/server"

import {
  COMPETITOR_ENTRIES,
  GrowthCompetitions,
  SHOWCASE_BUNDLE_DIR,
  SHOWCASE_CONCEPTS,
} from "../components/growth/growth-competitions"

test("GrowthCompetitions renders SeekWise teardown, Myro moat comparison, and 3 saved UI concepts", () => {
  assert.ok(COMPETITOR_ENTRIES.length >= 1)
  assert.equal(SHOWCASE_CONCEPTS.length, 3)

  const html = renderToStaticMarkup(<GrowthCompetitions />)

  assert.match(html, /SeekWise \(Novi \+ WiseGuides\)/)
  assert.match(html, /href="https:\/\/www\.seekwise\.si\/#story"/)
  assert.match(html, /64,990\+ live verified MNC jobs/)
  assert.match(html, /Two Lenses/)
  assert.match(html, /Spec #66 L10–L12/)
  assert.ok(html.includes(SHOWCASE_BUNDLE_DIR))

  for (const concept of SHOWCASE_CONCEPTS) {
    assert.ok(html.includes(concept.assetFile), `missing render asset ${concept.assetFile}`)
  }
})
