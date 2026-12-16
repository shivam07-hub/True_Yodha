/** UX-03: the Profile tab never shows a raw float in "points to <next tier>". */
import assert from "node:assert/strict"
import test from "node:test"

import { pointsToNextTier } from "../lib/score-tiers"

test("rounds the gap to one decimal", () => {
  assert.equal(pointsToNextTier(12.8), "7.2 points to Emerging")
  assert.equal(pointsToNextTier(32.3), "7.7 points to Developing")
})

test("keeps whole numbers whole and says 'point' for one", () => {
  assert.equal(pointsToNextTier(0), "20 points to Emerging")
  assert.equal(pointsToNextTier(19), "1 point to Emerging")
})

test("never says 0 points while the next tier is still ahead", () => {
  assert.equal(pointsToNextTier(19.96), "0.1 points to Emerging")
})

test("says nothing at the top tier", () => {
  assert.equal(pointsToNextTier(85), null)
})
