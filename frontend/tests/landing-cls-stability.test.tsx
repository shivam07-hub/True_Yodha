/**
 * Spec #77 C4 / ADR-0028: structural CLS reservation on the public front door (`/`).
 *
 * Renders `BridgeRail`, `RolePicker`, `LandingOpenJobs`, and `LandingRoleSkills`
 * directly through React Query (`renderToStaticMarkup`) while `/public/landing-roles`
 * is pending vs. empty vs. populated — verifying that every above-the-fold and
 * viewport-adjacent shell reserves its structural DOM geometry before hydration
 * and API resolution.
 */
import assert from "node:assert/strict"
import test from "node:test"
import React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"

import { BridgeRail } from "../components/public/landing/bridge-rail"
import { LandingOpenJobs } from "../components/public/landing/open-jobs"
import { RolePicker } from "../components/public/landing/role-picker"
import { LandingRoleSkills } from "../components/public/landing/role-skills"

function makePendingClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })
}

function makeEmptyClient(): QueryClient {
  const qc = makePendingClient()
  qc.setQueryData(["landing", "roles"], { roles: [], more: [] })
  return qc
}

test("BridgeRail reserves sticky bar height during SSR before chapter measurement", () => {
  const html = renderToStaticMarkup(<BridgeRail />)
  assert.match(html, /class="lp-bridge"/)
  assert.match(html, /data-ready="false"/)
})

test("RolePicker keeps eyebrow, single-row chip wrapper, and search controls mounted while pending", () => {
  const qc = makePendingClient()
  const html = renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <RolePicker pick={null} onPick={() => undefined} onUnsure={() => undefined} />
    </QueryClientProvider>,
  )
  assert.match(html, /The job you want/)
  assert.match(html, /class="lp-role-chip-row"/)
  assert.match(html, /class="lp-role-controls"/)
  assert.match(html, /Not sure\? Upload/)
  const skelCount = (html.match(/lp-role-chip is-skel/g) ?? []).length
  assert.equal(skelCount, 8)
})

test("LandingOpenJobs and LandingRoleSkills reserve [data-bridge-step] chapters while pending and collapse only when empty", () => {
  const pendingClient = makePendingClient()
  const pendingHtml = renderToStaticMarkup(
    <QueryClientProvider client={pendingClient}>
      <LandingOpenJobs pick={null} verifiedLive={null} companyNames={[]} companiesMonitored={271} />
      <LandingRoleSkills pick={null} />
    </QueryClientProvider>,
  )
  assert.equal((pendingHtml.match(/data-bridge-step/g) ?? []).length, 2)
  assert.match(pendingHtml, /Open right now at top companies/)
  assert.match(pendingHtml, /Skills top companies hire for/)

  const emptyClient = makeEmptyClient()
  const emptyHtml = renderToStaticMarkup(
    <QueryClientProvider client={emptyClient}>
      <LandingOpenJobs pick={null} verifiedLive={null} companyNames={[]} companiesMonitored={271} />
      <LandingRoleSkills pick={null} />
    </QueryClientProvider>,
  )
  assert.equal(emptyHtml, "")
})
