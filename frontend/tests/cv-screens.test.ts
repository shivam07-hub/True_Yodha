import assert from "node:assert/strict"
import test from "node:test"

import type { CVStructured, CVVersion } from "../lib/api"
import {
  previousVersionTextFor,
  runCvScreens,
  runCvScreensWithMeta,
} from "../lib/cv/screens"
import { buildFixes } from "../components/cv/builder/fix-model"
import { buildIssues } from "../components/cv/builder/issue-model"
import { sectionOf } from "../components/cv/mobile/mobile-main-editor"
import { itemId } from "../lib/cv-compose"

const FIXED_NOW = new Date("2026-01-15T00:00:00Z")

function makeCv(overrides: Partial<CVStructured> = {}): CVStructured {
  return {
    contact: {
      name: "Asha Rao",
      title: "Operations Manager",
      email: "asha@example.com",
      phone: "+91 90000 00000",
      location: "Bengaluru, India",
      linkedin: "",
      ...(overrides.contact ?? {}),
    },
    summary:
      overrides.summary ??
      "Operations manager with 4 years of experience running regional vendor workflows.",
    experience: overrides.experience ?? [
      {
        role: "Operations Manager",
        company: "Northstar Logistics",
        dates: "Jan 2022 – Dec 2025",
        location: "Bengaluru",
        bullets: [
          "Cut vendor invoice turnaround from 14 days to 5 days across regional hubs.",
          "Automated dispatch scheduling, lifting on-time deliveries from 82% to 95%.",
        ],
      },
    ],
    projects: overrides.projects ?? [],
    education: overrides.education ?? [
      {
        institution: "National Institute of Technology",
        degree: "B.Tech Mechanical Engineering",
        dates: "2017 – 2021",
        grade: "",
        location: "",
        bullets: [],
      },
    ],
    achievements: overrides.achievements ?? [],
    certs: overrides.certs ?? [],
    skills_line: overrides.skills_line ?? "SQL, Python, Vendor Operations, Forecasting",
  }
}

// ── Screen 1: Location (JD-only) ─────────────────────────────────────────────

test("Screen 1 (location-mismatch): fires on a job CV when city differs, never on master", () => {
  const cv = makeCv({ contact: { name: "Asha", title: "Operations Manager", email: "a@b.co", phone: "", location: "Pune, India", linkedin: "" } })

  // Master CV (no job context) never runs JD screens
  assert.equal(
    runCvScreens(cv, { now: FIXED_NOW }).filter(f => f.category === "location-mismatch").length,
    0,
  )

  // Job in Bengaluru vs CV in Pune -> flags
  const flagged = runCvScreens(cv, {
    now: FIXED_NOW,
    job: { jobCity: "Bengaluru", locationMode: "hybrid" },
  })
  const loc = flagged.find(f => f.category === "location-mismatch")
  assert.ok(loc)
  assert.match(loc.detail, /Bengaluru/)
  assert.match(loc.detail, /Pune/)

  // Alias match (Bangalore == Bengaluru), stated "Open to: Bengaluru", and remote postings do NOT flag
  const bangaloreCv = makeCv({ contact: { name: "Asha", title: "Operations Manager", email: "a@b.co", phone: "", location: "Bangalore", linkedin: "" } })
  assert.equal(
    runCvScreens(bangaloreCv, { now: FIXED_NOW, job: { jobCity: "Bengaluru", locationMode: "onsite" } })
      .filter(f => f.category === "location-mismatch").length,
    0,
  )

  const openToCv = makeCv({
    contact: { name: "Asha", title: "Operations Manager", email: "a@b.co", phone: "", location: "Pune, India", linkedin: "" },
    summary: "Operations manager across supply chain. Open to: Bengaluru and Hyderabad.",
  })
  assert.equal(
    runCvScreens(openToCv, { now: FIXED_NOW, job: { jobCity: "Bengaluru", locationMode: "onsite" } })
      .filter(f => f.category === "location-mismatch").length,
    0,
  )

  assert.equal(
    runCvScreens(cv, { now: FIXED_NOW, job: { jobCity: "Bengaluru", locationMode: "remote" } })
      .filter(f => f.category === "location-mismatch").length,
    0,
  )
})

// ── Screen 2: Header title ───────────────────────────────────────────────────

test("Screen 2 (unsupported-title): flags unsupported header title and passes matching or synonymous roles", () => {
  const unsupported = makeCv({
    contact: { name: "Asha", title: "Product Manager", email: "a@b.co", phone: "", location: "Bengaluru", linkedin: "" },
    experience: [
      { role: "Marketing Manager", company: "Northstar", dates: "Jan 2022 – Dec 2025", location: "", bullets: ["Lifted campaign conversion 18%."] },
    ],
  })
  const hit = runCvScreens(unsupported, { now: FIXED_NOW }).find(f => f.category === "unsupported-title")
  assert.ok(hit)
  assert.match(hit.detail, /Product Manager/)

  // Executive rank inflation ("VP of Engineering" with only "Software Engineer") flags
  const inflated = makeCv({
    contact: { name: "Asha", title: "VP of Engineering", email: "a@b.co", phone: "", location: "Bengaluru", linkedin: "" },
    experience: [
      { role: "Senior Software Engineer", company: "Northstar", dates: "Jan 2022 – Dec 2025", location: "", bullets: ["Cut API latency 35%."] },
    ],
  })
  assert.equal(
    runCvScreens(inflated, { now: FIXED_NOW }).filter(f => f.category === "unsupported-title").length,
    1,
  )

  // Legitimate engineering specialization ("Backend Engineer" over "SDE II") does NOT flag
  const legitimate = makeCv({
    contact: { name: "Asha", title: "Backend Engineer | Distributed Systems", email: "a@b.co", phone: "", location: "Bengaluru", linkedin: "" },
    experience: [
      { role: "SDE II", company: "Northstar", dates: "Jan 2022 – Dec 2025", location: "", bullets: ["Cut API latency 35%."] },
    ],
  })
  assert.equal(
    runCvScreens(legitimate, { now: FIXED_NOW }).filter(f => f.category === "unsupported-title").length,
    0,
  )
})

// ── Screen 3: Overlap ────────────────────────────────────────────────────────

test("Screen 3 (role-overlap): flags >3 month overlap unless marked concurrent or <=3 months", () => {
  const overlapping = makeCv({
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar Logistics",
        dates: "Jan 2023 – Dec 2024",
        location: "",
        bullets: ["Cut freight damage claims 28%."],
      },
      {
        role: "Supply Chain Lead",
        company: "Harbor Freight",
        dates: "May 2023 – Feb 2024",
        location: "",
        bullets: ["Reduced warehouse picking errors 22%."],
      },
    ],
  })
  const hit = runCvScreens(overlapping, { now: FIXED_NOW }).find(f => f.category === "role-overlap")
  assert.ok(hit)
  assert.match(hit.detail, /Northstar Logistics and Harbor Freight overlap/)

  // Marked part-time / advisory -> clean
  const concurrent = makeCv({
    experience: [
      overlapping.experience[0]!,
      { ...overlapping.experience[1]!, role: "Supply Chain Advisor (Part-time)" },
    ],
  })
  assert.equal(
    runCvScreens(concurrent, { now: FIXED_NOW }).filter(f => f.category === "role-overlap").length,
    0,
  )

  // 2-month handoff overlap and bare-year transitions -> clean
  const shortHandoff = makeCv({
    experience: [
      { role: "Operations Manager", company: "Northstar", dates: "Feb 2024 – Dec 2025", location: "", bullets: ["Cut costs 14%."] },
      { role: "Operations Lead", company: "Harbor", dates: "Jan 2022 – Mar 2024", location: "", bullets: ["Lifted SLA hit rate to 96%."] },
    ],
  })
  assert.equal(
    runCvScreens(shortHandoff, { now: FIXED_NOW }).filter(f => f.category === "role-overlap").length,
    0,
  )
})

// ── Screen 4: Restated figure ────────────────────────────────────────────────

test("Screen 4 (restated-figure): flags figure across 2+ roles or 3+ lines, spares summary + single role", () => {
  const acrossRoles = makeCv({
    experience: [
      {
        role: "Account Director",
        company: "Northstar",
        dates: "Jan 2024 – Dec 2025",
        location: "",
        bullets: ["Closed ₹4.5Cr in annual enterprise renewals."],
      },
      {
        role: "Account Manager",
        company: "Harbor",
        dates: "Jan 2022 – Dec 2023",
        location: "",
        bullets: ["Managed ₹4.5Cr renewal book across western region."],
      },
    ],
  })
  const findings = runCvScreens(acrossRoles, { now: FIXED_NOW }).filter(f => f.category === "restated-figure")
  assert.equal(findings.length, 1)
  assert.match(findings[0]!.detail, /₹4\.5Cr/)

  // Summary highlighting the single role's flagship metric (2 lines total, 1 role) must NOT flag
  const summaryPlusOneRole = makeCv({
    summary: "Operations manager with 4 years of experience who saved ₹4.5Cr in freight spend.",
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar",
        dates: "Jan 2022 – Dec 2025",
        location: "",
        bullets: ["Saved ₹4.5Cr in annual freight spend by consolidating carriers."],
      },
    ],
  })
  assert.equal(
    runCvScreens(summaryPlusOneRole, { now: FIXED_NOW }).filter(f => f.category === "restated-figure").length,
    0,
  )
})

// ── Screen 5: Contradicted figure ────────────────────────────────────────────

test("Screen 5 (contradicted-figure): quotes both figures when previous version disagrees, and skips with reason when none loaded", () => {
  const cv = makeCv({
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar",
        dates: "Jan 2022 – Dec 2025",
        location: "",
        bullets: ["Cut vendor invoice turnaround by 40% across regional hubs."],
      },
    ],
  })

  // Missing previousVersionText -> skips and says so
  const skipped = runCvScreensWithMeta(cv, { now: FIXED_NOW })
  assert.equal(skipped.findings.filter(f => f.category === "contradicted-figure").length, 0)
  assert.equal(skipped.skippedScreens.length, 1)
  assert.equal(skipped.skippedScreens[0]!.screen, "contradicted-figure")
  assert.match(skipped.skippedScreens[0]!.reason, /no earlier CV version loaded/i)

  // Previous version had 25% on the same line -> flags and quotes both
  const prevText = "• Cut vendor invoice turnaround by 25% across regional hubs."
  const contradicted = runCvScreensWithMeta(cv, { now: FIXED_NOW, previousVersionText: prevText })
  assert.equal(contradicted.skippedScreens.length, 0)
  const hit = contradicted.findings.find(f => f.category === "contradicted-figure")
  assert.ok(hit)
  assert.match(hit.detail, /40%/)
  assert.match(hit.detail, /25%/)

  // Matching figure -> clean
  const consistent = runCvScreens(cv, {
    now: FIXED_NOW,
    previousVersionText: "• Cut vendor invoice turnaround by 40% across regional hubs.",
  })
  assert.equal(consistent.filter(f => f.category === "contradicted-figure").length, 0)

  // previousVersionTextFor picks preceding baseline from loaded versions list
  const v1 = {
    id: 10,
    user_version_number: 1,
    kind: "baseline_upload",
    job_id: null,
    parent_version_id: null,
    body_text: prevText,
    cv_structured: null,
    hidden_items: [],
  } as unknown as CVVersion
  const v2 = {
    id: 11,
    user_version_number: 2,
    kind: "baseline_upload",
    job_id: null,
    parent_version_id: 10,
    body_text: "• Cut vendor invoice turnaround by 40% across regional hubs.",
    cv_structured: cv,
    hidden_items: [],
  } as unknown as CVVersion
  assert.equal(previousVersionTextFor([v2], 11, null), null)
  assert.equal(previousVersionTextFor([v2, v1], 11, null), prevText)
})

// ── Screen 6: Duplicate win ──────────────────────────────────────────────────

test("Screen 6 (duplicate-win): flags near-identical achievement across two roles, not distinct work", () => {
  const dup = makeCv({
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar",
        dates: "Jan 2024 – Dec 2025",
        location: "",
        bullets: ["Automated monthly vendor reconciliation workflow, cutting settlement errors by 34%."],
      },
      {
        role: "Operations Analyst",
        company: "Harbor",
        dates: "Jan 2022 – Dec 2023",
        location: "",
        bullets: ["Automated the monthly vendor reconciliation workflow to cut settlement errors 28%."],
      },
    ],
  })
  const hit = runCvScreens(dup, { now: FIXED_NOW }).find(f => f.category === "duplicate-win")
  assert.ok(hit)
  assert.match(hit.detail, /Northstar/)

  const distinct = makeCv({
    experience: [
      dup.experience[0]!,
      {
        role: "Operations Analyst",
        company: "Harbor",
        dates: "Jan 2022 – Dec 2023",
        location: "",
        bullets: ["Redesigned warehouse slotting layout, lifting daily pallet throughput by 19%."],
      },
    ],
  })
  assert.equal(
    runCvScreens(distinct, { now: FIXED_NOW }).filter(f => f.category === "duplicate-win").length,
    0,
  )
})

// ── Screen 7: Course as cert ─────────────────────────────────────────────────

test("Screen 7 (course-as-cert): flags MOOCs and courses, keeps accredited certifications clean", () => {
  const withCourse = makeCv({
    certs: [
      "Google Data Analytics — Coursera",
      "AWS Certified Solutions Architect – Associate",
    ],
  })
  const hits = runCvScreens(withCourse, { now: FIXED_NOW }).filter(f => f.category === "course-as-cert")
  assert.equal(hits.length, 1)
  assert.match(hits[0]!.detail, /Coursera/)

  const clean = makeCv({
    certs: ["AWS Certified Solutions Architect – Associate", "CFA Level II"],
  })
  assert.equal(
    runCvScreens(clean, { now: FIXED_NOW }).filter(f => f.category === "course-as-cert").length,
    0,
  )
})

// ── Screen 8: Stale period ───────────────────────────────────────────────────

test("Screen 8 (stale-period): flags 'in N months' inside a role > N + 6 months, spares anchored 'in the first N months'", () => {
  const stale = makeCv({
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar",
        dates: "Jan 2024 – Jun 2025", // 18 months (> 10 + 6)
        location: "",
        bullets: ["Cut inbound dock wait time 35% in 10 months."],
      },
    ],
  })
  const hit = runCvScreens(stale, { now: FIXED_NOW }).find(f => f.category === "stale-period")
  assert.ok(hit)
  assert.match(hit.detail, /in 10 months/)
  assert.match(hit.detail, /18-month/)

  // Role is 14 months (<= 10 + 6) -> clean
  const fresh = makeCv({
    experience: [
      { ...stale.experience[0]!, dates: "Jan 2024 – Feb 2025" },
    ],
  })
  assert.equal(
    runCvScreens(fresh, { now: FIXED_NOW }).filter(f => f.category === "stale-period").length,
    0,
  )

  // Anchored "in the first 10 months" -> clean even in a 24-month role
  const anchored = makeCv({
    experience: [
      {
        ...stale.experience[0]!,
        dates: "Jan 2024 – Dec 2025",
        bullets: ["Cut inbound dock wait time 35% in the first 10 months."],
      },
    ],
  })
  assert.equal(
    runCvScreens(anchored, { now: FIXED_NOW }).filter(f => f.category === "stale-period").length,
    0,
  )
})

// ── Screen 9: Unanswered ask (JD-only) ───────────────────────────────────────

test("Screen 9 (unanswered-ask): reuses coverage panel gaps on a job CV and clears when added to live CV", () => {
  const cv = makeCv({ skills_line: "SQL, Python, Forecasting" })
  const coverageRows = [
    { requirement: "SQL", status: "covered", source: "cv", story_pointer: "" },
    { requirement: "Snowflake", status: "gap", source: "cv", story_pointer: "" },
    {
      requirement: "Dispatch automation",
      status: "covered",
      source: "cv",
      story_pointer: cv.experience[0]!.bullets[1]!,
    },
  ]

  // Master CV never runs Screen 9
  assert.equal(
    runCvScreens(cv, { now: FIXED_NOW }).filter(f => f.category === "unanswered-ask").length,
    0,
  )

  // Job CV surfaces the "Snowflake" gap
  const jobHits = runCvScreens(cv, { now: FIXED_NOW, job: { coverageRows } })
    .filter(f => f.category === "unanswered-ask")
  assert.equal(jobHits.length, 1)
  assert.match(jobHits[0]!.detail, /Snowflake/)

  // Hiding the bullet that proved "Dispatch automation" turns it into a live gap
  const hiddenBulletIid = itemId("exp_bullet", 1, cv.experience[0]!.bullets[1]!)
  const withHidden = runCvScreens(cv, {
    now: FIXED_NOW,
    hiddenIids: new Set([hiddenBulletIid]),
    job: { coverageRows },
  }).filter(f => f.category === "unanswered-ask")
  assert.equal(withHidden.length, 2)

  // Typing "Snowflake" into skills_line clears the finding immediately
  const answered = makeCv({ skills_line: "SQL, Python, Snowflake, Forecasting" })
  assert.equal(
    runCvScreens(answered, { now: FIXED_NOW, job: { coverageRows } })
      .filter(f => f.category === "unanswered-ask").length,
    0,
  )
})

// ── Screen 10: Years claimed ─────────────────────────────────────────────────

test("Screen 10 (years-claimed): flags summary or header claiming more years than merged role dates sum to", () => {
  const overclaimed = makeCv({
    summary: "Operations manager with 6+ years of experience scaling regional logistics.",
    experience: [
      {
        role: "Operations Manager",
        company: "Northstar",
        dates: "Jan 2023 – Dec 2025", // 36 months
        location: "",
        bullets: ["Cut freight spend 18%."],
      },
      {
        role: "Operations Analyst",
        company: "Harbor",
        dates: "Jan 2021 – Dec 2022", // 24 months -> total 60 months = 5 years
        location: "",
        bullets: ["Automated weekly KPI pack, saving 6 hours a week."],
      },
    ],
  })
  const hit = runCvScreens(overclaimed, { now: FIXED_NOW }).find(f => f.category === "years-claimed")
  assert.ok(hit)
  assert.match(hit.detail, /6\+ years/)
  assert.match(hit.detail, /5 years/)

  // Honest 5+ years over the same 5-year history -> clean
  const honest = makeCv({
    ...overclaimed,
    summary: "Operations manager with 5+ years of experience scaling regional logistics.",
  })
  assert.equal(
    runCvScreens(honest, { now: FIXED_NOW }).filter(f => f.category === "years-claimed").length,
    0,
  )
})

// ── Single rail pipeline integration ─────────────────────────────────────────

test("All screen findings flow through buildFixes and buildIssues with free briefs and mobile section routing", () => {
  const cv = makeCv({
    contact: {
      name: "Asha",
      title: "Product Director",
      email: "asha@example.com",
      phone: "+91 90000 00000",
      location: "Pune, India",
      linkedin: "",
    },
    summary: "Operations leader with 8+ years of experience across logistics.",
    certs: ["Python for Everybody — Coursera"],
  })
  const findings = runCvScreens(cv, {
    now: FIXED_NOW,
    job: {
      jobCity: "Bengaluru",
      locationMode: "onsite",
      coverageRows: [{ requirement: "Kubernetes", status: "gap" }],
    },
  })
  const fixes = buildFixes(cv, findings)
  const issues = buildIssues({ cv, fixes, atsChecks: [], sectionInvites: false })

  const categories = new Set(issues.map(i => i.fix?.category))
  assert.ok(categories.has("location-mismatch"))
  assert.ok(categories.has("unsupported-title"))
  assert.ok(categories.has("course-as-cert"))
  assert.ok(categories.has("unanswered-ask"))
  assert.ok(categories.has("years-claimed"))

  for (const issue of issues) {
    assert.ok(issue.brief.reasons.length > 0)
    assert.ok(issue.brief.example?.before && issue.brief.example?.after)
  }

  assert.equal(sectionOf(issues.find(i => i.fix?.category === "location-mismatch")!), "contact")
  assert.equal(sectionOf(issues.find(i => i.fix?.category === "course-as-cert")!), "certifications")
  assert.equal(sectionOf(issues.find(i => i.fix?.category === "unanswered-ask")!), "skills")
  assert.equal(sectionOf(issues.find(i => i.fix?.category === "years-claimed")!), "summary")
})
