"use client"

/**
 * Step 2's detail: the levels this job tests, and where the user actually is
 * (Unified Prep v2, artboard 2b).
 *
 * The rungs are the honest part. L1-L5, filled to the level the user holds,
 * outlined up to the level the job asks for, faint above it — so "You're L1 ·
 * this job asks L3" is visible before it is read.
 *
 * A skill with no assessment says so and offers a path request, never a drill
 * CTA Myro cannot honour ([[project_united_learning_loop]]).
 *
 * A row's Start runs that level's set right here (ONE_PREP P2) — one row open
 * at a time — instead of sending the person to /practice.
 */

import * as React from "react"
import Link from "next/link"
import type { LevelRow } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { LevelPractice } from "./level-practice"

const LADDER = [1, 2, 3, 4, 5]

function stateLine(row: LevelRow): string {
  if (!row.has_drill) return "No assessment exists yet"
  if (row.held >= row.required) return `You're L${row.held} · this job asks L${row.required}`
  if (row.held === 0) return `No level yet · this job asks L${row.required}`
  return `You're L${row.held} · this job asks L${row.required}`
}

function rungState(rung: number, row: LevelRow): "held" | "asked" | "beyond" {
  // No assessment means no ladder to climb. Drawing rungs up to the required
  // level would show a target Myro cannot let anyone reach.
  if (!row.has_drill) return "beyond"
  if (rung <= row.held) return "held"
  if (rung <= row.required) return "asked"
  return "beyond"
}

/** The level the card's CTA starts at — the FIRST open row's, not the lowest.
 *  The server sorts deepest-gap-first, and the card must name the same level
 *  as the button on the row it sits above; two labels disagreeing about which
 *  drill you are about to start is worse than no label. */
export function nextLevel(rows: LevelRow[]): number | null {
  const open = rows.find((r) => r.has_drill && r.held < r.required)
  return open ? Math.min(open.held + 1, open.required) : null
}

/** 2b's only in-room Finlatics mention, and it is conditional: it exists to
 *  explain a row Myro cannot serve. Named after the skill that has no drill, so
 *  the sentence answers the question the row above it just raised. */
function NoDrillFooter({ rows }: { rows: LevelRow[] }) {
  const unserved = rows.find((r) => !r.has_drill)
  if (!unserved) return null
  return (
    <p className="prp-level-foot">
      {unserved.name} has no drill yet. A Finlatics programme in the rail covers it.{" "}
      <a className="tm-link tm-control-focus" href="#prp-train-title">
        See the three matched to you →
      </a>
    </p>
  )
}

export function LevelRows({
  rows,
  token,
  jobId,
  focusKey = null,
}: {
  rows: LevelRow[]
  token: string
  /** The job room the rows belong to; null in the target-role room. */
  jobId: string | null
  /** The row a "Skills your rooms ask for" link opened on (ONE_PREP P4): marked,
   *  scrolled to, its Start focused — one press from practising, never started
   *  by the link itself (a set is a write). */
  focusKey?: string | null
}) {
  const [practising, setPractising] = React.useState<{ key: string; level: number } | null>(null)
  const focusRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const row = focusRef.current
    if (!focusKey || !row) return
    row.scrollIntoView({ block: "center", behavior: "smooth" })
    row.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true })
  }, [focusKey])
  if (rows.length === 0) {
    return (
      <p className="prp-quiet">
        This job lists no levelled skills, so there is no gap to close here.
      </p>
    )
  }
  return (
    <div className="prp-levels">
      {rows.map((row) => {
        const next = Math.min(row.held + 1, row.required)
        const open = practising?.key === row.key
        return (
          <React.Fragment key={row.key}>
            <div
              className="prp-level"
              data-focus={row.key === focusKey ? "true" : undefined}
              ref={row.key === focusKey ? focusRef : undefined}
            >
              <span className="prp-level-copy">
                <span className="prp-level-name">{row.name}</span>
                <span className="prp-level-state">{stateLine(row)}</span>
              </span>
              <span className="prp-level-rungs" aria-hidden>
                {LADDER.map((rung) => (
                  <span key={rung} data-state={rungState(rung, row)}>L{rung}</span>
                ))}
              </span>
              {row.has_drill ? (
                row.held >= row.required ? (
                  <span className="prp-level-met">met</span>
                ) : open ? null : (
                  <Button size="sm" onClick={() => setPractising({ key: row.key, level: next })}>
                    Start L{next}
                  </Button>
                )
              ) : (
                <Link href="/skills" className="prp-level-cta is-ghost tm-control-focus">
                  Request path
                </Link>
              )}
            </div>
            {open && practising ? (
              <div className="prp-level-practice">
                <LevelPractice
                  token={token}
                  skillKey={row.key}
                  skillName={row.name}
                  level={practising.level}
                  jobId={jobId}
                  onClose={() => setPractising(null)}
                />
              </div>
            ) : null}
          </React.Fragment>
        )
      })}
      <NoDrillFooter rows={rows} />
    </div>
  )
}
