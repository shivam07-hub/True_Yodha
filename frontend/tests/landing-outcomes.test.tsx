/**
 * Spec #66 Outcome Pyramid chapter: top-down funnel from Selected in target
 * roles -> Applied on MNC portals -> Job-tailored CVs -> Base CV benchmark,
 * backed by real alumni profiles, verified CV artefacts, and LinkedIn links.
 */
import assert from "node:assert/strict"
import test from "node:test"

import { renderToStaticMarkup } from "react-dom/server"

import {
  FEATURED_OUTCOMES,
  OUTCOME_PYRAMID_TIERS,
  OutcomePyramidSection,
} from "../components/public/landing/outcomes"

const escapeHtml = (s: string) => s.replaceAll("&", "&amp;")

test("pyramid tiers step down from selection at the apex to base CV rework", () => {
  assert.equal(OUTCOME_PYRAMID_TIERS.length, 4)
  assert.match(OUTCOME_PYRAMID_TIERS[0].stage, /Selected/i)
  assert.match(OUTCOME_PYRAMID_TIERS[3].stage, /Base CV/i)

  const html = renderToStaticMarkup(<OutcomePyramidSection />)
  const apexIdx = html.indexOf(escapeHtml(OUTCOME_PYRAMID_TIERS[0].stage))
  const baseIdx = html.indexOf(escapeHtml(OUTCOME_PYRAMID_TIERS[3].stage))
  assert.ok(apexIdx !== -1 && baseIdx !== -1 && apexIdx < baseIdx)
})

test("featured alumni render verified artefacts and LinkedIn links only when a profile URL is known", () => {
  const html = renderToStaticMarkup(<OutcomePyramidSection />)

  for (const person of FEATURED_OUTCOMES) {
    assert.ok(html.includes(escapeHtml(person.name)), `missing ${person.name}`)
    assert.ok(html.includes(escapeHtml(person.artefact)), `missing artefact for ${person.name}`)
  }

  assert.match(html, /href="https:\/\/www\.linkedin\.com\/in\/pathakayush1997"/)
  assert.match(html, /href="https:\/\/www\.linkedin\.com\/in\/adarshmohan\/"/)
  assert.doesNotMatch(html, /aria-label="Vishal Trivedi on LinkedIn"/)
  assert.doesNotMatch(html, /aria-label="Raj Kishore on LinkedIn"/)
})

test("consented cohort takeaways close the base of the pyramid", () => {
  const html = renderToStaticMarkup(<OutcomePyramidSection action={<button type="button">Upload CV</button>} />)
  assert.match(html, /company career portals/)
  assert.match(html, /skill-gap and learning path/)
  assert.match(html, />Upload CV</)
})
