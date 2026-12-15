/**
 * One unproven JD ask — pre-selected Recommended picks plus optional free text.
 * Obeys the unified ≤3-button modal footer law ([ ← Back ] · [ Skip ] [ Save & next ]).
 */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { WeaveQuestion } from "@/lib/api"
import { Icon } from "./icons"

export interface InterviewDraftState {
  picked: number[]
  draft: string
}

function optionSentence(kind: "story" | "cv", label: string, detail: string): string {
  if (kind === "cv") return `It's on my CV already: "${label}"`
  return detail ? `That was my "${label}" work — ${detail}` : `That was my "${label}" work.`
}

function defaultPicked(q: WeaveQuestion): Set<number> {
  const init = new Set<number>()
  q.options.forEach((o, i) => {
    if (o.recommended) init.add(i)
  })
  return init
}

interface TailorInterviewProps {
  question: WeaveQuestion
  index: number
  total: number
  banking: boolean
  skipLabel: string
  onSubmit: (text: string, final: boolean) => void
  onSkip: () => void
  onBack?: () => void
  backLabel?: string
  selectedSectionCount?: number
  /** Jump straight to tailoring — receives the current question's composed text
   *  so checked picks or typed words are never discarded. */
  onWeaveNow?: (currentText?: string) => void
  weaveNowLabel?: string
  hasFullJd?: boolean
  onOpenJd?: () => void
  initialState?: InterviewDraftState
  onStateChange?: (state: InterviewDraftState) => void
  probe: string | null
}

export function TailorInterview({
  question: q, index, total, banking, skipLabel, onSubmit, onSkip, onBack,
  backLabel = "Back", selectedSectionCount,
  onWeaveNow, weaveNowLabel, hasFullJd = false, onOpenJd,
  initialState, onStateChange, probe,
}: TailorInterviewProps) {
  const [draft, setDraft] = useState(initialState?.draft ?? "")
  const [picked, setPicked] = useState<Set<number>>(() =>
    initialState ? new Set(initialState.picked) : defaultPicked(q),
  )

  function updateDraft(next: string) {
    setDraft(next)
    onStateChange?.({ picked: Array.from(picked), draft: next })
  }

  function togglePick(i: number) {
    setPicked(prev => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      onStateChange?.({ picked: Array.from(next), draft })
      return next
    })
  }

  function composed(): string {
    const parts = Array.from(picked).sort((a, b) => a - b)
      .filter(i => q.options[i])
      .map(i => optionSentence(q.options[i].kind, q.options[i].label, q.options[i].detail))
    const free = draft.trim()
    if (free) parts.push(free)
    return parts.join(" ")
  }

  const hasInput = picked.size > 0 || draft.trim().length >= 12
  const isLast = index >= total - 1
  const primaryLabel = probe
    ? "Save & finish"
    : isLast
      ? "Save & tailor CV"
      : "Save & next"

  return (
    <div className="tw-int">
      <div className="tw-int-progress">
        <div className="tw-int-progress-head">
          <span className="tw-int-count">
            Question {index + 1} of {total}
            {selectedSectionCount != null ? ` · ${selectedSectionCount} CV ${selectedSectionCount === 1 ? "section" : "sections"} selected` : ""}
          </span>
          {onWeaveNow && weaveNowLabel && (
            <Button
              variant="outline"
              size="sm"
              loading={banking}
              onClick={() => onWeaveNow(hasInput ? composed() : undefined)}
            >
              {weaveNowLabel} <Icon name="arrow-right" size={12} />
            </Button>
          )}
        </div>
        {total > 1 && (
          <div className="tw-int-ticks" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className="tw-int-tick"
                data-state={i < index ? "done" : i === index ? "active" : "todo"}
              />
            ))}
          </div>
        )}
      </div>

      <div className="cvb-gs-card-top">
        <span className="tw-int-status" data-v={q.status}>
          {q.status === "weak" ? "Thin on your CV" : "Missing from CV"}
        </span>
        {hasFullJd && onOpenJd && (
          <Button variant="outline" size="sm" className="cvb-gs-jd-btn" onClick={onOpenJd}>
            <Icon name="file" size={13} /> Read full JD
          </Button>
        )}
      </div>

      <h2 className="tw-int-req">{q.requirement}</h2>

      {q.options.length > 0 && !probe && (
        <div className="tw-opts">
          {q.options.map((o, i) => (
            <button
              key={i}
              type="button"
              className="tw-opt"
              data-picked={picked.has(i)}
              aria-pressed={picked.has(i)}
              onClick={() => togglePick(i)}
            >
              <span className="tw-opt-check" aria-hidden="true">{picked.has(i) ? "✓" : ""}</span>
              <span className="tw-opt-body">
                <span className="tw-opt-head">
                  <span className="tw-opt-kind">{o.kind === "cv" ? "On your CV" : "Your story"}</span>
                  {o.recommended && <span className="tw-opt-rec">Recommended</span>}
                </span>
                <span className="tw-opt-label">{o.label}</span>
                {o.detail && o.kind !== "cv" && <span className="tw-opt-detail">{o.detail}</span>}
                {/* One question, two places (#13 L3): this ask is the same one
                    standing in Stories for this bullet, and an answer here
                    improves that same story. */}
                {o.asks.length > 0 && (
                  <span className="tw-opt-asks">
                    {o.asks.map(a => <span key={a} className="tw-opt-ask">{a}</span>)}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      {probe && <p className="tw-probe">{probe}</p>}

      <textarea
        className="tw-composer"
        value={draft}
        aria-label="Add context, numbers, or your own example"
        onChange={e => updateDraft(e.target.value)}
        placeholder={q.options.length > 0
          ? "Add numbers, scope, or your own example (optional if selected above)"
          : "In your words — what you did, and what came of it"}
        rows={3}
      />

      <div className="tw-int-actions">
        {onBack && (
          <Button variant="neutral" size="sm" className="cvb-gs-back-btn" onClick={onBack}>
            <Icon name="chevron-left" size={13} /> {backLabel}
          </Button>
        )}
        <div className="cvb-gs-actions-right">
          <Button variant="neutral" size="sm" onClick={onSkip}>
            {skipLabel}
          </Button>
          <Button
            variant="solid"
            size="sm"
            loading={banking}
            disabled={!hasInput}
            onClick={() => onSubmit(composed(), probe != null)}
          >
            {banking ? "Saving…" : primaryLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
