import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

test("agent pick cards use the same Skip / Save / Share triage as the feed", () => {
  const band = read("../components/jobs/agent-picks-band.tsx")

  // The band's card IS the market JobCard; it must never grow a shape of its own.
  assert.match(band, /<JobCard\b/, "the feed's Agent Picks must render the shared JobCard")
  assert.match(band, /onSkip=/, "desktop Agent Picks must expose Skip")
  assert.doesNotMatch(
    band,
    /actions=\{\s*<CapturePill/,
    "desktop Agent Picks must not replace triage with a lone Save pill",
  )
  // One Home is one page on every screen (#73 H5): the phone renders this band.
})

test("one job, one object: the reason rides inside the card and no pill re-judges it", () => {
  const band = read("../components/jobs/agent-picks-band.tsx")
  const lede = read("../components/jobs/agent-pick-lede.tsx")

  // The reason is a slot on the card, not a note stacked above it.
  assert.match(band, /lede=\{<AgentPickLede/, "the market pick must carry its reason inside the card")

  // The ring is the judge (CONTEXT.md Match Verdict). A tier word beside it is a
  // second claim about the same thing, which is what shipped before.
  assert.doesNotMatch(band, /TIER_LABEL/, "Agent Picks must not re-label how good a pick is")

  // The tag marks the exception only: a pick nobody graded says nothing.
  assert.match(lede, /off_direction/, "the card names a pivot")
  assert.doesNotMatch(lede, /on_direction/, "an on-direction pick needs no tag — that is what the band is")
})

test("the lede carries its own stylesheet, because the phone never imports the feed card's", () => {
  const lede = read("../components/jobs/agent-pick-lede.tsx")
  const css = read("../components/jobs/agent-pick-lede.css")
  assert.match(lede, /import "\.\/agent-pick-lede\.css"/)
  assert.match(css, /\.tm-pick-lede\b/)
  // Token-only: a hardcoded colour here would be right on one surface and wrong
  // on the other.
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
})


test("a hidden job is asked why, through one component", () => {
  const shared = read("../components/jobs/skip-reasons.tsx")
  const toast = read("../components/jobs/not-interested-undo.tsx")

  // One Home is one page on every screen (#73 H5), so the phone asks through
  // the same toast. 184 of 194 skips once carried no reason.
  assert.match(toast, /<SkipReasonChips/)

  // One taxonomy, one sender: a second copy is how two surfaces start meaning
  // different things by the same chip.
  assert.match(shared, /PERSONAL_REASONS/)
  assert.match(shared, /sendPersonalFeedback/)
  assert.doesNotMatch(toast, /PERSONAL_REASONS\.map/)

  // The receipt says what the answer does, not that it was received.
  assert.match(shared, /Myro stops picking that kind of work/)
})

test("a skip made on the picks band is recorded where it happened: the market feed", () => {
  // The Ops folder that once hosted this band is a tab of One Home (#73); the
  // band now lives only in the Picked for you feed.
  const band = read("../components/jobs/agent-picks-band.tsx")
  assert.match(band, /surface="market"/)
})


test("a question stays on screen longer than a confirmation", () => {
  const feedback = read("../lib/jobs/feedback.ts")
  const feed = read("../components/market/use-job-feed.ts")
  const picks = read("../components/jobs/use-agent-pick-triage.ts")

  // One definition of "long enough to answer".
  assert.match(feedback, /export const REASON_PROMPT_MS/)
  for (const [name, source] of [["feed", feed], ["picks", picks]] as const) {
    assert.match(source, /REASON_PROMPT_MS/, `${name} must use the shared window`)
  }
  // A skip asks why; a save does not, and keeps the short reflex window.
  assert.match(picks, /setPending\(null\), SKIP_UNDO_MS\)/)
  assert.match(picks, /setPending\(null\), UNDO_MS\)/)
})


test("the band names what it stopped picking, and the way back is reachable", () => {
  const band = read("../components/jobs/agent-picks-band.tsx")

  // A rule you can only infer from what is missing is not one you can argue
  // with — and if the band hid itself when the rule emptied it, the undo would
  // be unreachable at exactly the moment it is wanted.
  assert.match(band, /passed_on/)
  assert.match(band, /if \(!picks\.length && !showPassedOn\) return null/)
  assert.match(band, /clearPassedOn/)
  assert.match(band, /Show these again/)

  // And it stops promising a hand-vetted shortlist over an empty band.
  assert.match(band, /Nothing cleared the bar this scan/)
})
