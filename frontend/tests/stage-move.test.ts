import test from "node:test"
import assert from "node:assert/strict"

import type { JobFeedItem } from "../lib/api"
import { railJobFromFeedItem } from "../lib/jobs/card-view"
import { STAGE_MOVE, cardStage, prepRoomHref, tailorHref } from "../lib/jobs/stage-move"

test("one main button per stage, the same on every tab (#73 H2)", () => {
  assert.equal(STAGE_MOVE[cardStage(undefined)], "tailor")
  assert.equal(STAGE_MOVE[cardStage("found")], "tailor")
  assert.equal(STAGE_MOVE[cardStage("saved")], "tailor")
  assert.equal(STAGE_MOVE[cardStage("tailored")], "apply")
  assert.equal(STAGE_MOVE[cardStage("applied")], "prep")
  assert.equal(STAGE_MOVE[cardStage("closed")], "more")
})

test("Myro's own picks are new to the person until they claim one", () => {
  assert.equal(cardStage("found"), "new")
  assert.equal(cardStage(null), "new")
})

test("the buttons go to the job's own editor and its own prep room", () => {
  assert.equal(tailorHref("ext_1 2"), "/cv?jobId=ext_1%202")
  assert.equal(prepRoomHref("4314128009"), "/preparations/4314128009")
})

test("a feed card's rail counts skills the way its face does, and borrows only the why", () => {
  const feed: JobFeedItem = {
    job_id: "j1", job_title: "Engagement Manager", company_name: "Zinnov", job_description: "full text",
    is_active: true, skills: ["Private Equity", "Due Diligence", "Python"], matched_skills: ["private equity"],
    matched_skill_count: 1, target_role_match: 1,
  }
  // The matches row's own skill lists are not read: the face counts the feed row.
  const rail = railJobFromFeedItem(feed, { summary: "Strong PE fit", strengths: ["PE deals"] })
  assert.deepEqual(rail.matched_skills, ["Private Equity"])
  assert.deepEqual(rail.missing_skills, ["Due Diligence", "Python"])
  assert.equal(rail.summary, "Strong PE fit")
  assert.equal(rail.job_description, "full text")
})
