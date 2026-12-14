/**
 * Spec #66 Outcome Pyramid chapter & Reviewer subline removal:
 * - 4-rung stepped Outcome Pyramid fixed at the top of the chapter
 * - Right-to-left looping rail of all 6 outcome cards (4 named alumni + 2 cohort
 *   voices) underneath, with copy 1 hidden from assistive tech & tab order
 * - Meet your reviewer heading stands alone without the "Every paid review is
 *   read by one person" subline.
 */
import assert from "node:assert/strict"
import test from "node:test"

import { renderToStaticMarkup } from "react-dom/server"

import {
  FEATURED_OUTCOMES,
  OUTCOME_PYRAMID_TIERS,
  OUTCOME_RAIL_CARDS,
  OutcomePyramidSection,
} from "../components/public/landing/outcomes"
import { ReviewerSection } from "../components/public/landing/reviewer"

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

test("outcomes rail renders all 6 cards in a duplicated looping track with accessible clone hiding", () => {
  assert.equal(OUTCOME_RAIL_CARDS.length, 6)
  const html = renderToStaticMarkup(
    <OutcomePyramidSection action={<button type="button">Upload CV</button>} />,
  )

  assert.match(html, /class="[^"]*lp-outcomes-rail[^"]*"/)
  assert.match(html, /data-motion="running"/)
  assert.match(html, /aria-hidden="true"/)

  for (const person of FEATURED_OUTCOMES) {
    assert.ok(html.includes(escapeHtml(person.name)), `missing ${person.name}`)
    assert.ok(html.includes(escapeHtml(person.artefact)), `missing artefact for ${person.name}`)
  }

  assert.match(html, /href="https:\/\/www\.linkedin\.com\/in\/pathakayush1997"/)
  assert.match(html, /href="https:\/\/www\.linkedin\.com\/in\/adarshmohan\/"/)
  assert.match(html, /tabindex="-1"/)
  assert.doesNotMatch(html, /aria-label="Vishal Trivedi on LinkedIn"/)
  assert.doesNotMatch(html, /aria-label="Raj Kishore on LinkedIn"/)
  assert.match(html, /company career portals/)
  assert.match(html, /skill-gap and learning path/)
  assert.match(html, />Upload CV</)
})

test("Meet your reviewer renders without the 'Every paid review is read by' subline", () => {
  const html = renderToStaticMarkup(<ReviewerSection slots={null} />)
  assert.match(html, /Meet your reviewer/)
  assert.match(html, /Shivam Pathak/)
  assert.doesNotMatch(html, /Every paid review is read by/i)
})
