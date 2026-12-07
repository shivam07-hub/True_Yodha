import test from "node:test"
import assert from "node:assert/strict"

import { isFlagged, topPicks } from "../lib/jobs/top-picks"
import { plainSkill } from "../lib/jobs/skill-name"

const job = (company: string | null, tier: string | null = "high_confidence") => ({
  company_name: company,
  legitimacy_tier: tier,
})

test("picks hold no flagged posting and one job per company (#73 H4)", () => {
  const list = [job("Zscaler"), job("Zscaler"), job("Google", "caution"), job("Zinnov"), job("Brillio"), job("Acme")]
  const { jobs, rankedCount } = topPicks(list, 5)
  assert.equal(rankedCount, 3)
  assert.deepEqual(jobs.slice(0, 3).map((j) => j.company_name), ["Zscaler", "Zinnov", "Brillio"])
  // Nothing is hidden: the demoted ones lead the browse part, the rest follows.
  assert.deepEqual(jobs.slice(3).map((j) => j.company_name), ["Zscaler", "Google", "Acme"])
})

test("company names match however they are spaced or cased", () => {
  const { rankedCount } = topPicks([job(" Zscaler "), job("zscaler")], 2)
  assert.equal(rankedCount, 1)
})

test("a check-details posting is flagged; a trusted one is not", () => {
  assert.equal(isFlagged(job("A", "caution")), true)
  assert.equal(isFlagged(job("A", "suspicious")), true)
  assert.equal(isFlagged(job("A", "high_confidence")), false)
  assert.equal(isFlagged(job("A", null)), false)
})

test("skills read as people say them; the full name is kept when the bracket is all there is", () => {
  assert.equal(plainSkill("Python (Programming Language)"), "Python")
  assert.equal(plainSkill("SQL (Programming Language)"), "SQL")
  assert.equal(plainSkill("Private Equity"), "Private Equity")
  assert.equal(plainSkill("(Genetics)"), "(Genetics)")
})

test("the card face shows one verdict: warning, else ring, else count, and no tick at zero", async () => {
  const { readFileSync } = await import("node:fs")
  const card = readFileSync(new URL("../components/jobs/feed-card.tsx", import.meta.url), "utf8")
  assert.match(card, /const showCount = !!data\.skillCount && !ringFit && !flagged/)
  assert.match(card, /const hasFit = \(fit != null \|\| data\.fit != null\) && !flagged/)
  assert.match(card, /data\.skillCount\.matched > 0 \? <Check8 \/> : null/)
  const css = readFileSync(new URL("../components/jobs/feed-card.css", import.meta.url), "utf8")
  // Amber is a warning: never a missing skill, never a verdict.
  const gap = css.slice(css.indexOf(".fc-chip.is-gap {"), css.indexOf("}", css.indexOf(".fc-chip.is-gap {")))
  assert.doesNotMatch(gap, /warning/)
  assert.doesNotMatch(css, /\.fc-verdict-worth_it \{ color: var\(--tm-warning/)
})
