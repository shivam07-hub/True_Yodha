/**
 * TailorWeave — "Tailor with Mentor" for one job.
 *
 * Overlay opens on the loom. Interview POST fires once after coverage has
 * settled. Timeout is not an empty list — retry stays on the loom. A current
 * proposal skips to Accept. Each Take lands on the paper now (Google Docs).
 * A weave the POST stopped waiting for is waited on, never re-run.
 */
"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useMutation, useQuery } from "@tanstack/react-query"
import { MyroMark } from "@/components/myro-mark"
import { Button } from "@/components/ui/button"
import { cv as cvApi, type WeaveProposal } from "@/lib/api"
import { interviewActions, openingRun, startLabel } from "@/lib/cv/interview-actions"
import { weaveWaitVerdict } from "@/lib/cv/weave-wait"
import { useRunWait } from "@/lib/hooks/use-run-wait"
import { runOutcomeUnseen } from "@/lib/run-wait"
import { buildSteps } from "@/lib/cv/weave-steps"
import { useXPStore } from "@/store/xpStore"
import { Icon } from "./icons"
import { MentorThinking, WeaveLoom } from "./mentor-thinking"
import { TailorInterview, type InterviewDraftState } from "./tailor-interview"
import { useTailorGateRefresh } from "./use-tailor-gate"
import { useWeaveLanding } from "./use-weave-landing"
import { WeaveReview } from "./weave-review"
import { FullJdPanel } from "./word-diff-view"

type Act = "loom" | "interview" | "start" | "review"

function upsertAnswer(
  prev: { requirement: string; text: string }[],
  requirement: string,
  text: string,
): { requirement: string; text: string }[] {
  const rest = prev.filter(a => a.requirement !== requirement)
  return [...rest, { requirement, text }]
}

interface TailorWeaveProps {
  token: string
  jobId: string
  company: string
  jobTitle: string
  jdText?: string
  loomRoles: string[]
  /** Playground coverage has a result — interview may share that cache. */
  coverageSettled: boolean
  coverageFailed?: boolean
  onRetryCoverage?: () => void
  /** Opened by a press on a control that showed the price. Only then does a
   *  weave start by itself; otherwise the start act shows the price. */
  pricedPress?: boolean
  /** What the paper says today — shown as the "was" on the extras card. */
  currentSummary?: string
  currentSkillsLine?: string
  onApplied: (versionId: number) => void
  onClose: () => void
}

export function TailorWeave({
  token, jobId, company, jobTitle, jdText = "", loomRoles,
  coverageSettled, coverageFailed = false, onRetryCoverage, pricedPress = false,
  currentSummary = "", currentSkillsLine = "",
  onApplied, onClose,
}: TailorWeaveProps) {
  const [act, setAct] = useState<Act>("loom")
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<WeaveProposal | null>(null)
  const [stale, setStale] = useState(false)
  const [jdOpen, setJdOpen] = useState(false)
  const applyXpChange = useXPStore(s => s.applyXpChange)
  const weaveStarted = useRef(false)
  const seeded = useRef(false)

  const [qIdx, setQIdx] = useState(0)
  const [probe, setProbe] = useState<string | null>(null)
  const [answers, setAnswers] = useState<{ requirement: string; text: string }[]>([])
  const [draftsByIdx, setDraftsByIdx] = useState<Record<number, InterviewDraftState>>({})

  const steps = useMemo(() => buildSteps(proposal), [proposal])
  const refreshTrackGate = useTailorGateRefresh()
  const landing = useWeaveLanding({
    token, jobId, steps,
    onApplied: versionId => { onApplied(versionId); refreshTrackGate() },
  })


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (jdOpen) setJdOpen(false)
        else onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, jdOpen])

  const existing = useQuery({
    queryKey: ["cv-weave", jobId],
    queryFn: () => cvApi.weave.get(token, jobId),
    staleTime: 30_000,
    retry: false,
  })

  const currentProposal = existing.data?.purchased && existing.data.proposal && !existing.data.stale
    ? existing.data.proposal
    : null
  const staleDraft = Boolean(existing.data?.purchased && existing.data.stale)
  const weavingNow = Boolean(existing.data?.weaving)

  // The landed proposal is seeded by the effect below, from the read the wait
  // wrote into `existing`.
  const waitFailed = useCallback(() => setError("Mentor couldn't finish this draft."), [])
  const wait = useRunWait({
    token, jobId, entry: "cv-weave", action: "cv_weave",
    read: () => cvApi.weave.get(token, jobId),
    verdict: weaveWaitVerdict,
    onFailed: waitFailed,
  })
  const startWait = wait.start

  useEffect(() => {
    if (seeded.current || !existing.isSuccess || !currentProposal) return
    seeded.current = true
    setProposal(currentProposal)
    setStale(false)
    landing.seed({
      steps: buildSteps(currentProposal),
      acceptedRoles: existing.data.accepted_roles ?? [],
      decidedRoles: existing.data.decided_roles ?? [],
      extrasDecided: Boolean(existing.data.extras_decided),
    })
    setAct("review")
  }, [existing.isSuccess, currentProposal, existing.data, landing])

  const interview = useQuery({
    queryKey: ["cv-weave-interview", jobId],
    queryFn: () => cvApi.weave.interview(token, jobId),
    enabled: coverageSettled && !coverageFailed && existing.isFetched
      && !currentProposal && !staleDraft && !weavingNow && act !== "review",
    staleTime: 60_000,
    retry: false,
  })
  const questions = interview.data?.questions ?? []

  const runWeave = useMutation({
    mutationFn: (opts: { refresh: boolean; answersOverride?: { requirement: string; text: string }[] }) =>
      cvApi.weave.run(token, jobId, opts.answersOverride ?? answers, { refresh: opts.refresh }),
    onMutate: () => { setError(null); setJdOpen(false); setAct("loom") },
    onSuccess: res => {
      if (res.new_coin_balance != null && !res.cached) {
        applyXpChange({ newBalance: res.new_coin_balance, action: "cv_weave" })
      }
      setProposal(res.proposal)
      setStale(res.stale)
      landing.reset()
      setAct("review")
    },
    onError: (e: Error) => {
      setAct("loom")
      // A timeout is not a failure: the server may still be weaving, and a
      // Retry then would pay for a second run. Read the cache instead.
      if (runOutcomeUnseen(e)) startWait()
      else setError(e.message)
    },
  })

  const bankAnswer = useMutation({
    mutationFn: (body: { requirement: string; answer: string; final: boolean }) =>
      cvApi.weave.answer(token, { requirement: body.requirement, answer: body.answer, jobId, final: body.final }),
  })

  const weaveMutate = runWeave.mutate
  const weaving = runWeave.isPending

  useEffect(() => {
    if (currentProposal || act === "review") return
    // A run for this job is already working (a reload, a second tab).
    if (weavingNow) {
      if (!weaveStarted.current) {
        weaveStarted.current = true
        startWait()
      }
      return
    }
    if (coverageFailed) {
      setError("Could not read this job. Retry from here.")
      return
    }
    if (!coverageSettled || !existing.isFetched) return
    if (!staleDraft) {
      if (interview.isError) {
        const msg = interview.error instanceof Error ? interview.error.message : "Could not read this job."
        setError(msg)
        return
      }
      if (!interview.isSuccess) return
    }
    // "Tailor CV now" already left the interview; do not put it back on screen.
    if (weaveStarted.current || weaving) return
    // A run charges, so it starts here only after a priced press (openingRun).
    const next = openingRun({
      questions: staleDraft ? 0 : interview.data?.questions.length ?? 0,
      staleDraft,
      pricedPress,
    })
    if (next === "start") {
      setAct("start")
      return
    }
    if (next === "interview") {
      setAct("interview")
      return
    }
    weaveStarted.current = true
    weaveMutate({ refresh: next === "refresh" })
  }, [
    coverageSettled, coverageFailed, currentProposal, staleDraft, weavingNow,
    existing.isFetched, interview.isSuccess, interview.isError, interview.data,
    interview.error, act, weaving, weaveMutate, startWait, pricedPress,
  ])


  const loomLines = useMemo(() => {
    const uniqueRoles = Array.from(new Set(loomRoles.map(r => r.trim()).filter(Boolean)))
    return [
      "Reading the job's language",
      "Matching your banked stories",
      ...uniqueRoles.slice(0, 4).map(r => `Weaving ${r}`),
      "Checking every number survives",
    ]
  }, [loomRoles])

  /** Tailor with the answers banked so far — saving any checked picks or draft
   *  on the current question first so jumping straight to tailoring never drops work. */
  function startWeave(currentText?: string, overrideAnswers?: { requirement: string; text: string }[]) {
    if (weaveStarted.current || runWeave.isPending) return
    setProbe(null)
    setJdOpen(false)
    let nextAnswers = overrideAnswers ?? answers
    const currentQ = questions[qIdx]
    const trimmed = (currentText ?? "").trim()
    if (!overrideAnswers && currentQ && trimmed.length >= 12) {
      nextAnswers = upsertAnswer(answers, currentQ.requirement, trimmed)
      setAnswers(nextAnswers)
      bankAnswer.mutate({ requirement: currentQ.requirement, answer: trimmed, final: true })
    }
    weaveStarted.current = true
    setAct("loom")
    runWeave.mutate({ refresh: stale, answersOverride: nextAnswers })
  }

  /** The start act's one button: the person pressed the price. */
  function pressStart() {
    if (weaveStarted.current || runWeave.isPending) return
    weaveStarted.current = true
    runWeave.mutate({ refresh: staleDraft || stale })
  }

  function advanceInterview(nextAnswers?: { requirement: string; text: string }[]) {
    setProbe(null)
    setJdOpen(false)
    if (qIdx >= questions.length - 1) startWeave(undefined, nextAnswers)
    else setQIdx(i => i + 1)
  }

  function goBackInterview() {
    if (qIdx <= 0) return
    setProbe(null)
    setJdOpen(false)
    setQIdx(i => i - 1)
  }

  function submitAnswer(text: string, final: boolean) {
    const q = questions[qIdx]
    if (!q || text.length < 12 || bankAnswer.isPending) return
    const nextAnswers = upsertAnswer(answers, q.requirement, text)
    bankAnswer.mutate({ requirement: q.requirement, answer: text, final }, {
      onSuccess: res => {
        if (res.follow_up && !final) { setProbe(res.follow_up); return }
        setAnswers(nextAnswers)
        advanceInterview(nextAnswers)
      },
      onError: () => {
        setAnswers(nextAnswers)
        advanceInterview(nextAnswers)
      },
    })
  }

  function retryLoom() {
    setError(null)
    weaveStarted.current = false
    if (coverageFailed) onRetryCoverage?.()
    else if (interview.isError) void interview.refetch()
    else runWeave.mutate({ refresh: staleDraft || stale })
  }

  const q = questions[qIdx]
  const actions = interviewActions(qIdx, questions.length)
  const headerSub = [company, jobTitle].filter(Boolean).join(" · ")
  // Show the calm preparing card while reading coverage/interview — reserve
  // WeaveLoom strictly for when Mentor is actually rewriting roles.
  const weavingActive = runWeave.isPending || wait.waiting || weavingNow || weaveStarted.current

  // To <body>: the app shell's <main> is its own stacking context (z-index 2),
  // so inside it the phone's top bar and bottom nav painted over the overlay —
  // the close button under the score chip, Take all under the nav (U4, 375px).
  // Mounted only on a click or an auto-open, never during server render.
  return createPortal(
    <div className="tw-backdrop" role="dialog" aria-modal="true" aria-label="Tailor with Mentor" onClick={onClose}>
      <div className="tw-modal" data-act={act} onClick={e => e.stopPropagation()}>
        <div className="cvb-modal-head cvb-gs-head">
          <div className="cvb-gs-title">
            <div className="cvb-gs-eyebrow"><MyroMark size={13} /> Tailor with Mentor</div>
            {headerSub && <div className="cvb-gs-sub">{headerSub}</div>}
          </div>
          <Button variant="neutral" size="icon-sm" onClick={onClose} aria-label="Close">
            <Icon name="x" size={15} />
          </Button>
        </div>

        <div className="tw-stage">
          {act === "loom" && (
            weavingActive || error ? (
              <>
                {weavingActive && (
                  <WeaveLoom
                    lines={loomLines}
                    settled={!error && !runWeave.isPending && !wait.waiting && !interview.isFetching && coverageSettled && !coverageFailed}
                    failed={Boolean(error)}
                  />
                )}
                {error && (
                  <div className="cvb-gs-error-card" role="alert">
                    <p className="cvb-gs-error-msg">{error}</p>
                    <div className="cvb-gs-error-actions">
                      <Button variant="neutral" size="sm" onClick={onClose}>Close</Button>
                      <Button size="sm" onClick={retryLoom}>Retry</Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="cvb-gs-working" role="status" aria-live="polite">
                <MentorThinking size={32} />
                <div className="cvb-gs-working-copy">
                  <div className="cvb-gs-working-title">Checking what this role asks for…</div>
                  <div className="cvb-gs-working-sub">Matching your CV lines and saved stories against this job.</div>
                </div>
              </div>
            )
          )}

          {act === "interview" && q && (
            jdOpen && jdText.trim() ? (
              <FullJdPanel
                jobTitle={jobTitle || "This role"}
                company={company || null}
                jdText={jdText}
                terms={[q.requirement]}
                backLabel="Back to question"
                onBack={() => setJdOpen(false)}
              />
            ) : (
              <TailorInterview
                key={qIdx}
                question={q}
                index={qIdx}
                total={questions.length}
                banking={bankAnswer.isPending}
                skipLabel={actions.skipLabel}
                weaveNowLabel={actions.weaveNowLabel ?? undefined}
                onWeaveNow={actions.weaveNowLabel ? currentText => startWeave(currentText) : undefined}
                onBack={qIdx > 0 ? goBackInterview : undefined}
                hasFullJd={Boolean(jdText.trim())}
                onOpenJd={() => setJdOpen(true)}
                initialState={draftsByIdx[qIdx]}
                onStateChange={s => setDraftsByIdx(prev => ({ ...prev, [qIdx]: s }))}
                probe={probe}
                onSubmit={submitAnswer}
                onSkip={() => advanceInterview()}
              />
            )
          )}

          {act === "start" && (
            <div className="tw-start">
              <span className="tw-start-k">Mentor will tailor these roles for {company || "this role"}</span>
              <ul className="tw-start-roles">
                {Array.from(new Set(loomRoles)).slice(0, 4).map(role => <li key={role}>{role}</li>)}
              </ul>
              <div className="tw-start-actions">
                <Button variant="neutral" size="sm" onClick={onClose}>Cancel</Button>
                <Button size="sm" onClick={pressStart}>{startLabel()}</Button>
              </div>
            </div>
          )}

          {act === "review" && proposal && (
            <WeaveReview
              steps={steps}
              idx={landing.idx}
              originals={landing.originals}
              currentSummary={currentSummary}
              currentSkillsLine={currentSkillsLine}
              error={error ?? landing.error}
              saving={landing.saving}
              onToggleOriginal={landing.toggleOriginal}
              onDecide={landing.decide}
              onTakeAll={landing.takeAll}
              onBack={landing.undoLast}
              onDone={onClose}
            />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
