/**
 * Claims only their owner can settle — was the $2M+ signed, whose €500K+ target
 * was it, who built the bot, were they selected for the team. One tap each,
 * asked once, kept for every later CV (backend `cv_claims`). Tailoring may then
 * use exactly the verb confirmed here, and nothing stronger.
 *
 * Obeys the ≤3-button modal footer law ([ ← Back ] · [ Skip ] [ Save & next ]).
 */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { WeaveClaim } from "@/lib/api"
import { Icon } from "./icons"

interface TailorClaimsProps {
  claims: WeaveClaim[]
  saving: boolean
  nextLabel: string
  onSave: (answers: Record<string, string>) => void
  onSkip: () => void
  onBack: () => void
}

export function TailorClaims({ claims, saving, nextLabel, onSave, onSkip, onBack }: TailorClaimsProps) {
  const [picked, setPicked] = useState<Record<string, string>>({})
  const answered = Object.keys(picked).length

  return (
    <div className="tw-int">
      <div className="tw-int-progress">
        <span className="tw-int-count">Asked once</span>
      </div>

      <h2 className="tw-int-req">Only you know these</h2>

      <div className="tw-claims">
        {claims.map(c => (
          <section key={c.key} className="tw-claim" aria-label={c.question}>
            <p className="tw-claim-q">{c.question}</p>
            <p className="tw-claim-line">{c.line}</p>
            <div className="tw-claim-opts" role="group" aria-label={c.question}>
              {c.options.map(o => (
                <Button
                  key={o.id}
                  variant="neutral"
                  size="sm"
                  aria-pressed={picked[c.key] === o.id}
                  onClick={() => setPicked(prev => ({ ...prev, [c.key]: o.id }))}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="tw-int-actions">
        <Button variant="neutral" size="sm" className="cvb-gs-back-btn" onClick={onBack}>
          <Icon name="chevron-left" size={13} /> Back to sections
        </Button>
        <div className="cvb-gs-actions-right">
          <Button variant="neutral" size="sm" onClick={onSkip}>Skip</Button>
          <Button
            variant="solid"
            size="sm"
            loading={saving}
            disabled={answered === 0}
            onClick={() => onSave(picked)}
          >
            {saving ? "Saving…" : nextLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
