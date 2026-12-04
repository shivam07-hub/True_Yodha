import test from "node:test"
import assert from "node:assert/strict"

import { HOME_TABS, homeHref, homeTabForStage, parseHomeTab } from "../lib/collections/home-tabs"

test("the ribbon follows the person's progress, picks first (#73)", () => {
  assert.deepEqual(HOME_TABS.map((t) => t.label), ["Picked for you", "Saved", "Tailored", "Applied"])
})

test("an unknown or missing tab is the open feed, never a guess at a stage", () => {
  assert.equal(parseHomeTab(null), "picked")
  assert.equal(parseHomeTab("found"), "picked")
  assert.equal(parseHomeTab("heatmap"), "picked")
  assert.equal(parseHomeTab("saved"), "saved")
  assert.equal(parseHomeTab("applied"), "applied")
})

test("Myro's picks and closed listings open the feed; the person's stages open their tab", () => {
  assert.equal(homeTabForStage("found"), "picked")
  assert.equal(homeTabForStage("closed"), "picked")
  assert.equal(homeTabForStage("saved"), "saved")
  assert.equal(homeTabForStage("tailored"), "tailored")
  assert.equal(homeTabForStage("applied"), "applied")
})

test("old /collections links land on a real tab of /market", () => {
  assert.equal(homeHref("picked"), "/market")
  assert.equal(homeHref("saved"), "/market?tab=saved")
  assert.equal(homeHref("tailored", "4314128009"), "/market?tab=tailored&jobId=4314128009")
  // The feed has no job list to open a job in, so a job id is not carried there.
  assert.equal(homeHref("picked", "4314128009"), "/market")
})
