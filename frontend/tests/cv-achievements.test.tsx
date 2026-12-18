/**
 * S1 (#48) — Achievements & leadership get their own section, and existing CVs
 * with leadership/awards dumped into Summary get a one-tap move finding.
 */
import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import type { CVStructured } from "../lib/api"
import { itemId, renderDeterministic } from "../lib/cv-compose"
import { moveSection, normalizeSectionOrder, SECTION_KEYS } from "../lib/cv/section-order"
import { selectVisibleCV } from "../lib/cv/visible-cv"
import { buildShowcaseItems } from "../lib/cv/weave-showcase"
import { runContentChecks } from "../components/cv/builder/content-checks"
import { buildFixes } from "../components/cv/builder/fix-model"
import { buildIssues } from "../components/cv/builder/issue-model"
import { PdfPage, type PdfPageContact } from "../components/cv/builder/pdf-page"
import { SectionTitlesScope } from "../components/cv/section-titles-provider"

const CONTACT: PdfPageContact = {
  name: "Ada Lovelace",
  title: "Backend Engineer",
  location: "Bengaluru",
  email: "ada@example.com",
  phone: "+91 9000000000",
  linkedin: "",
}

function sampleCv(overrides: Partial<CVStructured> = {}): CVStructured {
  return {
    summary: "Backend engineer with 4 years building distributed payment systems in Go and Python.",
    experience: [
      {
        company: "Example Systems",
        role: "Backend Engineer",
        dates: "2022 – Present",
        location: "Bengaluru",
        bullets: ["Cut settlement latency 35% across batch pipelines."],
      },
    ],
    projects: [],
    education: [
      {
        institution: "State Institute of Technology",
        degree: "B.Tech Computer Science",
        dates: "2018 – 2022",
        grade: "8.9 CGPA",
        location: "",
      },
    ],
    skills_line: "Python, Go, PostgreSQL",
    achievements: [],
    certs: [],
    ...overrides,
  }
}

test("achievements sits after education in SECTION_KEYS and reorders cleanly", () => {
  assert.equal(SECTION_KEYS.indexOf("achievements"), SECTION_KEYS.indexOf("education") + 1)
  const reordered = moveSection(
    normalizeSectionOrder(null),
    SECTION_KEYS.indexOf("achievements"),
    1,
  )
  assert.equal(reordered[1], "achievements")
})

test("compose, visible-cv, showcase, and PdfPage carry achievements and custom Leadership title", () => {
  const cv = sampleCv({
    achievements: [
      "National Robotics Finalist",
      "University Debate Captain",
    ],
  })

  const text = renderDeterministic(cv, new Set())
  assert.match(text, /ACHIEVEMENTS\n• National Robotics Finalist\n• University Debate Captain/)

  const hiddenFirst = new Set([itemId("achievement", 0, "National Robotics Finalist")])
  const visible = selectVisibleCV(cv, hiddenFirst, ["achievements", "experience"], { achievements: "Leadership" })
  assert.deepEqual(visible.achievements, ["University Debate Captain"])
  assert.equal(visible.order[0], "achievements")

  const showcase = buildShowcaseItems(cv, hiddenFirst)
  const achItems = showcase.filter(i => i.kind === "achievements")
  assert.equal(achItems.length, 2)
  assert.equal(achItems[0]?.selected, false)
  assert.equal(achItems[1]?.selected, true)

  const html = renderToStaticMarkup(
    <SectionTitlesScope titles={{ achievements: "Leadership" }}>
      <PdfPage
        cv={cv}
        hidden={new Set()}
        contact={CONTACT}
        sectionOrder={["achievements", "experience", "education"]}
      />
    </SectionTitlesScope>,
  )
  assert.ok(html.includes("<h2>Leadership</h2>"))
  assert.ok(html.includes("National Robotics Finalist"))
  assert.ok(html.indexOf("<h2>Leadership</h2>") < html.indexOf("<h2>Experience</h2>"))

  const blankHtml = renderToStaticMarkup(
    <PdfPage cv={sampleCv({ achievements: ["", "   "] })} hidden={new Set()} contact={CONTACT} />,
  )
  assert.ok(!blankHtml.includes("<h2>Achievements</h2>"))
})

test("misplaced-section fires when Summary holds 2+ leadership/award sentences and moves them on tap", () => {
  const cv = sampleCv({
    summary:
      "B.Tech product analyst with 4 years in payments. Operations Head of a national fest… state-level basketball; Armed Forces Scholarship.",
    achievements: ["Existing Hackathon Finalist"],
  })

  const findings = runContentChecks(cv)
  const misplaced = findings.find(f => f.category === "misplaced-section")
  assert.ok(misplaced, "expected misplaced-section finding on summary with 3 leadership/award clauses")
  assert.equal(misplaced.section, "summary")
  assert.equal(misplaced.offenders.length, 3)

  const fixes = buildFixes(cv, findings)
  const issues = buildIssues({ cv, fixes, atsChecks: [] })
  const issue = issues.find(i => i.fix?.category === "misplaced-section")
  assert.ok(issue)
  assert.equal(issue.applyLabel, "Move to Achievements")
  assert.ok(issue.apply, "issue must carry one-tap apply handler")

  // Nothing moves before the tap
  assert.deepEqual(cv.achievements, ["Existing Hackathon Finalist"])

  // One tap moves the 3 leadership/award clauses to Achievements and keeps the work summary
  const after = issue.apply(cv)
  assert.equal(after.summary, "B.Tech product analyst with 4 years in payments.")
  assert.deepEqual(after.achievements, [
    "Existing Hackathon Finalist",
    "Operations Head of a national fest",
    "state-level basketball",
    "Armed Forces Scholarship",
  ])

  // Re-scanning after the tap clears the misplaced-section finding
  assert.equal(
    runContentChecks(after).some(f => f.category === "misplaced-section"),
    false,
  )
})

test("misplaced-section does NOT fire on normal profile summaries or single award mentions", () => {
  const normalExecutive = sampleCv({
    summary:
      "Head of Product with 8 years building B2B SaaS platforms. Led a 15-engineer team across 4 countries and won 3 enterprise contracts worth $2M.",
  })
  assert.equal(
    runContentChecks(normalExecutive).some(f => f.category === "misplaced-section"),
    false,
  )

  const singleMention = sampleCv({
    summary:
      "Backend engineer with 5 years in distributed systems. Winner of the 2024 internal hackathon.",
  })
  assert.equal(
    runContentChecks(singleMention).some(f => f.category === "misplaced-section"),
    false,
  )
})
