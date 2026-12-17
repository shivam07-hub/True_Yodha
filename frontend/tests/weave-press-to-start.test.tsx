/**
 * Behavioral interface tests for Tailor with Mentor's Showcase-first flow (D1–D6):
 *   - openingRun always lands on Step 1 ("start" — Showcase Picker) before weaving
 *   - WeaveShowcasePicker renders every CV subsection with aria-pressed blue toggles,
 *     live 1-page fit pill, ≤3-button footer, and post-tailor re-coordination mode
 *   - WeaveRoleCard renders inline "Edit text" and "+ Keep on CV" rescue controls
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import type { CVStructured, WeaveRole } from "../lib/api"
import { itemId } from "../lib/cv-compose"
import { interviewActions, openingRun, startLabel } from "../lib/cv/interview-actions"
import { buildShowcaseItems, estimateShowcaseFit } from "../lib/cv/weave-showcase"
import { WeaveRoleCard } from "../components/cv/builder/weave-role-card"
import { WeaveShowcasePicker } from "../components/cv/builder/weave-showcase-picker"

const noop = () => {}

const CV: CVStructured = {
  contact: { name: "A", title: "GTM", email: "", phone: "", location: "", linkedin: "" },
  summary: "GTM leader across enterprise AI.",
  skills_line: "GTM, Cloud, SQL",
  experience: [
    { company: "Capgemini GCC Growth", role: "Manager", dates: "2024–Now", location: "", bullets: ["Led $4.2M pipeline."] },
    { company: "Accenture Strategy", role: "Consultant", dates: "2022–2024", location: "", bullets: ["Advised CXOs."] },
    { company: "JLL Technology", role: "Lead", dates: "2021–2022", location: "", bullets: ["Launched SaaS."] },
    { company: "Hitwicket", role: "CEO Office", dates: "2020–2021", location: "", bullets: ["Grew DAU 30%."] },
    { company: "Campus Ops", role: "Intern", dates: "2019", location: "", bullets: ["Automated ops."] },
  ],
  projects: [
    { name: "Enterprise AI Playbook", dates: "2024", bullets: ["Generated 14 demos."] },
  ],
  education: [
    { institution: "IIM", degree: "MBA", dates: "2020", grade: "", location: "", bullets: [] },
  ],
  certs: ["AWS Cloud Practitioner"],
}

test("openingRun lands on Step 1 Showcase Picker first, then routes to interview or weave once confirmed", () => {
  assert.equal(openingRun({ questions: 0, staleDraft: false, pricedPress: true }), "start")
  assert.equal(openingRun({ questions: 2, staleDraft: false, pricedPress: true }), "start")
  assert.equal(openingRun({ questions: 0, staleDraft: false, pricedPress: true, showcaseConfirmed: true }), "run")
  assert.equal(openingRun({ questions: 0, staleDraft: true, pricedPress: true, showcaseConfirmed: true }), "refresh")
  assert.equal(openingRun({ questions: 2, staleDraft: false, pricedPress: true, showcaseConfirmed: true }), "interview")
  assert.equal(startLabel(), "Tailor CV now")
  assert.equal(interviewActions(0, 3).weaveNowLabel, startLabel())
})

test("WeaveShowcasePicker renders all CV subsections, solid-blue aria-pressed states, 1-page fit pill, and <=3 footer buttons", () => {
  const hidden = new Set([itemId("exp_bullet", 4 * 100 + 0, "Automated ops.")])
  const items = buildShowcaseItems(CV, hidden)
  const fit = estimateShowcaseFit(CV, hidden)

  const html = renderToStaticMarkup(
    <WeaveShowcasePicker
      company="Meesho"
      items={items}
      fit={fit}
      questionCount={2}
      interviewLoading={false}
      onToggleItem={noop}
      onNextQuestions={noop}
      onTailorNow={noop}
      onClose={noop}
    />,
  )

  // Every subsection appears — including the 5th role, Project, Education, Cert, Summary, Skills
  for (const title of [
    "Professional Summary",
    "Core Skills &amp; Tools",
    "Capgemini GCC Growth",
    "Accenture Strategy",
    "JLL Technology",
    "Hitwicket",
    "Campus Ops",
    "Project · Enterprise AI Playbook",
    "MBA · IIM",
    "AWS Cloud Practitioner",
  ]) {
    assert.ok(html.includes(title), `expected picker to render "${title}"`)
  }
  assert.match(html, /Fits 1 page · 9 of 10 on CV/)
  assert.match(html, /aria-pressed="true"/)
  assert.match(html, /aria-pressed="false"/)
  assert.match(html, /Off this CV/)

  const footer = html.slice(html.indexOf('class="tw-start-actions"'))
  assert.equal((footer.match(/data-slot="button"/g) ?? []).length, 3, "strict <=3-button footer law")
  assert.match(footer, /Cancel/)
  assert.match(footer, /Tailor CV now/)
  assert.match(footer, /Next \(2 questions\)/)
})

test("WeaveShowcasePicker renders free Done + Re-tailor selected when re-opened after tailoring (D6)", () => {
  const items = buildShowcaseItems(CV, new Set())
  const fit = estimateShowcaseFit(CV, new Set())
  const html = renderToStaticMarkup(
    <WeaveShowcasePicker
      company="Meesho"
      items={items}
      fit={fit}
      questionCount={0}
      interviewLoading={false}
      alreadyTailored
      onToggleItem={noop}
      onNextQuestions={noop}
      onTailorNow={noop}
      onClose={noop}
    />,
  )
  assert.match(html, /Sections active on your Meesho CV/)
  const footer = html.slice(html.indexOf('class="tw-start-actions"'))
  assert.equal((footer.match(/data-slot="button"/g) ?? []).length, 2)
  assert.match(footer, /Done/)
  assert.match(footer, /Re-tailor selected/)
})

test("WeaveRoleCard renders inline Edit text and + Keep on CV rescue controls (D5)", () => {
  const role: WeaveRole = {
    role_index: 0,
    section: "experience",
    section_index: 0,
    role: "Manager",
    company: "Capgemini GCC Growth",
    changed: true,
    guarded: false,
    edit_kind: "rewrite",
    why: "Mirrors enterprise GTM language.",
    bullets: [
      {
        text: "Owned $4.2M enterprise AI GTM pipeline.",
        from_lines: ["Led $4.2M pipeline."],
        story_titles: ["AI Deal Desk"],
        used_answer: true,
      },
    ],
    dropped_lines: ["Coordinated quarterly practice newsletter."],
  }
  const html = renderToStaticMarkup(
    <WeaveRoleCard
      role={role}
      originalIndexes={new Set()}
      onToggleOriginal={noop}
      editedBullets={{}}
      keptDropped={[0]}
      onEditBullet={noop}
      onToggleKeepDropped={noop}
    />,
  )
  assert.match(html, /Edit text/)
  assert.match(html, /✓ Kept on CV/)
})
