import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { ScreenRunning } from "../components/preflight/screen-running"
import {
  BackgroundWorkStripView,
  resolveTopStripBanner,
} from "../components/shell/background-work-strip"

test("resolveTopStripBanner returns null when no background work is active", () => {
  const banner = resolveTopStripBanner({
    jobRefresh: {
      state: "idle",
      progressLabel: null,
      progressDone: null,
      progressTotal: null,
      revealed: [],
      matchesWritten: null,
      dismissedBanner: false,
    },
    gateOpen: false,
    cvUpload: null,
    serverItems: [],
    pathname: "/market",
  })
  assert.equal(banner, null)
  assert.equal(renderToStaticMarkup(<BackgroundWorkStripView banner={null} variant="desktop" />), "")
})

test("live Myro Search surfaces exact role position, latest company, and concurrent background work count", () => {
  const banner = resolveTopStripBanner({
    jobRefresh: {
      state: "computing",
      progressLabel: "Evaluating roles",
      progressDone: 7,
      progressTotal: 15,
      revealed: [
        { company: "Accenture", title: "Analyst" },
        { company: "Barclays", title: "Business Analyst" },
      ],
      matchesWritten: null,
      dismissedBanner: false,
    },
    gateOpen: false,
    cvUpload: null,
    serverItems: [
      {
        kind: "cv_structure",
        job_type: "cv_structured_enrich",
        title: "Structuring your CV",
        detail: "Formatting sections and bullets for Tailor",
        href: "/cv",
        done: null,
        total: null,
        latest: null,
        ticket_id: null,
      },
    ],
    pathname: "/cv",
  })
  assert.ok(banner)
  assert.equal(banner.state, "running")
  assert.match(banner.headline, /7 of 15/)
  assert.equal(banner.detail, "Barclays · Business Analyst · +1 more running")
  assert.equal(banner.actionLabel, "View progress")

  const html = renderToStaticMarkup(
    <BackgroundWorkStripView banner={banner} variant="desktop" onAction={() => {}} />,
  )
  assert.match(html, /7 of 15/)
  assert.match(html, /Barclays · Business Analyst · \+1 more running/)
  assert.match(html, /View progress/)
})

test("finished Myro Search while browsing offers 1-click jump to vetted matches", () => {
  const banner = resolveTopStripBanner({
    jobRefresh: {
      state: "done",
      progressLabel: null,
      progressDone: 15,
      progressTotal: 15,
      revealed: [],
      matchesWritten: 12,
      dismissedBanner: false,
    },
    gateOpen: false,
    cvUpload: null,
    serverItems: [],
    pathname: "/cv",
  })
  assert.ok(banner)
  assert.equal(banner.state, "done")
  assert.match(banner.headline, /12 roles/)
  assert.equal(banner.actionLabel, "See matches")
})

test("CV upload and server-side fast-lane jobs surface clear step progress", () => {
  const cvBanner = resolveTopStripBanner({
    jobRefresh: {
      state: "idle",
      progressLabel: null,
      progressDone: null,
      progressTotal: null,
      revealed: [],
      matchesWritten: null,
      dismissedBanner: false,
    },
    gateOpen: false,
    cvUpload: { phase: "finding_skills" },
    serverItems: [],
    pathname: "/market",
  })
  assert.ok(cvBanner)
  assert.match(cvBanner.headline, /Reading your CV/)
  assert.match(cvBanner.detail ?? "", /Step 2 of 3/)

  const serverBanner = resolveTopStripBanner({
    jobRefresh: {
      state: "idle",
      progressLabel: null,
      progressDone: null,
      progressTotal: null,
      revealed: [],
      matchesWritten: null,
      dismissedBanner: false,
    },
    gateOpen: false,
    cvUpload: null,
    serverItems: [
      {
        kind: "cv_structure",
        job_type: "cv_structured_enrich",
        title: "Structuring your CV",
        detail: "Formatting sections and bullets for Tailor",
        href: "/cv",
        done: null,
        total: null,
        latest: null,
        ticket_id: null,
      },
    ],
    pathname: "/market",
  })
  assert.ok(serverBanner)
  assert.equal(serverBanner.headline, "Structuring your CV")
  assert.equal(serverBanner.detail, "Formatting sections and bullets for Tailor")
  assert.equal(serverBanner.actionLabel, "Open CV")
})

test("ScreenRunning offers Explore Myro while I search once the 1s start beat unlocks", () => {
  const beforeUnlock = renderToStaticMarkup(
    <ScreenRunning lifecycle="computing" label="Ranking with Myro" done={1} total={15} revealed={[]} />,
  )
  assert.doesNotMatch(beforeUnlock, /Explore Myro while I search/)

  const afterUnlock = renderToStaticMarkup(
    <ScreenRunning
      lifecycle="computing"
      label="Ranking with Myro"
      done={1}
      total={15}
      revealed={[{ company: "Barclays", title: "Analyst" }]}
      onExplore={() => {}}
    />,
  )
  assert.match(afterUnlock, /Explore Myro while I search/)
})
