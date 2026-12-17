/**
 * WeaveShowcasePicker — Step 1 of Tailor with Mentor (and the post-tailor
 * section coordinator when `✓ Tailored` is clicked in the header).
 *
 * Lists every non-empty subsection on the user's CV:
 *   - Selected (aria-pressed="true") → full solid Myro blue Button + ✓ check
 *   - Deselected (aria-pressed="false") → neutral surface Button ("Off this CV")
 * Toggling updates this job's `hidden_items` projection immediately while
 * leaving the Master CV untouched. Strictly ≤3 buttons in the sticky footer.
 */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { startLabel } from "@/lib/cv/interview-actions"
import {
  canToggleShowcaseItem,
  type ShowcaseFitEstimate,
  type ShowcaseItem,
} from "@/lib/cv/weave-showcase"
import { Icon } from "./icons"

export interface WeaveShowcasePickerProps {
  company: string
  items: ShowcaseItem[]
  fit: ShowcaseFitEstimate
  questionCount: number
  interviewLoading: boolean
  /** True when re-opened from `✓ Tailored` after a draft was already accepted. */
  alreadyTailored?: boolean
  weaving?: boolean
  onToggleItem: (item: ShowcaseItem) => void
  onNextQuestions: () => void
  onTailorNow: () => void
  onClose: () => void
}

function ShowcaseRow({
  item,
  onPress,
}: {
  item: ShowcaseItem
  onPress: (item: ShowcaseItem) => void
}) {
  const badgeText = !item.selected
    ? "Off this CV"
    : item.mode === "tailored"
      ? "Tailored"
      : "Verbatim"

  return (
    <Button
      variant="neutral"
      size="sm"
      aria-pressed={item.selected}
      data-picked={item.selected}
      className="tw-pick-btn"
      onClick={() => onPress(item)}
    >
      <span className="tw-pick-left">
        <span className="tw-pick-check" aria-hidden="true">
          {item.selected ? "✓" : ""}
        </span>
        <span className="tw-pick-copy">
          <span className="tw-pick-title">{item.title}</span>
          {item.subtitle && <span className="tw-pick-sub">{item.subtitle}</span>}
        </span>
      </span>
      <span className="tw-pick-tag">{badgeText}</span>
    </Button>
  )
}

export function WeaveShowcasePicker({
  company,
  items,
  fit,
  questionCount,
  interviewLoading,
  alreadyTailored = false,
  weaving = false,
  onToggleItem,
  onNextQuestions,
  onTailorNow,
  onClose,
}: WeaveShowcasePickerProps) {
  const [guardNotice, setGuardNotice] = useState<string | null>(null)

  const topItems = items.filter(i => i.group === "top")
  const expItems = items.filter(i => i.group === "experience")
  const credItems = items.filter(i => i.group === "projects_credentials")
  const projectItems = credItems.filter(i => i.kind === "projects")
  const factItems = credItems.filter(i => i.kind !== "projects")

  function handlePress(item: ShowcaseItem) {
    if (!canToggleShowcaseItem(items, item.key)) {
      setGuardNotice("Keep at least one experience role or project selected on your CV.")
      return
    }
    setGuardNotice(null)
    onToggleItem(item)
  }

  const targetName = company ? `your ${company} CV` : "this CV"
  const hasQuestions = !alreadyTailored && questionCount > 0

  return (
    <div className="tw-start">
      <div className="tw-start-head">
        <div className="tw-start-copy">
          <div className="tw-start-k">
            {alreadyTailored
              ? `Sections active on ${targetName}`
              : `Step 1 · Select what to showcase on ${targetName}`}
          </div>
          <p className="tw-start-hint">
            Blue sections go on {targetName}. Tap any item to leave it off this job&apos;s CV (Main CV stays untouched).
          </p>
        </div>
        <span className="tw-fit-pill" data-fits={fit.fitsOnePage}>
          {fit.label}
        </span>
      </div>

      {guardNotice && (
        <p className="tw-guard-note" role="status">
          {guardNotice}
        </p>
      )}

      {topItems.length > 0 && (
        <div className="tw-sec-group">
          <span className="tw-sec-label">Summary &amp; skills</span>
          <div className={topItems.length > 1 ? "tw-pick-grid" : "tw-pick-list"}>
            {topItems.map(item => (
              <ShowcaseRow key={item.key} item={item} onPress={handlePress} />
            ))}
          </div>
        </div>
      )}

      {expItems.length > 0 && (
        <div className="tw-sec-group">
          <span className="tw-sec-label">Experience ({expItems.length})</span>
          <div className="tw-pick-list">
            {expItems.map(item => (
              <ShowcaseRow key={item.key} item={item} onPress={handlePress} />
            ))}
          </div>
        </div>
      )}

      {credItems.length > 0 && (
        <div className="tw-sec-group">
          <span className="tw-sec-label">Projects &amp; credentials</span>
          <div className="tw-pick-list">
            {projectItems.map(item => (
              <ShowcaseRow key={item.key} item={item} onPress={handlePress} />
            ))}
            {factItems.length > 0 && (
              <div className={factItems.length > 1 ? "tw-pick-grid" : "tw-pick-list"}>
                {factItems.map(item => (
                  <ShowcaseRow key={item.key} item={item} onPress={handlePress} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="tw-start-actions">
        <Button variant="neutral" size="sm" onClick={onClose}>
          {alreadyTailored ? "Done" : "Cancel"}
        </Button>
        <div className="cvb-gs-actions-right">
          {alreadyTailored ? (
            <Button variant="solid" size="sm" loading={weaving} onClick={onTailorNow}>
              {weaving ? "Tailoring…" : "Re-tailor selected"}
            </Button>
          ) : hasQuestions ? (
            <>
              <Button variant="outline" size="sm" loading={weaving} onClick={onTailorNow}>
                {weaving ? "Tailoring…" : startLabel()}
              </Button>
              <Button variant="solid" size="sm" onClick={onNextQuestions}>
                Next ({questionCount} {questionCount === 1 ? "question" : "questions"}) <Icon name="arrow-right" size={12} />
              </Button>
            </>
          ) : (
            <Button variant="solid" size="sm" loading={weaving} onClick={onTailorNow}>
              {weaving ? "Tailoring…" : interviewLoading ? `${startLabel()}` : startLabel()}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
