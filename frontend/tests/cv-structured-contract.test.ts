import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import type { CVStructured } from "../lib/api"
import { CV_CONTENT_SECTIONS, hasCvContent } from "../lib/cv/durable-answer"
import { resolveMasterStructured } from "../lib/cv/download-master"
import { SECTION_KEYS } from "../lib/cv/section-order"

// The shared contract file, also read by backend tests/test_cv_structured_contract.py.
const contract = JSON.parse(
  readFileSync(new URL("../lib/cv/structured-contract.json", import.meta.url), "utf8"),
) as { contractKeys: string[]; contentSections: string[]; optionalAdditiveKeys: string[] }

const EMPTY: CVStructured = {
  contact: { name: "Ada", title: "", email: "", phone: "", location: "", linkedin: "" },
  summary: null,
  education: [],
  experience: [],
  projects: [],
  skills_line: null,
  achievements: [],
  certs: [],
}

test("the frontend's content sections are the shared contract's, in order", () => {
  assert.deepEqual([...CV_CONTENT_SECTIONS], contract.contentSections)
  for (const key of SECTION_KEYS) assert.ok(contract.contractKeys.includes(key), `${key} is not in the contract`)
})

test("every content section alone makes a CV; contact alone never does", () => {
  assert.equal(hasCvContent(EMPTY), false)
  assert.equal(hasCvContent({ ...EMPTY, summary: "   " }), false)
  const filled: Record<string, Partial<CVStructured>> = {
    summary: { summary: "Engineer who ships." },
    skills_line: { skills_line: "SQL, Python" },
    education: { education: [{ institution: "IIT", degree: "B.Tech", dates: "2019", grade: "", location: "" }] },
    experience: { experience: [{ company: "Cap", role: "BDM", dates: "", location: "", bullets: [] }] },
    projects: { projects: [{ name: "Myro", dates: "", bullets: [] }] },
    achievements: { achievements: ["State-level basketball"] },
    certs: { certs: ["AWS SAA"] },
  }
  assert.deepEqual(Object.keys(filled).sort(), [...contract.contentSections].sort())
  for (const [section, patch] of Object.entries(filled)) {
    assert.equal(hasCvContent({ ...EMPTY, ...patch }), true, `${section} alone should count as a CV`)
  }
})

test("the master download asks the same question: a certs-only CV downloads", () => {
  // download-master.ts used to keep its own copy of the rule, without certs.
  assert.equal(resolveMasterStructured(null, EMPTY), null)
  assert.notEqual(resolveMasterStructured(null, { ...EMPTY, certs: ["AWS SAA"] }), null)
})
