import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { gapsHref } from "../components/preparations/coverage-panel"

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8")

// ARCHITECTURE_ONE_PREP.md P6: step 1 carries the Gap Plan. One session (the
// CV builder's GapSession, the only writer of a job's draft), two doors: the
// builder's own Gaps step and a room's step 1.

test("the door names the job, the gaps session, and the requirement to focus", () => {
  assert.equal(gapsHref("35047"), "/cv?jobId=35047&gaps=1")
  const href = gapsHref("35047", "Strong SQL & dashboards")
  const params = new URLSearchParams(href.split("?")[1])
  assert.equal(params.get("jobId"), "35047")
  assert.equal(params.get("gaps"), "1")
  assert.equal(params.get("focus"), "Strong SQL & dashboards")
})

test("a requirement not covered yet gets the CV door; a covered one does not", () => {
  const panel = read("components/preparations/coverage-panel.tsx")
  assert.match(panel, /row\.status === "covered" \? null : \(/)
  assert.match(panel, /href=\{gapsHref\(jobId, row\.requirement\)\}/)
  // Banking a story still answers a gap: the two doors do different work.
  assert.match(panel, /\{row\.status === "gap" \? \([\s\S]*?Answer it/)
  // One door per row: a counter door opened the whole deck, which on a CV
  // with nothing to rewrite read "No gaps to close" under "9/13 covered".
  assert.doesNotMatch(panel, /href=\{gapsHref\(jobId\)\}/)
})

test("the builder opens its gaps session from the link, once, before Mentor", () => {
  const page = read("app/(authed)/cv/page.tsx")
  assert.match(page, /searchParams\.get\("gaps"\) === "1" \? \{ focus: searchParams\.get\("focus"\) \} : null/)
  assert.match(page, /gapsRequested=\{gapsRequested\}/)
  const landing = read("components/cv/builder/use-tailor-landing.ts")
  const effect = landing.slice(landing.indexOf("const gapsOpened"), landing.indexOf("// A gaps link owns the landing"))
  assert.match(effect, /if \(gapsFocus === undefined \|\| gapsOpened\.current \|\| !scoreKnown\) return/)
  assert.match(effect, /const scoreKnown = ready && opts\.closableGaps !== null/)
  assert.match(effect, /gapsOpened\.current = true/)
  assert.match(effect, /mentorOpened\.current = true/)
  assert.match(effect, /setFocusGap\(gapsFocus\)/)
  assert.match(effect, /setOverlay\("gaps"\)/)
  // Mentor's auto-open never races the link while it waits for the score.
  assert.match(landing, /if \(mentorOpened\.current \|\| !ready \|\| gapsFocus !== undefined\) return/)
  // No second planner: the room never calls the gap plan itself.
  assert.doesNotMatch(read("components/preparations/coverage-panel.tsx"), /gapPlan\(/)
  assert.doesNotMatch(read("components/preparations/prep-room.tsx"), /GapSession|gapPlan\(/)
})
