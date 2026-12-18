import assert from "node:assert/strict"
import test from "node:test"

import type { CVStructured, CVVersion } from "../lib/api"
import {
  CV_LAYOUT_POLL_MS,
  CV_LAYOUT_WAIT_TIMEOUT_MS,
  layoutIssue,
  layoutState,
  nextLayoutPollInterval,
} from "../lib/cv/layout-readiness"

const CONTACT_ONLY: CVStructured = {
  contact: { name: "ANURAAG", title: "", email: "", phone: "", location: "", linkedin: "" },
  summary: null, education: [], experience: [], projects: [], skills_line: null, achievements: [], certs: [],
}

function baseline(overrides: Partial<CVVersion> = {}): CVVersion {
  return {
    id: 5, user_version_number: 1, kind: "baseline_upload", job_id: null,
    parent_version_id: null, baseline_version_id: null, title: "Uploaded baseline CV",
    hidden_items: [], edited_items: {}, cv_structured: CONTACT_ONLY,
    body_text: "ANURAAG — Project Manager", polished_text: null, ai_polished: false,
    created_at: "2026-04-26T07:41:59Z", job_title: null, company_name: null, footer_mark_hidden: false,
    ...overrides,
  }
}

test("a failed versions read is its own state, never a wait", () => {
  assert.equal(layoutState({ versions: undefined, isError: true, waitStartedAtMs: null }), "error")
  assert.equal(layoutState({ versions: [baseline()], isError: true, waitStartedAtMs: 0, nowMs: 1 }), "error")
})

test("a surface that can show its own paper is ready even while the baseline layout is late", () => {
  // A job's tailored CV has content; the baseline's layout never arrived.
  const versions = [baseline()]
  const jobPaperShows = () => true
  assert.equal(layoutState({ versions, isRenderable: jobPaperShows, waitStartedAtMs: 0, nowMs: 1 }), "ready")
  assert.equal(nextLayoutPollInterval(versions, 0, 1, jobPaperShows), false)
  assert.equal(nextLayoutPollInterval(versions, 0, 1), CV_LAYOUT_POLL_MS)
})

test("only a stall or an error is reported, once per surface, reason, baseline and job", () => {
  const versions = [baseline()]
  for (const state of ["none", "ready", "preparing"] as const) {
    assert.equal(layoutIssue({ surface: "cv_tailor", state, versions, jobId: "R-1", waitedMs: 0 }), null)
  }

  const stalled = layoutIssue({
    surface: "cv_tailor", state: "stalled", versions, jobId: "R-293224", waitedMs: CV_LAYOUT_WAIT_TIMEOUT_MS,
  })
  assert.deepEqual(stalled, {
    key: "cv_tailor:layout_timeout:5:R-293224",
    payload: {
      surface: "cv_tailor", reason: "layout_timeout", baselineVersionId: 5, jobId: "R-293224",
      waitedMs: CV_LAYOUT_WAIT_TIMEOUT_MS, detail: "body_text_present_structured_empty",
    },
  })

  const failed = layoutIssue({ surface: "cv_library", state: "error", versions: undefined, jobId: null, waitedMs: 0 })
  assert.equal(failed?.key, "cv_library:versions_error:none:")
  assert.equal(failed?.payload.waitedMs, null)
})
