/**
 * FlowRibbon — the CV workspace nav. Replaces the old CV/Stories/Memory pill:
 * the three tabs ARE the product story (dump your past -> Myro understands
 * you -> tailor per job), so the nav says that instead of naming components.
 *
 * Trailing slot is caller-owned (`actions`). The CV tab keeps Edit on the
 * paper, so this row stays the three steps. No default: step 1
 * ("Dump your past") already is the add-your-past CTA, so a duplicate link
 * here would just repeat it.
 */
"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { I, LIcon } from "./library-icons"

type View = "cv" | "stories" | "memory"

const STEPS: { n: string; title: string; sub: string; view: View }[] = [
  { n: "1", title: "Dump your past", sub: "Stories", view: "stories" },
  { n: "2", title: "Myro understands you", sub: "Memory", view: "memory" },
  { n: "3", title: "Tailor per job", sub: "CV", view: "cv" },
]

export function FlowRibbon({ view, actions }: { view: View; actions?: ReactNode }) {
  return (
    <div className="tm-flow-ribbon">
      <div className="tm-flow-steps" role="tablist" aria-label="CV workspace steps">
        {STEPS.map((step) => {
          const on = step.view === view
          const href = step.view === "cv" ? "/cv?view=cv" : `/cv?view=${step.view}`
          return (
            <Link
              key={step.view}
              href={href}
              className={`tm-flow-step${on ? " active" : ""}`}
              role="tab"
              aria-selected={on}
            >
              <span className="tm-flow-step-num">{step.n}</span>
              <span className="tm-flow-step-text">
                <span className="tm-flow-step-title">{step.title}</span>
                <span className="tm-flow-step-sub">{step.sub}</span>
              </span>
            </Link>
          )
        })}
      </div>
      {actions && <div className="tm-flow-actions">{actions}</div>}
    </div>
  )
}

/**
 * Desktop CV workspace ribbon (UX-01): on the CV tab, always offers a Replace
 * door (matching MobileCVHub's "Replace Main CV") alongside "Add points" when
 * no structured CV exists yet.
 */
export function DesktopCvFlowRibbon({
  view,
  hasCv,
  onReplaceCV,
}: {
  view: View
  hasCv: boolean
  onReplaceCV: () => void
}) {
  return (
    <FlowRibbon
      view={view}
      actions={view === "cv" ? (
        <>
          {!hasCv && (
            <Link href="/cv?view=stories" className="tm-lib-btn sm">
              <LIcon d={I.plus} size={12} /> Add points
            </Link>
          )}
          <button type="button" className="tm-lib-btn sm" onClick={onReplaceCV}>
            <LIcon d={I.upload} size={12} /> {hasCv ? "Replace Main CV" : "Replace"}
          </button>
        </>
      ) : undefined}
    />
  )
}
