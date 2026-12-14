import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import { GapSession, RewriteBody } from "../components/cv/builder/gap-session"
import { TailorInterview } from "../components/cv/builder/tailor-interview"
import { WeaveReview } from "../components/cv/builder/weave-review"
import type { GapPlanResponse, WeaveQuestion } from "../lib/api"
import type { WeaveStep } from "../lib/cv/weave-steps"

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

test("RewriteBody renders Grammarly-style red and green inline diff with one Edit toggle and <=3-button footer", () => {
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
      onBack={noop}
      onAccept={noop}
      onDiscard={noop}
      onRetry={noop}
      onSkip={noop}
      onRefine={noop}
    />,
  )
  assert.match(html, /<del class="cvb-diff-del">data-pipeline<\/del>/)
  assert.match(html, /<ins class="cvb-diff-ins">data management and pipeline<\/ins>/)
  // Design over words: no redundant legend pills, no Changes/Final tab bar, no verbose refine label, no 4th Discard button
  assert.doesNotMatch(html, />Removed</)
  assert.doesNotMatch(html, />Added</)
  assert.doesNotMatch(html, />Changes</)
  assert.doesNotMatch(html, />Final</)
  assert.doesNotMatch(html, /Want to tweak it\?/)
  assert.doesNotMatch(html, />Discard</)
  assert.match(html, /Edit/)
  assert.match(html, /Back/)
  assert.match(html, />Skip</)
  assert.match(html, /Accept &amp; next/)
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

test("TailorInterview pre-selects Recommended options, offers Read full JD, and uses <=3 standardized Buttons in footer", () => {
  const question: WeaveQuestion = {
    requirement: "Orchestrate cross-functional virtual teams to deliver customer outcomes",
    status: "gap",
    options: [
      {
        kind: "story",
        label: "Agentic AI Bots for Sales Enablement",
        detail: "Co-designed Agentic AI bots for sales enablement.",
        story_id: "s1",
        asks: ["no number in this line"],
        recommended: true,
      },
      {
        kind: "cv",
        label: "Enhanced strategic alignment across the global life-science team.",
        detail: "GTM BD Manager · Capgemini",
        story_id: null,
        asks: [],
        recommended: true,
      },
      {
        kind: "cv",
        label: "Ran weekly forecasting reviews.",
        detail: "Analyst · JLL",
        story_id: null,
        asks: [],
        recommended: false,
      },
    ],
  }
  const html = renderToStaticMarkup(
    <TailorInterview
      question={question}
      index={1}
      total={5}
      banking={false}
      skipLabel="Skip"
      weaveNowLabel="Tailor CV now"
      onWeaveNow={noop}
      onBack={noop}
      hasFullJd
      onOpenJd={noop}
      probe={null}
      onSubmit={noop}
      onSkip={noop}
    />,
  )
  assert.equal((html.match(/data-picked="true"/g) ?? []).length, 2)
  assert.equal((html.match(/tw-opt-rec">Recommended</g) ?? []).length, 2)
  assert.match(html, /Question 2 of 5/)
  assert.match(html, /Tailor CV now/)
  assert.match(html, /Read full JD/)
  // Footer uses canonical <Button> primitives (no raw .tw-btn)
  assert.doesNotMatch(html, /tw-btn/)
  const footer = html.slice(html.indexOf('class="tw-int-actions"'))
  assert.equal((footer.match(/data-slot="button"/g) ?? []).length, 3)
  assert.match(footer, /Back/)
  assert.match(footer, />Skip</)
  assert.match(footer, /Save &amp; next/)
})

test("WeaveReview uses canonical Back button in footer and shows inline red/green diff on Summary & Skills", () => {
  const reviewSteps: WeaveStep[] = [
    {
      kind: "extras",
      summary: "GTM BD Manager at Capgemini driving enterprise cloud revenue across India.",
      skillsLine: "Enterprise Sales, Azure, Snowflake",
    },
    {
      kind: "role",
      role: {
        role_index: 0,
        role: "GTM BD Manager",
        company: "Capgemini",
        changed: true,
        guarded: false,
        edit_kind: "rewrite",
        why: "Mirrors enterprise cloud sales priorities.",
        bullets: [{ text: "Owned enterprise cloud GTM.", from_lines: ["Owned GTM."], story_titles: [], used_answer: false }],
        dropped_lines: [],
      },
    },
  ]
  const extrasHtml = renderToStaticMarkup(
    <WeaveReview
      steps={reviewSteps}
      idx={0}
      originals={new Set()}
      currentSummary="GTM BD Manager at Capgemini driving regional revenue across India."
      currentSkillsLine="Sales, Azure, Snowflake"
      error={null}
      saving={false}
      onToggleOriginal={noop}
      onDecide={noop}
      onTakeAll={noop}
      onBack={noop}
      onDone={noop}
    />,
  )
  assert.match(extrasHtml, /<del class="cvb-diff-del">regional<\/del>/)
  assert.match(extrasHtml, /<ins class="cvb-diff-ins">enterprise cloud<\/ins>/)
  assert.doesNotMatch(extrasHtml, /tw-btn/)

  const step2Html = renderToStaticMarkup(
    <WeaveReview
      steps={reviewSteps}
      idx={1}
      originals={new Set()}
      currentSummary=""
      currentSkillsLine=""
      error={null}
      saving={false}
      onToggleOriginal={noop}
      onDecide={noop}
      onTakeAll={noop}
      onBack={noop}
      onDone={noop}
    />,
  )
  assert.doesNotMatch(step2Html, /tw-back/)
  const footer = step2Html.slice(step2Html.indexOf('class="tw-review-actions"'))
  assert.equal((footer.match(/data-slot="button"/g) ?? []).length, 3)
  assert.match(footer, /Back/)
  assert.match(footer, /Keep mine/)
  assert.match(footer, /Take this/)
})
