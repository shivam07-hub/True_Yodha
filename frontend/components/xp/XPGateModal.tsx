"use client"

import { useEffect } from "react"
import Link from "next/link"
import { ApplyPackBuy } from "@/components/apply-pack/apply-pack-buy"
import { SaleOffer } from "@/components/sale-gate"
import { useXPStore } from "@/store/xpStore"
import { useXPGateStore } from "@/store/xpGateStore"
import { trackEvent } from "@/lib/analytics"
import "./xp-gate-modal.css"

/**
 * Singleton insufficient-tokens modal. Mounted once in Providers — never per
 * call site. Driven by useXPGateStore; this component renders the canonical
 * "Not enough tokens" dialog.
 *
 * The fuel door (#56, ENG2): the primary action is the Apply Pack, priced from
 * the catalogue. How coins work stays one quiet link away.
 */
export function XPGateModal() {
  const open = useXPGateStore((s) => s.open)
  const cost = useXPGateStore((s) => s.cost)
  const action = useXPGateStore((s) => s.action)
  const answered = useXPGateStore((s) => s.balance)
  const closeGate = useXPGateStore((s) => s.closeGate)
  const known = useXPStore((s) => s.balance)
  const balance = answered ?? known

  useEffect(() => {
    if (open) trackEvent("xp_gate_modal_shown", { action, cost, balance })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Esc key dismiss
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleDismiss()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  function handleDismiss() {
    trackEvent("xp_gate_modal_dismissed", { action, cost, balance })
    closeGate()
  }

  function handleGuide() {
    trackEvent("xp_gate_guide_opened", { action, cost, balance })
    closeGate()
  }

  return (
    <div
      className="tm-xp-gate-overlay"
      onClick={handleDismiss}
      role="dialog"
      aria-modal="true"
      aria-labelledby="xp-gate-title"
    >
      <div className="tm-xp-gate-modal" onClick={(e) => e.stopPropagation()}>
        <h2 id="xp-gate-title" className="tm-xp-gate-title">Not enough Myro Coins.</h2>
        <p className="tm-xp-gate-body">
          You need {cost}. You have {balance}.
        </p>
        <div className="tm-xp-gate-actions">
          <SaleOffer>
            <ApplyPackBuy surface="fuel" onPaid={closeGate} />
          </SaleOffer>
          <Link href="/tokens" className="tm-link" onClick={handleGuide}>
            See how Myro Coins work
          </Link>
          <button type="button" className="tm-xp-gate-secondary" onClick={handleDismiss}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
