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
  onOpen,
}: {
  asks: RoomAsk[]
  /** Open a room in place — the same shallow open the room rows use. */
  onOpen: (href: string) => void
}) {
  if (asks.length === 0) return null
  return (
    <section className="prp-asks" aria-labelledby="prp-asks-title">
      <h3 id="prp-asks-title" className="prp-asks-title">Skills your rooms ask for</h3>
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
                {ask.rooms === 1 ? "1 room" : `${ask.rooms} rooms`} · L{ask.required}
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
