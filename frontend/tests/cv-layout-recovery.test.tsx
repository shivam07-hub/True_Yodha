import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import type { CVStructured, CVVersion } from "../lib/api"
import {
  CV_LAYOUT_POLL_MS,
  CV_LAYOUT_WAIT_TIMEOUT_MS,
  layoutReadiness,
  nextLayoutPollInterval,
} from "../lib/cv/layout-readiness"
import { CvLayoutStatusBanner, CvStructuredRecovery } from "../components/cv/cv-structured-recovery"

function makeVersion(overrides: Partial<CVVersion> = {}): CVVersion {
  return {
    id: 5,
    user_version_number: 1,
    kind: "baseline_upload",
    job_id: null,
    parent_version_id: null,
    baseline_version_id: null,
    title: "Uploaded baseline CV",
    hidden_items: [],
    edited_items: {},
    cv_structured: null,
    body_text: "ANURAAG — Project Manager & Business Consultant",
    polished_text: null,
    ai_polished: false,
    created_at: "2026-04-26T07:41:59Z",
    job_title: null,
    company_name: null,
    footer_mark_hidden: false,
    ...overrides,
  }
}

const CONTACT_ONLY: CVStructured = {
  contact: { name: "ANURAAG", title: "PM", email: "a@example.com", phone: "", location: "", linkedin: "" },
  summary: null,
  education: [],
  experience: [],
  projects: [],
  skills_line: null,
  achievements: [],
  certs: [],
}

const READY_CV: CVStructured = {
  ...CONTACT_ONLY,
  summary: "MBA & B.Tech professional with 5+ years experience.",
}

test("users with no baseline yet never poll GET /cv/versions in a loop", () => {
  assert.equal(nextLayoutPollInterval([], 0, 1_000), false)
  assert.equal(nextLayoutPollInterval(undefined, 0, 1_000), false)
  assert.equal(layoutReadiness([], 0, 1_000), "none")
})

test("contact-only baseline polls during the wait window, then stops at timeout", () => {
  const versions = [makeVersion({ cv_structured: CONTACT_ONLY })]
  const start = 100_000

  assert.equal(nextLayoutPollInterval(versions, start, start + 5_000), CV_LAYOUT_POLL_MS)
  assert.equal(layoutReadiness(versions, start, start + 5_000), "preparing")

  assert.equal(
    nextLayoutPollInterval(versions, start, start + CV_LAYOUT_WAIT_TIMEOUT_MS),
    false,
  )
  assert.equal(
    layoutReadiness(versions, start, start + CV_LAYOUT_WAIT_TIMEOUT_MS),
    "stalled",
  )
})

test("structured baseline with content stops polling immediately", () => {
  const versions = [makeVersion({ cv_structured: READY_CV })]
  assert.equal(nextLayoutPollInterval(versions, 100_000, 101_000), false)
  assert.equal(layoutReadiness(versions, 100_000, 101_000), "ready")
})

test("CvStructuredRecovery renders honest preparing state and stalled recovery with Replace CV door", () => {
  const preparingHtml = renderToStaticMarkup(
    <CvStructuredRecovery
      mode="preparing"
      context="tailor"
      isRetrying={false}
      onRetry={() => {}}
      onReplaceCV={() => {}}
      backHref="/cv"
      backLabel="Back to Main CV"
    />,
  )
  assert.match(preparingHtml, /Preparing your CV for this job/)
  assert.match(preparingHtml, /Upload a fresh CV instead/)
  assert.match(preparingHtml, /Back to Main CV/)

  const stalledHtml = renderToStaticMarkup(
    <CvStructuredRecovery
      mode="stalled"
      context="tailor"
      isRetrying={false}
      onRetry={() => {}}
      onReplaceCV={() => {}}
      backHref="/cv"
      backLabel="Back to Main CV"
    />,
  )
  assert.match(stalledHtml, /role="alert"/)
  assert.match(stalledHtml, /Upload fresh CV/)
  assert.match(stalledHtml, /Try loading again/)
  assert.match(stalledHtml, /Back to Main CV/)
})

test("CvLayoutStatusBanner explains plain-text fallback and exposes Upload fresh CV + Try again on stall", () => {
  const preparingHtml = renderToStaticMarkup(
    <CvLayoutStatusBanner mode="preparing" isRetrying={false} onRetry={() => {}} onReplaceCV={() => {}} />,
  )
  assert.match(preparingHtml, /role="status"/)
  assert.match(preparingHtml, /Formatting your CV/)

  const stalledHtml = renderToStaticMarkup(
    <CvLayoutStatusBanner mode="stalled" isRetrying={false} onRetry={() => {}} onReplaceCV={() => {}} />,
  )
  assert.match(stalledHtml, /role="alert"/)
  assert.match(stalledHtml, /Upload fresh CV/)
  assert.match(stalledHtml, /Try again/)
})
