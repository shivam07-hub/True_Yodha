/**
 * L3 mobile Fixes queue + CvFixBrief button-primitive parity (ADR-0028).
 */
import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import type { CVStructured } from "../lib/api"
import { runAtsChecks } from "../components/cv/builder/ats-checks"
import { runContentChecks } from "../components/cv/builder/content-checks"
import { CvFixBrief } from "../components/cv/builder/cv-fix-brief"
import { buildFixes } from "../components/cv/builder/fix-model"
import { buildIssues, type Issue } from "../components/cv/builder/issue-model"
import { MobileFixQueue } from "../components/cv/mobile/mobile-main-editor"
import { sectionOf } from "../components/cv/mobile/mobile-cv-model"

function sampleCv(overrides: Partial<CVStructured> = {}): CVStructured {
  return {
    contact: { name: "Asha", title: "PM", email: "asha@example.com", phone: "", location: "", linkedin: "" },
    summary: "Managed cross-functional teams",
    skills_line: "SQL, Product Strategy",
    education: [],
    experience: [
      {
        company: "Acme",
        role: "PM",
        dates: "2023 – Present",
        location: "",
        bullets: [
          "▪ Responsible for onboarding flows",
          "▪ Helped improve user retention",
          "▪ Worked on dashboard metrics",
        ],
      },
    ],
    projects: [{ name: "Side", dates: "", bullets: ["▸ Shipped tracker"] }],
    certs: [],
    ...overrides,
  } as unknown as CVStructured
}

test("MobileFixQueue renders diagnosis queue, caps preview at 3 rows, and shows Show all N", () => {
  const cv = sampleCv()
  const findings = runContentChecks(cv, new Set())
  const fixes = buildFixes(cv, findings)
  const atsChecks = runAtsChecks(cv, null, "cv.pdf")
  const issues = buildIssues({ cv, fixes, atsChecks, sectionInvites: true })

  assert.ok(issues.length > 3, `expected >3 issues, got ${issues.length}`)
  const html = renderToStaticMarkup(
    <MobileFixQueue
      issues={issues}
      onApply={() => {}}
      onOpenSection={() => {}}
      onDismiss={() => {}}
    />,
  )

  assert.match(html, new RegExp(`Fixes · ${issues.length}`))
  assert.match(html, new RegExp(`Show all ${issues.length}`))
  const renderedRows = (html.match(/class="tm-mcv-queue-row"/g) ?? []).length
  assert.equal(renderedRows, 3)
})

test("sectionOf maps line fixes and ATS/section targets to the right mobile editor section", () => {
  const mkIssue = (partial: Partial<Issue>): Issue => ({
    id: "id",
    kind: "section",
    severity: "weak",
    title: "t",
    provenance: "p",
    fix: null,
    target: null,
    brief: { reasons: [] },
    action: null,
    ...partial,
  })

  assert.equal(
    sectionOf(mkIssue({ kind: "line", fix: { iid: "summary:0:abc" } as Issue["fix"] })),
    "summary",
  )
  assert.equal(
    sectionOf(mkIssue({ kind: "line", fix: { iid: "proj_bullet:1:abc" } as Issue["fix"] })),
    "projects",
  )
  assert.equal(
    sectionOf(mkIssue({ kind: "line", fix: { iid: "exp_bullet:0:abc" } as Issue["fix"] })),
    "experience",
  )
  assert.equal(sectionOf(mkIssue({ target: "certs" })), "certifications")
  assert.equal(sectionOf(mkIssue({ target: "education" })), "education")
})

test("CvFixBrief renders canonical Button primitives for primary, secondary, and dismiss actions", () => {
  const html = renderToStaticMarkup(
    <CvFixBrief
      brief={{ reasons: ["Adds noise for ATS"], example: { before: "• ▪ Built", after: "• Built" } }}
      severity="weak"
      jumpLabel="Fix all"
      onJump={() => {}}
      onEdit={() => {}}
      onDismiss={() => {}}
    />,
  )
  assert.match(html, /Fix all/)
  assert.match(html, /Edit it myself/)
  assert.match(html, /Not for this line/)
  assert.match(html, /data-slot="button"/)
})
