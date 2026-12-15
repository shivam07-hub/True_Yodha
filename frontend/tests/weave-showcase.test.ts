import assert from "node:assert/strict"
import { test } from "node:test"

import type { CVStructured } from "../lib/api"
import { itemId } from "../lib/cv-compose"
import {
  buildShowcaseItems,
  canToggleShowcaseItem,
  estimateShowcaseFit,
  loomRolesFromShowcase,
  nextHiddenAfterToggle,
  scopeFromShowcase,
} from "../lib/cv/weave-showcase"

const SAMPLE_CV: CVStructured = {
  contact: {
    name: "Shivam Pathak",
    title: "GTM Lead",
    email: "shivam@example.com",
    phone: "",
    location: "Bengaluru",
    linkedin: "",
  },
  summary: "Enterprise GTM & AI strategy leader across GCCs.",
  skills_line: "Enterprise GTM, Cloud Sales, SQL, Python",
  experience: [
    { company: "Capgemini GCC Growth", role: "Manager", dates: "2024–Now", location: "", bullets: ["Led $4.2M pipeline.", "Closed 3 logos."] },
    { company: "Capgemini GCC Growth", role: "Senior Consultant", dates: "2023–2024", location: "", bullets: ["Scaled 12 accounts."] },
    { company: "Accenture Strategy", role: "Consultant", dates: "2022–2023", location: "", bullets: ["Advised CXOs."] },
    { company: "JLL Technology", role: "Product Lead", dates: "2021–2022", location: "", bullets: ["Launched SaaS module."] },
    { company: "Hitwicket", role: "CEO Office", dates: "2020–2021", location: "", bullets: ["Grew DAU 30%."] },
  ],
  projects: [
    { name: "AI Outbound Engine", dates: "2024", bullets: ["Automated 14 enterprise demos."] },
  ],
  education: [
    { institution: "IIM", degree: "MBA", dates: "2020", grade: "3.8/4.0", location: "", bullets: [] },
  ],
  certs: ["AWS Cloud Practitioner"],
}

test("buildShowcaseItems lists every non-empty CV subsection without 4-role cap or company deduplication", () => {
  const items = buildShowcaseItems(SAMPLE_CV, new Set())
  assert.equal(items.length, 10)
  const expItems = items.filter(i => i.kind === "experience")
  assert.equal(expItems.length, 5, "all 5 experience roles appear, including 2 distinct roles at Capgemini")
  assert.ok(items.some(i => i.kind === "summary" && i.mode === "tailored"))
  assert.ok(items.some(i => i.kind === "skills_line" && i.mode === "tailored"))
  assert.ok(items.some(i => i.kind === "projects" && i.mode === "tailored"))
  assert.ok(items.some(i => i.kind === "education" && i.mode === "verbatim"))
  assert.ok(items.some(i => i.kind === "certs" && i.mode === "verbatim"))
  assert.ok(items.every(i => i.selected))
})

test("toggling an item updates hiddenItems and scopeFromShowcase reflects selected subsections", () => {
  let hidden = new Set<string>()
  let items = buildShowcaseItems(SAMPLE_CV, hidden)
  const hitwicket = items.find(i => i.title.includes("Hitwicket"))!
  const summary = items.find(i => i.kind === "summary")!

  hidden = nextHiddenAfterToggle(hidden, hitwicket)
  hidden = nextHiddenAfterToggle(hidden, summary)
  assert.ok(hidden.has(itemId("exp_bullet", 4 * 100 + 0, "Grew DAU 30%.")))
  assert.ok(hidden.has(itemId("summary", 0, SAMPLE_CV.summary!)))

  items = buildShowcaseItems(SAMPLE_CV, hidden)
  const scope = scopeFromShowcase(items)
  assert.deepEqual(scope, {
    selectedRoles: [0, 1, 2, 3],
    selectedProjects: [0],
    includeSummary: false,
    includeSkillsLine: true,
  })
  assert.ok(!loomRolesFromShowcase(items).some(r => r.includes("Hitwicket")))
  assert.ok(loomRolesFromShowcase(items).some(r => r.includes("AI Outbound Engine")))
})

test("canToggleShowcaseItem prevents deselecting the very last experience or project block", () => {
  let hidden = new Set<string>()
  let items = buildShowcaseItems(SAMPLE_CV, hidden)
  const core = items.filter(i => i.kind === "experience" || i.kind === "projects")
  // Deselect all except the first core item
  for (const item of core.slice(1)) {
    assert.equal(canToggleShowcaseItem(items, item.key), true)
    hidden = nextHiddenAfterToggle(hidden, item)
    items = buildShowcaseItems(SAMPLE_CV, hidden)
  }
  assert.equal(canToggleShowcaseItem(items, core[0].key), false)
  // Re-selecting a deselected item is always allowed
  assert.equal(canToggleShowcaseItem(items, core[1].key), true)
})

test("estimateShowcaseFit reports 1-page fit for concise CV and overflow for oversized CV", () => {
  const fit = estimateShowcaseFit(SAMPLE_CV, new Set())
  assert.equal(fit.fitsOnePage, true)
  assert.equal(fit.selectedCount, 10)
  assert.equal(fit.totalCount, 10)
  assert.match(fit.label, /Fits 1 page/)

  const hugeCv: CVStructured = {
    ...SAMPLE_CV,
    experience: Array.from({ length: 8 }, (_, idx) => ({
      company: `Company ${idx}`,
      role: `Director ${idx}`,
      dates: "2020–2024",
      location: "",
      bullets: Array.from({ length: 6 }, (__, b) =>
        `Led global enterprise cloud transformation program ${b} across 25 fortune accounts delivering $12M incremental recurring revenue and 40% margin expansion.`,
      ),
    })),
  }
  const over = estimateShowcaseFit(hugeCv, new Set())
  assert.equal(over.fitsOnePage, false)
  assert.ok(over.estimatedPages > 1)
})
