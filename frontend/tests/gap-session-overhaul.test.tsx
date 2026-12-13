import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import { GapSession, RewriteBody } from "../components/cv/builder/gap-session"
import type { GapPlanResponse } from "../lib/api"

const noop = () => {}

const googlePlan: GapPlanResponse = {
  job_id: "116085286932226758",
  job_title: "Data Cloud Sales Specialist",
  company: "Google",
  job_description:
    "Minimum qualifications: 7 years of experience in quota-carrying enterprise sales. Experience positioning and selling technical solutions in data management, analytics, or AI/ML.",
  host_bullet_cards: [
    {
      order: 0,
      section: "experience",
      item_index: 0,
      bullet_index: 0,
      bullet_text: "Owned the India GTM plan for South Central Europe GCC clients across India.",
      skills: [{ skill: "enterprise_sales", display_name: "Enterprise Sales" }],
      jd_excerpts: ["7 years of experience in quota-carrying enterprise sales."],
    },
  ],
  below_level_cards: [],
  absent_skills: [
    { skill: "financial_services", display_name: "Financial Services", is_primary: false, required_level: 2, ladder_max_level: 0 },
    { skill: "data_governance", display_name: "Data Governance", is_primary: false, required_level: 2, ladder_max_level: 0 },
  ],
  upgrade_offers: [],
  total_actionable: 1,
  shown: 1,
  remaining: 0,
}

test("SurfaceCard displays verbatim JD excerpt and Read full JD button, with sans-serif bullet", () => {
  const html = renderToStaticMarkup(
    <GapSession
      token="tok"
      jobId={googlePlan.job_id}
      proof={{ proved: 4, total: 10 }}
      plan={googlePlan}
      firstLanding={true}
      onApplied={noop}
      onClose={noop}
    />,
  )
  assert.match(html, /Read full JD/)
  assert.match(html, /quota-carrying/)
  assert.match(html, /<mark class="cvb-jd-mark">enterprise sales<\/mark>/i)
  assert.doesNotMatch(html, /<pre class="cvb-gs-bullet"/)
})

test("RewriteBody renders Grammarly-style red and green inline diff with legend and view tabs", () => {
  const html = renderToStaticMarkup(
    <RewriteBody
      phase="diff"
      before="Built dashboards through Azure data-pipeline optimization."
      proposed="Built dashboards through Azure data management and pipeline optimization."
      onProposedChange={noop}
      rationale="Now names Data Management"
      version={1}
      reworking={false}
      streaming={false}
      applying={false}
      errMsg={null}
      onAccept={noop}
      onDiscard={noop}
      onRetry={noop}
      onSkip={noop}
      onRefine={noop}
    />,
  )
  assert.match(html, /<del class="cvb-diff-del">data-pipeline<\/del>/)
  assert.match(html, /<ins class="cvb-diff-ins">data management and pipeline<\/ins>/)
  assert.match(html, />Removed</)
  assert.match(html, />Added</)
  assert.match(html, />Changes</)
  assert.match(html, />Final</)
})

test("RewriteBody loading state offers Cancel and Skip for now so user is never trapped", () => {
  const html = renderToStaticMarkup(
    <RewriteBody
      phase="proposing"
      before="Owned the India GTM plan."
      proposed=""
      onProposedChange={noop}
      rationale={null}
      version={0}
      reworking={false}
      streaming={true}
      applying={false}
      errMsg={null}
      onAccept={noop}
      onDiscard={noop}
      onRetry={noop}
      onSkip={noop}
      onRefine={noop}
    />,
  )
  assert.match(html, /Skip for now/)
  assert.match(html, /Cancel/)
  assert.doesNotMatch(html, /Surfacing it…/)
})

test("ClosingPanel removes duplicate surfaced tally, links to Preparation Room, and renders non-drillable skills as static pills", () => {
  const emptyDeckPlan: GapPlanResponse = {
    ...googlePlan,
    host_bullet_cards: [],
    total_actionable: 0,
    shown: 0,
  }
  const html = renderToStaticMarkup(
    <GapSession
      token="tok"
      jobId={googlePlan.job_id}
      proof={{ proved: 6, total: 10 }}
      startProved={4}
      accepted={2}
      plan={emptyDeckPlan}
      firstLanding={false}
      onApplied={noop}
      onClose={noop}
    />,
  )
  // No duplicate top live-tally badge alongside ClosingPanel's summary line
  assert.doesNotMatch(html, /cvb-gs-livetally/)
  assert.match(html, /Surfaced 2 skills on your CV/)
  assert.match(html, /Open Preparation Room/)
  assert.match(html, /\/preparations\/116085286932226758\?step=2/)
  assert.match(html, /cvb-gs-skill-pill/)
  assert.match(html, /Financial Services/)
  assert.doesNotMatch(html, /cvb-gs-row is-interactive build/)
})
