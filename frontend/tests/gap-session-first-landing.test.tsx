/**
 * R2: the first gap deck is short, the match meter stays hidden until an
 * Accept, and an empty first deck hands the person the weave offer.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { renderToStaticMarkup } from "react-dom/server"

import { GapSession } from "../components/cv/builder/gap-session"
import type { GapPlanResponse } from "../lib/api"

const noop = () => {}

function plan(opts: {
  latent?: string[]
  shallow?: string[]
  absent?: string[]
}): GapPlanResponse {
  const latent = opts.latent ?? []
  const shallow = opts.shallow ?? []
  const absent = opts.absent ?? []
  return {
    job_id: "job-1",
    job_title: "Analyst",
    company: "Acme",
    host_bullet_cards: latent.map((name, i) => ({
      order: 10 + i,
      section: "experience",
      item_index: 0,
      bullet_index: i,
      bullet_text: `Showed ${name} on a live account.`,
      skills: [{ skill: name.toLowerCase(), display_name: name }],
    })),
    below_level_cards: shallow.map((name) => ({
      order: 0,
      skill: name.toLowerCase(),
      display_name: name,
      current_level: 2,
      required_level: 4,
      surface_to: 3,
      is_primary: false,
      host: {
        section: "experience",
        item_index: 0,
        bullet_index: 9,
        bullet_text: `Touched ${name} once.`,
      },
      ladder_max_level: 0,
    })),
    absent_skills: absent.map((name) => ({
      skill: name.toLowerCase(),
      display_name: name,
      is_primary: true,
      required_level: 3,
      ladder_max_level: 0,
    })),
    upgrade_offers: [],
    total_actionable: latent.length + shallow.length,
    shown: latent.length + shallow.length,
    remaining: 0,
  }
}

function ticks(html: string): number {
  return html.match(/cvb-gs-tick(?: |")/g)?.length ?? 0
}

function session(props: {
  plan: GapPlanResponse
  firstLanding: boolean
  proved?: number
  startProved?: number
  accepted?: number
  focusRequirement?: string
  onNothingToWalk?: () => void
}) {
  return renderToStaticMarkup(
    <GapSession
      token="tok"
      jobId="job-1"
      proof={{ proved: props.proved ?? 3, total: 11 }}
      startProved={props.startProved}
      plan={props.plan}
      firstLanding={props.firstLanding}
      accepted={props.accepted ?? 0}
      focusRequirement={props.focusRequirement}
      onApplied={noop}
      onClose={noop}
      onNothingToWalk={"onNothingToWalk" in props ? props.onNothingToWalk : noop}
    />,
  )
}

const mixed = plan({ latent: ["SQL", "Python", "Tableau"], shallow: ["Excel"] })

test("a first landing walks at most three cards, latent first, with no meter", () => {
  const html = session({ plan: mixed, firstLanding: true })
  assert.equal(ticks(html), 3)
  assert.match(html, /SQL/)
  assert.doesNotMatch(html, /Excel/)
  assert.doesNotMatch(html, /cvb-gs-meter/)
  assert.doesNotMatch(html, /asks proved/)
})

test("the meter appears after one accept and stays off the first card", () => {
  const before = session({ plan: mixed, firstLanding: true, accepted: 0 })
  const after = session({ plan: mixed, firstLanding: true, accepted: 1, proved: 4 })
  assert.doesNotMatch(before, /cvb-gs-meter/)
  assert.match(after, /cvb-gs-meter/)
  assert.match(after, /4 of 11 asks proved/)
  assert.equal(ticks(after), 3)
})

test("a later visit to the same job walks the full deck", () => {
  const html = session({ plan: mixed, firstLanding: false })
  assert.equal(ticks(html), 4)
  assert.match(html, /Excel/)
  assert.match(html, /cvb-gs-meter/)
})

test("a first landing with nothing to walk hands off once and skips the closing panel", async () => {
  let calls = 0
  const html = session({
    plan: plan({ absent: ["Kubernetes"] }),
    firstLanding: true,
    onNothingToWalk: () => { calls += 1 },
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 1)
  assert.doesNotMatch(html, /cvb-gs-closing/)
  assert.doesNotMatch(html, /Build these in practice/)
  assert.doesNotMatch(html, /No gaps to close/)
})

test("a later visit with an empty deck keeps the closing panel", async () => {
  let calls = 0
  const html = session({
    plan: plan({ absent: ["Kubernetes"] }),
    firstLanding: false,
    proved: 7,
    startProved: 0,
    onNothingToWalk: () => { calls += 1 },
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 0)
  assert.match(html, /cvb-gs-closing/)
  assert.match(html, /Kubernetes/)
})

test("the climb stays hidden when nothing was surfaced", () => {
  const html = session({
    plan: plan({ absent: ["Kubernetes"] }),
    firstLanding: false,
    proved: 7,
    startProved: 0,
    accepted: 0,
  })
  assert.match(html, /cvb-gs-closing/)
  assert.doesNotMatch(html, /cvb-gs-climb/)
  assert.doesNotMatch(html, /asks proved, this session/)
})

// A Skills-map row is a CV gap first. Practice is the step after the CV, not
// instead of it: Sterlite's "Take qualified leads through proposals,
// negotiation and signed contracts" opened "Build these in practice ·
// Negotiation" on a CV holding $2M+ of signed contracts (2026-11-27).
test("a clicked gap with no CV line to rewrite goes to Mentor, not to practice", async () => {
  let calls = 0
  const html = session({
    plan: plan({ latent: ["SQL"], absent: ["Negotiation"] }),
    firstLanding: false,
    focusRequirement: "Take qualified leads through proposals, negotiation and signed contracts",
    onNothingToWalk: () => { calls += 1 },
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 1)
  assert.doesNotMatch(html, /Build these in practice/)
})

test("a clicked gap with a CV line opens that line, and Mentor is not called", async () => {
  let calls = 0
  const html = session({
    plan: plan({ latent: ["Negotiation"], absent: ["Kubernetes"] }),
    firstLanding: false,
    focusRequirement: "Negotiation with enterprise clients",
    onNothingToWalk: () => { calls += 1 },
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 0)
  assert.match(html, /Showed Negotiation on a live account/)
  assert.doesNotMatch(html, /Build these in practice/)
})

// A finished weave has no door: its review closes itself when every line is
// decided, so a room's "Put it on your CV" on Mindtickle's ABM row opened
// nothing at all (2026-11-28). With nothing to hand to, the row walks the deck.
test("a clicked gap with no CV line and no open weave walks the deck instead", () => {
  const html = session({
    plan: plan({ latent: ["SQL"], absent: ["Negotiation"] }),
    firstLanding: false,
    focusRequirement: "Take qualified leads through proposals, negotiation and signed contracts",
    onNothingToWalk: undefined,
  })
  assert.match(html, /Showed SQL on a live account/)
  assert.doesNotMatch(html, /cvb-gs-closing/)
})

test("an empty deck with no open weave keeps the closing panel", () => {
  const html = session({
    plan: plan({ absent: ["Kubernetes"] }),
    firstLanding: true,
    focusRequirement: "Run Kubernetes clusters",
    onNothingToWalk: undefined,
  })
  assert.match(html, /cvb-gs-closing/)
})

test("an asked row with nothing on the CV never reads as covered", () => {
  const html = session({
    plan: plan({}),
    firstLanding: false,
    focusRequirement: "Understand Account-Based Marketing strategies and tools",
    onNothingToWalk: undefined,
  })
  assert.match(html, /Nothing on your CV says this yet/)
  assert.doesNotMatch(html, /your CV already speaks this role/)
})

test("the builder offers the weave as a hand-off only while it has something to show", () => {
  const hook = readFileSync(new URL("../components/cv/builder/use-tailor-landing.ts", import.meta.url), "utf8")
  assert.match(hook, /const weaveOpens = weaveGet\.isSuccess && !\(facts\.proposal === "current" && facts\.acceptComplete\)/)
  assert.match(hook, /openWeave: weaveOpens \? \(\) => \{/)
})
