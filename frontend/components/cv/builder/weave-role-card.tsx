/**
 * WeaveRoleCard — one role or project's proposed rework. Proposed lines lead;
 * users can inline-edit any proposed bullet, flip back to original, or rescue
 * any `Left out` bullet onto this job's CV.
 */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { WeaveRole } from "@/lib/api"
import { InlineWordDiff } from "./word-diff-view"

/** The lines this pointer shows: the originals when flipped back, else null.
 *  Pure — not a hook, despite sitting beside one. */
function originalLinesFor(
  originalIndexes: Set<number>, i: number, sources: string[],
): string[] | null {
  return originalIndexes.has(i) && sources.length > 0 ? sources : null
}

export function WeaveRoleCard({
  role,
  originalIndexes,
  onToggleOriginal,
  editedBullets = {},
  keptDropped = [],
  onEditBullet,
  onToggleKeepDropped,
}: {
  role: WeaveRole
  originalIndexes: Set<number>
  onToggleOriginal: (i: number) => void
  editedBullets?: Record<number, string>
  keptDropped?: number[]
  onEditBullet?: (bulletIndex: number, text: string | null) => void
  onToggleKeepDropped?: (droppedIndex: number) => void
}) {
  const [wasOpen, setWasOpen] = useState<number | null>(null)
  const [editingIdx, setEditingIdx] = useState<number | null>(null)
  const [draftText, setDraftText] = useState("")
  const dropped = role.dropped_lines.length
  const keptSet = new Set(keptDropped)

  function openEditor(i: number, currentText: string) {
    setEditingIdx(i)
    setDraftText(currentText)
  }

  function saveEditor(i: number, baseText: string) {
    const clean = draftText.trim()
    if (onEditBullet) {
      onEditBullet(i, clean && clean !== baseText ? clean : null)
    }
    setEditingIdx(null)
  }

  return (
    <div className="tw-role">
      <div className="tw-role-head">
        <span className="tw-role-title">{role.role || "Role"}</span>
        <span className="tw-role-co">{role.company}</span>
      </div>
      {role.edit_kind === "trim" ? (
        <p className="tw-role-why">
          Nothing reworded. {dropped === 1 ? "One line" : `${dropped} lines`} left out for this job.
        </p>
      ) : role.why ? (
        <p className="tw-role-why">{role.why}</p>
      ) : null}

      <ul className="tw-role-lines">
        {role.bullets.map((b, i) => {
          const sources = b.from_lines.filter(Boolean)
          const customText = editedBullets[i]
          const effectiveText = customText ?? b.text
          const shown = originalLinesFor(originalIndexes, i, sources) ?? [effectiveText]
          const useOriginal = originalIndexes.has(i)
          const verbatim = sources.length === 1 && sources[0] === b.text && !customText
          const isEditing = editingIdx === i

          return (
            <li key={i} className="tw-role-line">
              <span className="tw-role-mark" aria-hidden="true">◆</span>
              <div className="tw-role-linebody">
                {isEditing ? (
                  <div className="tw-inline-edit-wrap">
                    <textarea
                      className="tw-composer tw-inline-textarea"
                      rows={3}
                      aria-label="Edit proposed bullet"
                      value={draftText}
                      onChange={e => setDraftText(e.target.value)}
                    />
                    <div className="tw-inline-edit-actions">
                      <Button variant="neutral" size="sm" onClick={() => setEditingIdx(null)}>
                        Cancel
                      </Button>
                      <Button variant="solid" size="sm" onClick={() => saveEditor(i, b.text)}>
                        Save line
                      </Button>
                    </div>
                  </div>
                ) : (
                  shown.map((line, n) => (
                    <p key={n} className="tw-role-text">
                      {!useOriginal && sources.length === 1 && !verbatim ? (
                        <InlineWordDiff before={sources[0]} after={line} />
                      ) : (
                        line
                      )}
                    </p>
                  ))
                )}
                <div className="tw-prov">
                  {b.from_lines.length > 0 && !verbatim && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="tw-prov-chip tw-prov-was"
                      aria-expanded={wasOpen === i}
                      onClick={() => setWasOpen(wasOpen === i ? null : i)}
                    >
                      was {b.from_lines.length === 1 ? "1 line" : `${b.from_lines.length} lines`} ▸
                    </Button>
                  )}
                  {b.story_titles.map((t, n) => (
                    <span key={`${t}-${n}`} className="tw-prov-chip">your story · {t}</span>
                  ))}
                  {b.used_answer && <span className="tw-prov-chip tw-prov-answer">your answer</span>}
                  {onEditBullet && !useOriginal && !isEditing && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="tw-edit-chip"
                      onClick={() => openEditor(i, effectiveText)}
                    >
                      Edit text
                    </Button>
                  )}
                  {onEditBullet && customText && !useOriginal && !isEditing && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="tw-lineact"
                      onClick={() => onEditBullet(i, null)}
                    >
                      Reset edit
                    </Button>
                  )}
                  {sources.length > 0 && !verbatim && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="tw-lineact"
                      aria-pressed={useOriginal}
                      onClick={() => onToggleOriginal(i)}
                    >
                      original
                    </Button>
                  )}
                </div>
                {wasOpen === i && b.from_lines.length > 0 && (
                  <ul className="tw-was-list">
                    {b.from_lines.map((line, n) => <li key={n}>{line}</li>)}
                  </ul>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {role.dropped_lines.length > 0 && (
        <div className="tw-dropped">
          <span className="tw-dropped-label">Left out</span>
          <ul>
            {role.dropped_lines.map((line, n) => {
              const kept = keptSet.has(n)
              return (
                <li key={n} className="tw-dropped-row" data-kept={kept}>
                  <span className="tw-dropped-text">{line}</span>
                  {onToggleKeepDropped && (
                    <Button
                      variant="neutral"
                      size="sm"
                      aria-pressed={kept}
                      className="tw-keep-dropped"
                      onClick={() => onToggleKeepDropped(n)}
                    >
                      {kept ? "✓ Kept on CV" : "+ Keep on CV"}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
