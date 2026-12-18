/**
 * WeaveReview — the Accept stepper: one card per step, Keep mine / Take this.
 *
 * The page turns on the click. Nothing here waits on the write: the overlay
 * advances optimistically and rolls back only if the landing actually failed,
 * so a Take never freezes the card it just decided.
 *
 * FD2 (2026-10-20): a fresh review leads with "Take all" — every card in one
 * write, the same guards on every line — with "Review each" for anyone who
 * wants the stepper. There is no "Every line is decided" screen: when the last
 * write lands the modal closes and the paper is the answer. A write still in
 * flight shows "Saving…"; a failed one stays open and says so.
 */
"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import type { WeaveStep } from "@/lib/cv/weave-steps"
import { Icon } from "./icons"
import { WeaveExtrasCard } from "./weave-extras-card"
import { WeaveRoleCard } from "./weave-role-card"

export function WeaveReview({
  steps,
  idx,
  originals,
  currentSummary,
  currentSkillsLine,
  editedByRole = {},
  keptDroppedByRole = {},
  editedSummary = null,
  editedSkillsLine = null,
  error,
  saving,
  onToggleOriginal,
  onEditBullet,
  onToggleKeepDropped,
  onEditSummary,
  onEditSkillsLine,
  onEditSections,
  onDecide,
  onTakeAll,
  onBack,
  onDone,
  doubt = "",
  pitch = "",
}: {
  /** What this job's hiring manager doubts, and the candidate's answer — the
   *  frame every card below was written to. Shown on the first card only. */
  doubt?: string
  pitch?: string
  steps: WeaveStep[]
  idx: number
  originals: Set<number>
  currentSummary: string
  currentSkillsLine: string
  editedByRole?: Record<number, Record<number, string>>
  keptDroppedByRole?: Record<number, number[]>
  editedSummary?: string | null
  editedSkillsLine?: string | null
  error: string | null
  /** A landing is still being written. */
  saving: boolean
  onToggleOriginal: (i: number) => void
  onEditBullet?: (roleIndex: number, bulletIndex: number, text: string | null) => void
  onToggleKeepDropped?: (roleIndex: number, droppedIndex: number) => void
  onEditSummary?: (text: string | null) => void
  onEditSkillsLine?: (text: string | null) => void
  onEditSections?: () => void
  onDecide: (action: "take" | "keep") => void
  onTakeAll: () => void
  onBack: () => void
  onDone: () => void
}) {
  const step = steps[idx]
  const [stepping, setStepping] = useState(false)
  const settled = !step && !saving && !error

  useEffect(() => {
    if (settled) onDone()
  }, [settled, onDone])

  if (!step) {
    return (
      <div className="tw-review">
        {error ? (
          <>
            <p className="tw-err" role="alert">{error}</p>
            <div className="tw-review-actions">
              <div className="cvb-gs-actions-right">
                <Button size="sm" onClick={onDone}>
                  Back to the paper
                </Button>
              </div>
            </div>
          </>
        ) : (
          <p className="tw-settled-sub" aria-live="polite">Saving…</p>
        )}
      </div>
    )
  }

  const offerAll = idx === 0 && !stepping && steps.length > 1

  return (
    <div className="tw-review">
      <div className="tw-review-head">
        <div className="tw-review-strip" aria-label="Steps">
          {steps.map((s, i) => (
            <span
              key={s.kind === "extras" ? "extras" : s.role.role_index}
              className="tw-review-dot"
              data-state={i < idx ? "done" : i === idx ? "now" : "todo"}
            />
          ))}
          <span className="tw-review-count">{idx + 1} / {steps.length}</span>
        </div>
        {onEditSections && (
          <Button variant="outline" size="sm" onClick={onEditSections}>
            Edit sections
          </Button>
        )}
      </div>

      {idx === 0 && doubt && pitch && (
        <div className="tw-lens">
          <p className="tw-lens-row"><span className="tw-lens-k">Their doubt</span>{doubt}</p>
          <p className="tw-lens-row"><span className="tw-lens-k">Your answer</span>{pitch}</p>
        </div>
      )}

      {step.kind === "extras" ? (
        <WeaveExtrasCard
          summary={step.summary}
          skillsLine={step.skillsLine}
          currentSummary={currentSummary}
          currentSkillsLine={currentSkillsLine}
          editedSummary={editedSummary}
          editedSkillsLine={editedSkillsLine}
          onEditSummary={onEditSummary}
          onEditSkillsLine={onEditSkillsLine}
        />
      ) : (
        <WeaveRoleCard
          role={step.role}
          originalIndexes={originals}
          onToggleOriginal={onToggleOriginal}
          editedBullets={editedByRole[step.role.role_index]}
          keptDropped={keptDroppedByRole[step.role.role_index]}
          onEditBullet={onEditBullet ? (bi, txt) => onEditBullet(step.role.role_index, bi, txt) : undefined}
          onToggleKeepDropped={onToggleKeepDropped ? di => onToggleKeepDropped(step.role.role_index, di) : undefined}
        />
      )}

      {error && <p className="tw-err" role="alert">{error}</p>}
      <div className="tw-review-actions">
        {idx > 0 && (
          <Button variant="neutral" size="sm" className="cvb-gs-back-btn" onClick={onBack}>
            <Icon name="chevron-left" size={13} /> Back
          </Button>
        )}
        <div className="cvb-gs-actions-right">
          {offerAll ? (
            <>
              <Button variant="neutral" size="sm" onClick={() => setStepping(true)}>
                Review each
              </Button>
              <Button size="sm" onClick={onTakeAll}>
                <Icon name="check" size={13} stroke={2.5} /> Take all
              </Button>
            </>
          ) : (
            <>
              <Button variant="neutral" size="sm" onClick={() => onDecide("keep")}>
                Keep mine
              </Button>
              <Button size="sm" onClick={() => onDecide("take")}>
                <Icon name="check" size={13} stroke={2.5} /> Take this
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
