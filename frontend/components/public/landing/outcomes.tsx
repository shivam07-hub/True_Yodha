"use client"

import type { ReactNode } from "react"
import { LINKEDIN_PATH } from "../linkedin"
import { uploadDestination, type RolePick } from "./role-picker"
import { SectionTitle } from "./section-title"
import { LandingUploadButton } from "./upload-button"

export interface OutcomePyramidTier {
  id: "selected" | "applied" | "tailored" | "base"
  rung: string
  stage: string
  evidence: string
  widthPct: number
}

export interface FeaturedOutcome {
  name: string
  tierLabel: string
  roleLine: string
  educationLine: string
  artefact: string
  quote: string
  linkedinUrl: string | null
}

export interface CohortVoice {
  rungLabel: string
  quote: string
  attribution: string
}

/**
 * Top-down career pyramid: selection at the apex, fed by portal applications,
 * role-tailored CVs, and base CV gap rework underneath.
 */
export const OUTCOME_PYRAMID_TIERS: readonly OutcomePyramidTier[] = [
  {
    id: "selected",
    rung: "01",
    stage: "Selected in target roles",
    evidence: "Strategy, Operations, Founding Tech Lead & Analytics roles converted",
    widthPct: 60,
  },
  {
    id: "applied",
    rung: "02",
    stage: "Shortlisted & applied on MNC portals",
    evidence: "Direct applications across Monitor Deloitte, CRISIL, Goldman Sachs, Siemens & DBS Bank",
    widthPct: 74,
  },
  {
    id: "tailored",
    rung: "03",
    stage: "Job-tailored CVs built",
    evidence: "One role-specific CV per opening · 68% built by Finlatics learners",
    widthPct: 87,
  },
  {
    id: "base",
    rung: "04",
    stage: "Base CV reworked & gap-scored",
    evidence: "536+ CVs benchmarked on Myro · 664 Finlatics learners · nearly 5,000 CVs reviewed",
    widthPct: 100,
  },
]

export const FEATURED_OUTCOMES: readonly FeaturedOutcome[] = [
  {
    name: "Ayush Kumar Pathak",
    tierLabel: "Selected · Strategy & BD",
    roleLine: "MT, Corporate Strategy & Business Development, NeoLiv",
    educationLine: "MBA, MDI Gurgaon · B.Tech, MIT Manipal",
    artefact: "3 CV passes on Myro · Myro Score 14.0 → 32.4",
    quote:
      "My B-school CV packed family business ops, UPSC, and real-estate deals onto one page with no single thread. Three passes on Myro took my score from 14 to 32.4, tightened every bullet around process design, Python pipeline automation, and IRR deal models, and helped me land my Strategy & Business Development role at NeoLiv.",
    linkedinUrl: "https://www.linkedin.com/in/pathakayush1997",
  },
  {
    name: "Vishal Trivedi",
    tierLabel: "Selected · Operations Manager",
    roleLine: "Manager – Cancellation & Refund, Care Health Insurance",
    educationLine: "Top 2 in dept · Leadership training · B.E., SRIT Jabalpur",
    artefact: "Base Ops CV rebuilt + Tailored Payments Ops CV",
    quote:
      "I had real numbers (2,000+ refund cases and a 25% cut in turnaround time), yet my resume read like a routine support log. Reworking my base CV and tailoring a dedicated Payments Operations version around SLA controls, SQL, and root-cause analysis turned that experience into a sharp Manager-level profile at Care Health Insurance.",
    linkedinUrl: null,
  },
  {
    name: "Raj Kishore",
    tierLabel: "Selected · Founding Tech Lead",
    roleLine: "Founding Team Member & Lead Developer, Advaya Platforms",
    educationLine: "Ex-Knight Fintech, ICICI Lombard · B.Tech, MIT Manipal",
    artefact: "5-yr Engineering CV reframed around enterprise fintech scale",
    quote:
      "Most developer CVs list frameworks and bury business scale. Restructuring my profile with Myro reframed five years of fintech engineering around outcomes (three live NBFC enterprise integrations, 60% faster releases, and a ₹10 lakh crore treasury migration), anchoring my step up into Founding Tech Lead at Advaya Platforms.",
    linkedinUrl: null,
  },
  {
    name: "Adarsh Mohan",
    tierLabel: "Shortlisted & Applied · Senior Analytics",
    roleLine: "Analytics Lead / Consultant, Evalueserve",
    educationLine: "Ex-EXL Service · B.Tech IT, MIT Manipal",
    artefact: "9 high-fit MNC roles shortlisted · Applied to Monitor Deloitte & Siemens",
    quote:
      "After five years in analytics across EXL and Evalueserve, job boards kept surfacing stale or mismatched roles. Myro scored my Python, SQL, and Tableau stack against live verified MNC career pages, so I could shortlist nine high-fit roles and apply straight to teams like Monitor Deloitte and Siemens.",
    linkedinUrl: "https://www.linkedin.com/in/adarshmohan/",
  },
]

export const COHORT_VOICES: readonly CohortVoice[] = [
  {
    rungLabel: "Live MNC Portals",
    quote: "Live scraping directly from company career portals: never change this, it is your greatest advantage.",
    attribution: "Media & Journalism candidate · June cohort",
  },
  {
    rungLabel: "Gap → Skill Prep",
    quote: "Turns a rejection signal into a clear skill-gap and learning path right after the CV score.",
    attribution: "Engineering intern candidate · June cohort",
  },
]

export function OutcomePyramidSection({ action }: { action?: ReactNode }) {
  return (
    <section className="lp-chapter" data-bridge-step aria-label="Outcomes across the career pyramid">
      <div className="lp-wrap">
        <div className="lp-section-head">
          <SectionTitle>From first CV pass to the job offer</SectionTitle>
          <p className="lp-section-sub">
            Selection sits at the top of the pyramid: fix the base CV, tailor one per role, apply on the company portal, convert the call.
          </p>
        </div>

        <ol className="lp-pyramid" role="list">
          {OUTCOME_PYRAMID_TIERS.map((tier, idx) => (
            <li
              key={tier.id}
              className="lp-pyramid-tier"
              data-tier={tier.id}
              style={{ ["--lp-tier-w" as string]: `${tier.widthPct}%` }}
            >
              <div className="lp-pyramid-head">
                <span className="lp-pyramid-rung">
                  {idx === 0 ? <span aria-hidden="true">▲ </span> : null}
                  {tier.rung}
                </span>
                <span className="lp-pyramid-stage">{tier.stage}</span>
              </div>
              <p className="lp-pyramid-evidence">{tier.evidence}</p>
            </li>
          ))}
        </ol>

        <div className="lp-outcomes-grid">
          {FEATURED_OUTCOMES.map((person) => (
            <figure key={person.name} className="lp-outcome-card">
              <figcaption className="lp-outcome-head">
                <span className="lp-outcome-tier">{person.tierLabel}</span>
                <h3 className="lp-outcome-name">
                  {person.linkedinUrl ? (
                    <a
                      href={person.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${person.name} on LinkedIn`}
                    >
                      {person.name}
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        <path fill="currentColor" d={LINKEDIN_PATH} />
                      </svg>
                    </a>
                  ) : (
                    <span>{person.name}</span>
                  )}
                </h3>
                <p className="lp-outcome-role">{person.roleLine}</p>
                <p className="lp-outcome-edu">{person.educationLine}</p>
                <p className="lp-outcome-artefact">{person.artefact}</p>
              </figcaption>
              <blockquote className="lp-outcome-quote">
                <p>&ldquo;{person.quote}&rdquo;</p>
              </blockquote>
            </figure>
          ))}
        </div>

        <ul className="lp-cohort-voices" role="list">
          {COHORT_VOICES.map((voice) => (
            <li key={voice.rungLabel} className="lp-cohort-voice">
              <span className="lp-cohort-tag">{voice.rungLabel}</span>
              <p className="lp-cohort-quote">&ldquo;{voice.quote}&rdquo;</p>
              <span className="lp-cohort-by">{voice.attribution}</span>
            </li>
          ))}
        </ul>

        {action ? <div className="lp-chapter-action">{action}</div> : null}
      </div>
    </section>
  )
}

interface LandingOutcomesProps {
  pick: RolePick | null
}

export function LandingOutcomes({ pick }: LandingOutcomesProps) {
  return (
    <OutcomePyramidSection
      action={
        <LandingUploadButton source="landing_outcomes" destination={uploadDestination(pick)}>
          Upload CV
        </LandingUploadButton>
      }
    />
  )
}
