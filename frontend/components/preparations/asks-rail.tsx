"use client"

/**
 * Skills your rooms ask for — the rail block that replaced Skill Path
 * (ARCHITECTURE_ONE_PREP.md P4, decision PREP1).
 *
 * One row per skill the rooms still ask for: how many rooms, the highest level
 * asked. A row opens the room that asks the most of it at step 2, on that
 * skill's row, where its level can be practised in place (P2). Every number
 * comes from the rooms the screen already holds (`room-asks.ts`).
 */

import Link from "next/link"
import { askHref, type RoomAsk } from "./room-asks"

/** The deepest gaps; a rail block, not a second skill map. */
const SHOWN = 6

export function AsksRail({
  asks,
  carried,
  onOpen,
}: {
  asks: RoomAsk[]
  /** Skills from saved jobs whose listings were unloaded (Carried Asks). */
  carried: RoomAsk[]
  /** Open a room in place — the same shallow open the room rows use. */
  onOpen: (href: string) => void
}) {
  return (
    <>
      <AskList id="prp-asks-title" title="Skills your rooms ask for" asks={asks} unit="room" onOpen={onOpen} />
      <AskList id="prp-carried-title" title="From saved jobs" asks={carried} unit="job" onOpen={onOpen} />
    </>
  )
}

function AskList({
  id,
  title,
  asks,
  unit,
  onOpen,
}: {
  id: string
  title: string
  asks: RoomAsk[]
  /** What `rooms` counts: rooms asking, or saved jobs that asked. */
  unit: "room" | "job"
  onOpen: (href: string) => void
}) {
  if (asks.length === 0) return null
  return (
    <section className="prp-asks" aria-labelledby={id}>
      <h3 id={id} className="prp-asks-title">{title}</h3>
      <div className="prp-asks-list">
        {asks.slice(0, SHOWN).map((ask) => {
          const href = askHref(ask)
          return (
            <Link
              key={ask.key}
              href={href}
              onClick={(event) => {
                if (
                  event.defaultPrevented || event.button !== 0 ||
                  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
                ) return
                event.preventDefault()
                onOpen(href)
              }}
              className="prp-ask tm-control-focus"
            >
              <span className="prp-ask-name">{ask.name}</span>
              <span className="prp-ask-meta">
                {ask.rooms === 1 ? `1 ${unit}` : `${ask.rooms} ${unit}s`} · L{ask.required}
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
