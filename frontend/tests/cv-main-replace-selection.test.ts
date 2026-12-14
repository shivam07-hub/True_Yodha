import assert from "node:assert/strict"
import test from "node:test"

import type { CVStructured, CVVersion } from "../lib/api"
import { resolvePlaygroundScope } from "../lib/hooks/use-cv-playground"

function makeStructured(name: string, title: string, bullet: string): CVStructured {
  return {
    contact: { name, title, email: "test@example.com", phone: "", location: "Bengaluru", linkedin: "" },
    summary: `${title} summary`,
    experience: [{ company: "Acme", role: title, dates: "2023 - Present", location: "Bengaluru", bullets: [bullet] }],
    projects: [],
    education: [],
    skills_line: title,
    certs: [],
  }
}

function makeVersion(overrides: Partial<CVVersion> & Pick<CVVersion, "id" | "user_version_number" | "kind">): CVVersion {
  return {
    job_id: null,
    parent_version_id: null,
    baseline_version_id: null,
    title: "CV",
    hidden_items: [],
    edited_items: {},
    cv_structured: null,
    body_text: "",
    polished_text: null,
    ai_polished: false,
    created_at: "2026-12-14T10:00:00Z",
    job_title: null,
    company_name: null,
    footer_mark_hidden: true,
    ...overrides,
  }
}

test("Main CV (/cv with jobId=null) picks currentBaseline, never a newer tailored CV", () => {
  const salesMaster = makeVersion({
    id: 1,
    user_version_number: 1,
    kind: "baseline_upload",
    cv_structured: makeStructured("Shivam Pathak", "B2B SaaS Sales", "Closed enterprise deals"),
    body_text: "Shivam Pathak B2B SaaS Sales",
  })
  const tailoredMindtickle = makeVersion({
    id: 2,
    user_version_number: 2,
    kind: "polished",
    job_id: "job-mindtickle",
    parent_version_id: 1,
    baseline_version_id: 1,
    company_name: "Mindtickle",
    job_title: "Senior BDR",
    cv_structured: makeStructured("Shivam Pathak", "Senior BDR Tailored", "Tailored Mindtickle pitch"),
    body_text: "Shivam Pathak Senior BDR Tailored",
  })

  // Backend GET /cv/versions (no jobId) returns newest user_version_number first.
  const resolved = resolvePlaygroundScope({
    allVersions: [tailoredMindtickle, salesMaster],
    jobId: null,
    selectedVersionId: null,
  })

  assert.equal(resolved.companyVersions.length, 0)
  assert.equal(resolved.selectedVersion?.id, salesMaster.id)
  assert.equal(resolved.structured?.contact?.title, "B2B SaaS Sales")
})

test("Replacing Main CV switches immediately to new baseline (body_text while enriching, then new structured)", () => {
  const oldSalesMaster = makeVersion({
    id: 1,
    user_version_number: 1,
    kind: "baseline_upload",
    cv_structured: makeStructured("Shivam Pathak", "B2B SaaS Sales", "Closed enterprise deals"),
    body_text: "Shivam Pathak B2B SaaS Sales",
  })
  const tailoredMindtickle = makeVersion({
    id: 2,
    user_version_number: 2,
    kind: "polished",
    job_id: "job-mindtickle",
    parent_version_id: 1,
    baseline_version_id: 1,
    cv_structured: makeStructured("Shivam Pathak", "Senior BDR Tailored", "Tailored Mindtickle pitch"),
    body_text: "Shivam Pathak Senior BDR Tailored",
  })
  const newVideoEditorPendingLayout = makeVersion({
    id: 3,
    user_version_number: 3,
    kind: "baseline_upload",
    cv_structured: null,
    body_text: "Video Editor Freelance — Delivered e-learning video projects",
  })

  // Even if selectedVersionId still held oldSalesMaster.id (1) or tailoredMindtickle.id (2),
  // Main CV scope must move onto the new baseline (3) and NOT render the old tailored structured CV.
  const whileEnriching = resolvePlaygroundScope({
    allVersions: [newVideoEditorPendingLayout, tailoredMindtickle, oldSalesMaster],
    jobId: null,
    selectedVersionId: oldSalesMaster.id,
  })

  assert.equal(whileEnriching.selectedVersion?.id, 3)
  assert.equal(whileEnriching.structured, null)

  // Once cv_structured_enrich writes layout onto baseline 3, Main CV renders Video Editor.
  const enrichedVideoEditor: CVVersion = {
    ...newVideoEditorPendingLayout,
    cv_structured: makeStructured("Ashwani", "Video Editor", "Delivered e-learning video projects"),
  }
  const afterEnrich = resolvePlaygroundScope({
    allVersions: [enrichedVideoEditor, tailoredMindtickle, oldSalesMaster],
    jobId: null,
    selectedVersionId: whileEnriching.selectedVersion?.id ?? null,
  })

  assert.equal(afterEnrich.selectedVersion?.id, 3)
  assert.equal(afterEnrich.structured?.contact?.title, "Video Editor")
})

test("Per-job playground (jobId present) still defaults to the company thread's latest tailored CV", () => {
  const master = makeVersion({
    id: 3,
    user_version_number: 3,
    kind: "baseline_upload",
    cv_structured: makeStructured("Ashwani", "Video Editor", "Master bullet"),
    body_text: "Master text",
  })
  const tailored = makeVersion({
    id: 4,
    user_version_number: 4,
    kind: "polished",
    job_id: "job-1",
    parent_version_id: 3,
    baseline_version_id: 3,
    cv_structured: makeStructured("Ashwani", "Motion Designer Tailored", "Tailored bullet"),
    body_text: "Tailored text",
  })

  const resolved = resolvePlaygroundScope({
    allVersions: [tailored, master],
    jobId: "job-1",
    selectedVersionId: null,
  })

  assert.equal(resolved.companyVersions.length, 1)
  assert.equal(resolved.selectedVersion?.id, tailored.id)
  assert.equal(resolved.structured?.contact?.title, "Motion Designer Tailored")
})
