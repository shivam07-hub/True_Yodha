/**
 * content-check-explainers — the authored "why this check exists" copy (grill Q6).
 *
 * Static, free, instant: understanding WHY a fix matters is part of the trust
 * surface, so it can never cost a coin or wait on an LLM. One authored blurb per
 * content-check category, sourced from the Myro CV playbook (the same shelf that
 * grounds the rewrite, #32). This is the check-LEVEL "why"; the instance-level
 * citation ("per the Google XYZ formula…") already ships on the rewrite path via
 * #32's `citations` chip — this module does NOT duplicate that.
 *
 * 2026-08-25: added `example`. The Resume Worded teardown's pattern 9 pairs the
 * explanation with a written before/after, and that pair does more work than the
 * prose — a user who sees one good line usually fixes the next twelve themselves,
 * faster than the model and without spending anything. It also makes Mentor
 * optional rather than compulsory, which was the whole complaint: every route
 * from "something is wrong" to "here is what is wrong" used to run through an
 * LLM call.
 *
 * 2026-08-26: the examples were REWRITTEN. The first pass was drafted off the
 * CV that was open in the test harness, so every `before` carried that user's
 * own employers and domain — one of them was a verbatim copy of his own bullet.
 * Sitting two lines under the real line, an example that names your employer
 * does not read as an example; it reads as a garbled quote of your CV, and the
 * first thing the user did was go looking for a line he had never written.
 *
 * So: no proper nouns, no employer, no industry that could belong to a specific
 * reader. Each pair changes exactly ONE thing — the defect being explained — so
 * the transformation is the only thing on show. buildIssues additionally drops
 * any example that collides with a line in the CV in front of the user, which
 * makes the failure mode structurally impossible rather than merely unlikely.
 *
 * Also added ATS_EXPLAINERS. Failing machine-readability rows now sit in the same
 * queue as content fixes (hierarchy redesign §4.4), so they owe the reader the
 * same free "why" — a row you cannot act on and cannot understand is worse than
 * no row.
 *
 * Voice: recruiter's-eye, plain, no jargon (feedback_minimal_ui_words). Every
 * claim here is one a recruiter or an ATS parser would actually make. Nothing in
 * this file is generated.
 */
import type { ContentCategory } from "./content-checks"

export interface CheckExample {
  before: string
  after: string
}

export interface CheckExplainer {
  /** Collapsed accordion header. */
  title: string
  /** Expanded reasons — terse, recruiter-POV. */
  reasons: string[]
  /** The same defect, fixed, written out. Authored — never model output. */
  example: CheckExample
}

export const CHECK_EXPLAINERS: Record<ContentCategory, CheckExplainer> = {
  buzzword: {
    title: "Why cut buzzwords",
    reasons: [
      "Everyone claims them, so a recruiter reads past them.",
      "They assert instead of prove — show the work, not the label.",
      "They eat space a real achievement could use.",
    ],
    example: {
      before: "A results-driven team player who thinks outside the box.",
      after: "Cut onboarding time from 9 days to 3 by rewriting the setup guide.",
    },
  },
  "weak-verb": {
    title: "Why not lead with a duty",
    reasons: [
      '"Responsible for" describes the job, not what you did with it.',
      "Open with the result and a strong verb — the recruiter sees impact first.",
    ],
    example: {
      before: "Responsible for the weekly release checklist.",
      after: "Ran the weekly release checklist, cutting failed deploys from 6 a month to 1.",
    },
  },
  unquantified: {
    title: "Why add a number",
    reasons: [
      "A number turns a claim into evidence a recruiter can trust.",
      "Scale, speed, or money makes the line concrete and comparable.",
      "If you don't have the exact figure, an honest estimate still beats none.",
    ],
    example: {
      // The ONLY difference is the number — the defect being explained, and
      // nothing else, so the reader sees exactly what the fix costs them.
      before: "Rebuilt the signup flow with the design team.",
      after: "Rebuilt the signup flow with the design team, lifting completion from 54% to 71%.",
    },
  },
  "scope-only": {
    title: "Why pair size with what changed",
    reasons: [
      "Team counts, event totals, and years describe the seat you sat in.",
      "Pair the size with the result it produced — cost cut, time saved, revenue won, or adoption gained.",
    ],
    example: {
      before: "Ran 40 onboarding workshops for 600 enterprise users.",
      after: "Ran 40 onboarding workshops for 600 users, lifting 30-day activation from 48% to 74%.",
    },
  },
  repetition: {
    title: "Why vary the phrasing",
    reasons: [
      "The same phrase twice reads as filler and dulls both lines.",
      "Different words let more of your range show.",
    ],
    example: {
      before: "Led the migration for the retail team. Led the migration for the finance team.",
      after: "Led the retail migration. Repeated it for finance in half the time.",
    },
  },
  "misplaced-section": {
    title: "Why separate achievements from summary",
    reasons: [
      "Recruiters read the summary for your role, years, and domain.",
      "Awards, scholarships, and campus roles stand out under Achievements and survive job tailoring.",
    ],
    example: {
      before: "Product analyst with 3 years in payments. Fest coordinator; state-level swimmer; merit scholarship.",
      after: "Summary: Product analyst with 3 years in payments. · Achievements: Fest coordinator; State-level swimmer; Merit scholarship.",
    },
  },
  "location-mismatch": {
    title: "Why match the job's city",
    reasons: [
      "Recruiters filter by city first when a posting asks for an office presence.",
      "If you plan to relocate, write 'Open to <city>' in your header or summary so the screen keeps you in.",
    ],
    example: {
      before: "Pune, India",
      after: "Pune, India · Open to Bengaluru",
    },
  },
  "unsupported-title": {
    title: "Why ground your header title",
    reasons: [
      "Recruiters check the title under your name against the roles you actually held.",
      "Use a title your work history supports, then name your target direction in the summary.",
    ],
    example: {
      before: "Product Manager (with only Business Analyst roles listed)",
      after: "Senior Business Analyst · Product & Analytics",
    },
  },
  "role-overlap": {
    title: "Why mark concurrent roles",
    reasons: [
      "Two overlapping date ranges look like a typo during background verification.",
      "If one role ran part-time, advisory, or alongside the other, say so on the role line.",
    ],
    example: {
      before: "Operations Lead · Jan 2023 – Mar 2024  |  Growth Advisor · Jun 2023 – Feb 2024",
      after: "Operations Lead · Jan 2023 – Mar 2024  |  Growth Advisor (Part-time, concurrent) · Jun 2023 – Feb 2024",
    },
  },
  "restated-figure": {
    title: "Why state each figure once",
    reasons: [
      "Repeating the same number across roles makes one win read like three separate claims.",
      "Keep the headline figure on the role that earned it and give the other lines their own measure.",
    ],
    example: {
      before: "Role 1: Closed ₹4.5Cr in enterprise renewals. · Role 2: Managed ₹4.5Cr renewal book.",
      after: "Role 1: Closed ₹4.5Cr in enterprise renewals at 94% retention. · Role 2: Cut renewal cycle from 45 days to 28.",
    },
  },
  "contradicted-figure": {
    title: "Why reconcile changed figures",
    reasons: [
      "Employers keep earlier CV versions on file across rounds and referrals.",
      "Pick the verified figure and keep it consistent across versions.",
    ],
    example: {
      before: "Earlier version: Cut invoice processing lag by 25%. · Current draft: Cut invoice processing lag by 40%.",
      after: "Cut invoice processing lag by 25% across all regional vendors.",
    },
  },
  "duplicate-win": {
    title: "Why assign an achievement to one role",
    reasons: [
      "The same achievement under two roles makes a careful reader doubt both entries.",
      "Keep the win under the role where it happened and use the freed line for distinct work.",
    ],
    example: {
      before: "Role A: Automated monthly reconciliation, saving 18 hours a month. · Role B: Automated monthly reconciliation to save 18 hours.",
      after: "Role A: Automated monthly reconciliation, saving 18 hours a month. · Role B: Built vendor exception alerts, cutting late payouts 35%.",
    },
  },
  "course-as-cert": {
    title: "Why keep courses out of certifications",
    reasons: [
      "Certifications imply an accredited exam an employer can verify by credential ID.",
      "Self-paced classes and platform courses belong under Education coursework or off the sheet.",
    ],
    example: {
      before: "Certifications: SQL for Data Science — Online Course",
      after: "Certifications: Certified Cloud Data Engineer (Credential #8841)",
    },
  },
  "stale-period": {
    title: "Why update relative timeframes",
    reasons: [
      "A phrase like 'in 6 months' goes stale once your tenure in that role runs much longer.",
      "Anchor the result to the launch window ('in the first 6 months') or state the sustained rate.",
    ],
    example: {
      before: "Grew self-serve signups 32% in 6 months (inside a 24-month role).",
      after: "Grew self-serve signups 32% in the first 6 months, holding churn under 3% over two years.",
    },
  },
  "unanswered-ask": {
    title: "Why answer every core JD ask",
    reasons: [
      "Recruiters scan for the posting's required terms before reading full bullets.",
      "Surface real work that proves this ask, or concede the gap knowingly before you apply.",
    ],
    example: {
      before: "Skills and bullets mention analytics dashboards, while the JD requires SQL cohort retention.",
      after: "Built weekly SQL cohort retention tables, lifting 90-day repeat usage from 31% to 44%.",
    },
  },
  "years-claimed": {
    title: "Why match claimed years to role dates",
    reasons: [
      "Recruiters add up your role dates first and compare the sum against your summary headline.",
      "Claim only the years your dated roles show, or add the missing earlier role dates.",
    ],
    example: {
      before: "Summary: Operations lead with 6+ years of experience (dated roles total 4.5 years).",
      after: "Summary: Operations lead with 4.5 years across supply chain and vendor ops.",
    },
  },
}

/**
 * Why a failing machine-readability check costs the user, keyed by the check's
 * own provenance tag. Plain mechanics, not recruiter psychology — an ATS is a
 * parser, and saying so is more honest than dressing it up.
 */
export const ATS_EXPLAINERS: Record<string, string[]> = {
  "section headings": [
    "Parsers look for standard headings to know where experience ends and education starts.",
    "A section it can't find is a section it files as blank.",
  ],
  contact: [
    "The parser copies these straight into the recruiter's system.",
    "A missing field is a candidate they can read but cannot reply to.",
  ],
  dates: [
    "Unreadable dates break the tenure calculation most filters sort on.",
    "A role with no parseable range can drop out of a date-filtered search.",
  ],
  filename: [
    "The filename travels with the file and is often the first thing a human sees.",
    "Special characters break some upload forms outright.",
  ],
  spelling: [
    "A typo in a skill name means the keyword search never finds it.",
    "It is the cheapest thing on this page to fix and the most expensive to leave.",
  ],
  layout: [
    "Multi-column and image-based layouts scramble in a text extractor.",
  ],
}

/** Why an empty section is worth filling. Optional by definition — these say
 *  what the section buys, never that it is required. */
export const SECTION_EXPLAINERS: Record<string, string[]> = {
  skills: [
    "The skills line is what a keyword search matches against first.",
    "It is also where a reader checks their shortlist in three seconds.",
  ],
  education: [
    "Some filters require a degree field before a CV reaches a human.",
  ],
  achievements: [
    "Leadership roles, awards, scholarships, and competitions belong under their own heading.",
  ],
  certs: [
    "Worth a line only when a certificate names a tool the job asks for.",
  ],
}
