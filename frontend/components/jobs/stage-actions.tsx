"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import type { ApplyIntentSurface, FeedbackSurface, JobFeedItem } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { CapturePill } from "@/components/jobs/capture-pill"
import { ApplyAction } from "@/components/jobs/apply-action"
import { ShareJobButton } from "@/components/market/share-job-button"
import { companyHref } from "@/components/companies/company-link"
import { STAGE_MOVE, prepRoomHref, tailorHref, type CardStage } from "@/lib/jobs/stage-move"
import "./card-actions.css"

export interface StageActionsJob {
  job_id: string
  title: string
  company: string | null
  source_url?: string | null
  listing_venue?: "career_page" | "myro" | null
  listing_confidence?: "active" | "uncertain" | "closed" | null
}

/**
 * The card's action row, the same on every tab of One Home (#73 H2). The main
 * button is the one filled accent and follows the job's own stage: Tailor CV
 * (new, saved) → Apply (tailored) → Prep for interview (applied). Every quiet
 * control carries a word, not only a glyph.
 *
 * A Myro-hosted post applies in-app, so its Apply shows from the start, and a
 * tailored one does not reopen the editor beside it.
 */
export function StageActions({
  token,
  stage,
  job,
  surface,
  intentSurface,
  onTailor,
  onSkip,
  onSave,
  onRemove,
  shareJob,
  extra,
}: {
  token: string
  stage: CardStage
  job: StageActionsJob
  surface: FeedbackSurface
  intentSurface: ApplyIntentSurface
  /** Opens the editor for this job. A new job is saved first by the caller. */
  onTailor: () => void
  /** New jobs: not interested. */
  onSkip?: () => void
  /** New jobs: keep it in Saved. */
  onSave?: () => void
  /** Saved and tailored jobs: take it off the person's list, undoably. */
  onRemove?: () => void
  /** New jobs only: the feed row it came from. */
  shareJob?: JobFeedItem
  /** Note, Fix name: controls only a collected job has. */
  extra?: ReactNode
}) {
  const move = STAGE_MOVE[stage]
  const hosted = job.listing_venue === "myro"
  const label = `${job.title}${job.company ? ` at ${job.company}` : ""}`
  const apply = (primary: boolean) => (
    <ApplyAction
      token={token}
      job={job}
      surface={surface}
      intentSurface={intentSurface}
      className={`tm-triage-btn ${primary ? "tm-triage-tailor" : "tm-triage-skip"}`}
      hidden={job.listing_confidence === "closed"}
    />
  )

  return (
    <>
      {stage === "new" && onSkip ? (
        <Button
          variant="dismiss"
          size="md"
          aria-label={`Not interested in ${label}`}
          onClick={(e) => { e.stopPropagation(); onSkip() }}
          className="tm-triage-btn tm-triage-skip tm-dismiss-action"
        >
          <span aria-hidden>✕</span> Skip
        </Button>
      ) : null}
      {(stage === "saved" || stage === "tailored") && onRemove ? (
        <Button
          variant="dismiss"
          size="md"
          aria-label={`Remove ${label} from your jobs`}
          onClick={(e) => { e.stopPropagation(); onRemove() }}
          className="tm-triage-btn tm-triage-skip tm-dismiss-action"
        >
          <span aria-hidden>✕</span> Remove
        </Button>
      ) : null}
      {stage === "new" && onSave ? <CapturePill status="rest" onSave={onSave} label={label} /> : null}
      {extra}

      {move === "tailor" ? (
        <>
          {stage === "saved" || hosted ? apply(false) : null}
          <Button
            variant="solid"
            size="md"
            aria-label={`Tailor CV for ${label}`}
            onClick={(e) => { e.stopPropagation(); onTailor() }}
            className="tm-triage-btn tm-triage-tailor"
          >
            Tailor CV
          </Button>
        </>
      ) : null}

      {move === "apply" ? (
        <>
          {hosted ? null : (
            <Link
              href={tailorHref(job.job_id)}
              onClick={(e) => e.stopPropagation()}
              className="tm-triage-btn tm-triage-skip"
            >
              Open tailored CV
            </Link>
          )}
          {apply(true)}
        </>
      ) : null}

      {move === "prep" ? (
        <Link
          href={prepRoomHref(job.job_id)}
          onClick={(e) => e.stopPropagation()}
          className="tm-triage-btn tm-triage-tailor"
        >
          Prep for interview
        </Link>
      ) : null}

      {move === "more" ? (
        <a
          href={job.company ? companyHref(job.company) : "/market"}
          target={job.company ? "_blank" : undefined}
          rel={job.company ? "noopener noreferrer" : undefined}
          onClick={(e) => e.stopPropagation()}
          className="tm-triage-btn tm-triage-skip"
        >
          {job.company ? `More at ${job.company}` : "Find similar roles"} ↗
        </a>
      ) : null}

      {stage === "new" && shareJob ? <ShareJobButton job={shareJob} /> : null}
    </>
  )
}
