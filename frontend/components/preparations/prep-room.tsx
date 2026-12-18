"use client"

/**
 * PrepRoom — one application, walked as four steps (Unified Prep v2, 2b).
 *
 *   ring + "Step 1 clear — you're on step 2 of 4"
 *   1 Evidence · 2 Skill level · 3 Rehearsal · 4 Day-of brief
 *
 * The same four steps the rail shows as pips, from the same read. The panels
 * that used to be free-standing sections are now the bodies of their steps —
 * the work did not change, its order became legible.
 *
 * Deviation from 2b, deliberate: the ledger the design does not draw — the raw
 * JD, Reach, the CV of record and notes — stays below the ladder. 2b is a
 * drawing of the ladder, not an instruction to delete the room's floor.
 */

import * as React from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown } from "lucide-react"
import {
  cv as cvApi,
  type ApplicationResponse,
  type ApplicationStatus,
  type LadderRoom,
  type LadderTotals,
} from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { formatDate } from "@/lib/format"
import { displayJobTitle } from "@/lib/jobs/clean-title"
import "@/components/dashboard/dashboard.css"
import { latestCVVersionForJob } from "@/lib/cv/workspace"
import { CompanyAvatar, STAGE_META } from "@/components/cv/builder/library-shared"
import { StatusPicker } from "@/components/cv/pipeline/StatusPicker"
import { NotesEditor } from "@/components/cv/pipeline/NotesEditor"
import { useTrackerBoard } from "@/components/cv/pipeline/useTrackerBoard"
import { ReachSection } from "@/components/dashboard/reach-section"
import { Button } from "@/components/ui/button"
import { daysInStage, roomStage, needsStageCheck, followUpLine, STEP_LABELS } from "./prep-model"
import { CoveragePanel } from "./coverage-panel"
import { RehearsePanel } from "./rehearse-panel"
import { BriefCard } from "./brief-card"
import { ClosingPanel } from "./closing-panel"
import { HumanCheckLine } from "@/components/apply-pack/human-check-line"
import { PackOffer } from "@/components/apply-pack/pack-offer"
import { useHumanChecks } from "@/components/apply-pack/use-human-checks"
import { LevelRows, nextLevel, type PracticeRequest } from "./level-rows"
import { StepCard, CLEAR } from "./step-card"
import { pickUpskillFocus } from "./prep-actions-model"
import { JobApplyBottomDock, JobApplyLaneCard, UpskillLaneCard } from "./prep-action-deck"
import type { ShelfRow } from "./training-shelf"

const RING_CIRCUMFERENCE = 195

export function ReadinessRing({ pct, size = 76 }: { pct: number; size?: number }) {
  const filled = Math.round((RING_CIRCUMFERENCE * Math.max(0, Math.min(100, pct))) / 100)
  return (
    <svg width={size} height={size} viewBox="0 0 76 76" className="prp-ring" aria-hidden>
      <circle cx="38" cy="38" r="31" fill="none" strokeWidth="6" className="prp-ring-track" />
      <circle
        cx="38" cy="38" r="31" fill="none" strokeWidth="6" strokeLinecap="round"
        className="prp-ring-fill"
        strokeDasharray={`${filled} ${RING_CIRCUMFERENCE}`}
        transform="rotate(-90 38 38)"
      />
      <text x="38" y="43" textAnchor="middle" className="prp-ring-text">{pct}%</text>
    </svg>
  )
}

/** 2b's four subs, stated with this room's own numbers where it has them.
 *  The drawing writes "All 9 requirements answered · 4 came free from your
 *  bank"; the second clause is not built — nothing counts which answers
 *  pre-dated this room — and a sub that guesses it would be the room claiming
 *  something its data cannot show. The counted half ships, the guess does not. */
function stepSubs(room: LadderRoom | undefined): string[] {
  const evidence = room?.evidence
  const rehearsal = room?.rehearsal
  return [
    evidence && evidence.total > 0
      ? evidence.answered >= evidence.total
        ? `All ${evidence.total} requirements answered`
        : `${evidence.answered} of ${evidence.total} requirements answered`
      : "Every requirement this job states, against the stories you have banked",
    "Practice 5-min skill drills or open matched Finlatics courses",
    rehearsal && rehearsal.total > 0
      ? `Your ${rehearsal.total} answers, asked back as interview questions`
      : "Your answers, asked back as the interview questions they become",
    "One page: lead-with stories, likely questions, a plan",
  ]
}

export function PrepRoom({
  token,
  app,
  room,
  totals,
  behind,
  training = [],
  onOpenRoom,
  onOpenProgram,
  initialStep = null,
  focusSkill = null,
}: {
  token: string
  app: ApplicationResponse
  room: LadderRoom | undefined
  totals: LadderTotals | undefined
  /** The room the cross-room footer sends people to. */
  behind: LadderRoom | null
  training?: readonly ShelfRow[]
  /** Open another room in place — same screen, same read, no route change.
   *  The href names the room and step; the shell reads both back off the URL. */
  onOpenRoom: (href: string) => void
  onOpenProgram?: (programId: string) => void
  /** `?step=N` — the step a cross-room link asked to open. */
  initialStep?: number | null
  /** `&skill=KEY` — the step-2 row a rail asks link opened on (ONE_PREP P4). */
  focusSkill?: string | null
}) {
  const { updateStatus, updateNotes } = useTrackerBoard("prep")
  const checksQ = useHumanChecks(token)
  const checkForJob = (checksQ.data ?? []).some((c) => c.kind === "cv_job" && c.job_id === app.job_id)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  // 2b draws two cards open at once — step 1 showing what is banked, step 2
  // showing the levels. One-at-a-time made reading the evidence cost the level
  // rows, so each card owns its own disclosure. `null` = the room has not been
  // touched yet and still shows its default.
  const [opened, setOpened] = React.useState<ReadonlySet<number> | null>(null)
  const [practiceReq, setPracticeReq] = React.useState<PracticeRequest | null>(null)
  const nonceRef = React.useRef(0)
  // A `?step=` link is a request, not a permanent mode: once the reader opens a
  // different card themselves, their choice wins.
  // The room no longer remounts between jobs, so anything the reader opened in
  // the last one has to be closed here or it leaks into the next.
  // A new step or skill asked for by a link is a new request, so it reopens
  // the default too.
  React.useEffect(() => {
    setOpened(null)
    setPickerOpen(false)
    setPracticeReq(null)
  }, [app.job_id, initialStep, focusSkill])
  const now = new Date()

  const stage = roomStage(app.status)
  const stageMeta = STAGE_META[app.status]
  const steps = room?.steps ?? [0, 0, 0, 0]
  const current = room?.current_step ?? 1
  // Until the user opens one themselves, the room opens the step it is on —
  // the answer to "what do I do next" should not need a click.
  const fallback = React.useMemo(
    () => new Set([initialStep ? initialStep - 1 : current - 1]),
    [initialStep, current],
  )
  const open = opened ?? fallback
  function toggleStep(index: number) {
    setOpened((prev) => {
      const next = new Set(prev ?? fallback)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }
  function openStep(stepNumber: number) {
    const idx = stepNumber - 1
    setOpened((prev) => {
      const next = new Set(prev ?? fallback)
      next.add(idx)
      return next
    })
  }
  function startDrillNow(skillKey: string, levelNumber: number) {
    // Focus Step 2 alone so the inline quiz opens right below the deck without
    // an open Step 1 Evidence list pushing it below the fold.
    setOpened(new Set([1]))
    nonceRef.current += 1
    setPracticeReq({ key: skillKey, level: levelNumber, nonce: nonceRef.current })
  }

  const versionsQ = useQuery({
    queryKey: dataKeys.cvVersions(null),
    queryFn: () => cvApi.versions.list(token, null),
    enabled: !!token,
    staleTime: 60 * 1000,
  })
  const cvVersion = latestCVVersionForJob(app.job_id, versionsQ.data?.versions ?? [])

  function pickStage(status: ApplicationStatus) {
    setPickerOpen(false)
    if (status !== app.status) updateStatus.mutate({ jobId: app.job_id, status })
  }

  const upskillFocus = React.useMemo(
    () => pickUpskillFocus(room?.levels ?? [], training),
    [room?.levels, training],
  )
  const followUp = stage === "applied" ? followUpLine(app, now) : null
  const stageCheck = stage === "applied" && needsStageCheck(app, now)
  const days = daysInStage(app, now)
  const subs = stepSubs(room)
  const startAt = nextLevel(room?.levels ?? [])
  const ctas = [undefined, startAt ? `Practice L${startAt}` : undefined, undefined, undefined]
  // Only steps 1 and 3 count anything. Step 2's state is the level rows and
  // step 4's is one artefact, so neither gets a tally it would have to invent.
  const counts = [room?.evidence, undefined, room?.rehearsal, undefined]
  const bodies = [
    <CoveragePanel key="c" token={token} jobId={app.job_id} />,
    <LevelRows
      key="l"
      rows={room?.levels ?? []}
      token={token}
      jobId={app.job_id}
      focusKey={focusSkill}
      requestedPractice={practiceReq}
      inlineCourses={upskillFocus.inlineCourses}
      onOpenProgram={onOpenProgram}
    />,
    <RehearsePanel key="r" token={token} jobId={app.job_id} />,
    <BriefCard key="b" token={token} jobId={app.job_id} />,
  ]

  return (
    <div className="prp-room">
      <div className="prp-room-head">
        <CompanyAvatar name={app.company ?? "?"} size={40} />
        <div className="prp-room-title">
          <h1 className="prp-room-role">{displayJobTitle(app.title, app.company)}</h1>
          <p className="prp-room-company">
            {app.company ?? "Unknown company"} · {stageMeta?.label ?? app.status} ·{" "}
            {days === 0 ? "today" : days === 1 ? "1 day in stage" : `${days} days in stage`}
            {cvVersion ? (
              <>
                {" · CV they have "}
                <Link href={`/cv?jobId=${encodeURIComponent(app.job_id)}`}>
                  v{cvVersion.user_version_number}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="prp-room-stage">
          <Button
            variant="neutral"
            size="sm"
            nativeButton={false}
            render={<Link href={`/cv?jobId=${encodeURIComponent(app.job_id)}`} />}
          >
            {cvVersion ? `CV v${cvVersion.user_version_number}` : "Tailor CV"}
          </Button>
          <Button
            variant="neutral"
            size="sm"
            onClick={() => setPickerOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={pickerOpen}
          >
            <span className="prp-stage-dot" style={{ background: stageMeta?.color }} aria-hidden />
            {stageMeta?.label ?? app.status}
            <ChevronDown aria-hidden strokeWidth={1.5} />
          </Button>
          {pickerOpen && (
            <StatusPicker current={app.status} onPick={pickStage} onClose={() => setPickerOpen(false)} />
          )}
        </div>
      </div>

      {stageCheck && (
        <div className="prp-stagecheck">
          <span>Heard back?</span>
          <Button variant="outline" size="sm" onClick={() => setPickerOpen(true)}>Update the stage</Button>
        </div>
      )}
      {followUp && !stageCheck && <div className="prp-stagecheck"><span>{followUp}</span></div>}

      {stage === "closed" ? (
        <section className="prp-sec" aria-label="How it ended">
          <div className="prp-sec-head"><span className="prp-sec-label">How it ended</span></div>
          <ClosingPanel token={token} app={app} />
        </section>
      ) : (
        <>
          {/* Above-the-fold Two-Lane Action Workstation (Upskill Next | Ready to Apply). */}
          <div className="prp-deck">
            <UpskillLaneCard
              focus={upskillFocus}
              onStartDrill={startDrillNow}
              onOpenProgram={onOpenProgram}
              onOpenStep={openStep}
            />
            <JobApplyLaneCard
              token={token}
              app={app}
              room={room}
              cvVersionNumber={cvVersion?.user_version_number ?? null}
              ring={<ReadinessRing pct={room?.pct ?? 0} size={58} />}
              onOpenStep={openStep}
            />
          </div>

          <div className="prp-band prp-band-compact">
            <div className="prp-band-copy">
              <div className="prp-band-kicker">
                Preparation checklist · {stage === "interviewing" ? "interview" : "application"}
              </div>
              <div className="prp-band-line">
                {current === 1 && steps[0] === 0
                  ? "Nothing cleared yet — start at step 1 of 4"
                  : steps.every((s) => s === CLEAR)
                    ? "All four steps clear"
                    : `Step ${current - 1 || 1} ${current > 1 ? "clear" : "open"} — you're on step ${current} of 4`}
              </div>
              <div className="prp-band-sub">
                Same four steps as every other room — <b>what you clear here carries</b>.
              </div>
            </div>
            <div className="prp-band-pips">
              {STEP_LABELS.map((label, i) => (
                <span className="prp-band-pip" key={label}>
                  <span className="prp-band-pip-n" data-state={steps[i] ?? 0}>{i + 1}</span>
                  <span className="prp-band-pip-l" data-state={steps[i] ?? 0}>{label}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="prp-steps">
            {STEP_LABELS.map((label, i) => (
              <StepCard
                key={label}
                index={i}
                value={steps[i] ?? 0}
                currentStep={current}
                sub={subs[i]}
                count={counts[i]}
                cta={ctas[i]}
                open={open.has(i)}
                onToggle={() => toggleStep(i)}
              >
                {bodies[i]}
              </StepCard>
            ))}
          </div>

          {/* Bottom Apply progression dock for saved rooms (Option A). */}
          <JobApplyBottomDock
            token={token}
            app={app}
            room={room}
            cvVersionNumber={cvVersion?.user_version_number ?? null}
          />

          {/* ONE_PREP P3: the offer under the steps, about this job. */}
          <PackOffer token={token} surface="room" jobId={app.job_id} />

          {totals && totals.rooms > 1 ? (
            <div className="prp-across">
              <span>
                Across all {totals.rooms} rooms:{" "}
                {totals.step_pct.map((pct, i) => (
                  <React.Fragment key={STEP_LABELS[i]}>
                    {i > 0 ? ", " : null}
                    {i + 1 === totals.bottleneck_step ? <b>step {i + 1} is {pct}%</b> : `step ${i + 1} is ${pct}%`}
                  </React.Fragment>
                ))}
                . The bottleneck is step {totals.bottleneck_step}.
              </span>
              <span className="prp-across-spacer" />
              {behind ? (
                <Link
                  href={`/preparations/${encodeURIComponent(behind.job_id)}?step=${totals.bottleneck_step}`}
                  onClick={(event) => {
                    if (
                      event.defaultPrevented || event.button !== 0 ||
                      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
                    ) return
                    event.preventDefault()
                    onOpenRoom(
                      `/preparations/${encodeURIComponent(behind.job_id)}?step=${totals.bottleneck_step}`,
                    )
                  }}
                  className="prp-across-go tm-link tm-control-focus"
                >
                  Work step {totals.bottleneck_step} →
                </Link>
              ) : null}
            </div>
          ) : null}

          {app.job_description ? (
            <details className="prp-jd">
              <summary className="prp-jd-summary">The full job description</summary>
              <div className="prp-jd-body">{app.job_description}</div>
            </details>
          ) : null}

          <section className="prp-sec prp-reach db" aria-label="Reach the people">
            <ReachSection
              job={{ job_id: app.job_id, company: app.company }}
              token={token}
              active
            />
          </section>
        </>
      )}

      <section className="prp-sec" aria-label="On record">
        <div className="prp-sec-head"><span className="prp-sec-label">On record</span></div>
        <div className="prp-record">
          {app.applied_at ? <span>Applied {formatDate(app.applied_at, "short")}</span> : null}
          {/* Only a check running for this job has a state to state; the
              offer card under the steps does the selling (ONE_PREP P3). */}
          {stage !== "closed" && checkForJob ? (
            <>
              {app.applied_at ? <span className="sep">·</span> : null}
              <HumanCheckLine token={token} jobId={app.job_id} offer={false} />
            </>
          ) : null}
        </div>
        <div className="prp-record-notes">
          <NotesEditor
            initial={app.notes}
            saveState={
              updateNotes.isPending ? "saving"
                : updateNotes.isError ? "failed"
                : updateNotes.isSuccess ? "saved"
                : "idle"
            }
            onSave={(notes) => updateNotes.mutate({ jobId: app.job_id, notes, status: app.status })}
          />
        </div>
      </section>
    </div>
  )
}
