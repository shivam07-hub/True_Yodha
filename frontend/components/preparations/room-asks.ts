/**
 * "Skills your rooms ask for" — the rail block that replaced Skill Path
 * (ARCHITECTURE_ONE_PREP.md P4, decision PREP1).
 *
 * Every room already carries its step-2 rows (`LadderRoom.levels` for a job,
 * `RoleRoom.levels` for the target role), so the block is a fold over what the
 * screen holds: no request of its own. One row per skill: how many rooms ask
 * for it, the highest level any of them asks, and the room that asks the most,
 * which the row opens at step 2 on that skill.
 *
 * Only asks that can move are listed: a level already met is nothing to do, and
 * a skill with no drill cannot be practised from here (its room says so and
 * points at Finlatics).
 */
import type { CarriedRow, LevelRow } from "@/lib/api"
import { prepHref } from "@/lib/prep-href"
import { ROLE_ROOM_ID } from "./role-room-model"

export interface RoomLevels {
  /** A job id, or `role` for the target-role room. */
  id: string
  levels: LevelRow[]
}

export interface RoomAsk {
  key: string
  name: string
  /** Rooms asking for a level of it the person does not hold yet. */
  rooms: number
  /** The highest level any of those rooms asks. */
  required: number
  /** What the person holds (CV or practice) — the same in every room. */
  held: number
  /** The room asking the most of it; the row opens there. */
  roomId: string
}

export function roomAsks(rooms: RoomLevels[]): RoomAsk[] {
  const byKey = new Map<string, RoomAsk>()
  for (const room of rooms) {
    for (const row of room.levels) {
      if (!row.has_drill || row.held >= row.required) continue
      const id = row.key.toLowerCase()
      const seen = byKey.get(id)
      if (!seen) {
        byKey.set(id, {
          key: row.key,
          name: row.name,
          rooms: 1,
          required: row.required,
          held: row.held,
          roomId: room.id,
        })
        continue
      }
      seen.rooms += 1
      seen.held = Math.max(seen.held, row.held)
      // A strictly higher ask moves the door; a tie stays with the room the
      // rail lists first.
      if (row.required > seen.required) {
        seen.required = row.required
        seen.roomId = room.id
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      (b.required - b.held) - (a.required - a.held)
      || b.rooms - a.rooms
      || a.name.localeCompare(b.name),
  )
}

/**
 * "From saved jobs": what jobs the person saved asked for, after those listings
 * were unloaded (Carried Asks). They have no room any more, so each opens in the
 * target-role room, which serves any skill (ONE_PREP P7). `rooms` counts the
 * jobs that asked. A skill a live room already lists is shown there, once.
 */
export function carriedAsks(rows: CarriedRow[], shown: RoomAsk[]): RoomAsk[] {
  const listed = new Set(shown.map((ask) => ask.key.toLowerCase()))
  const jobs = new Map(rows.map((row) => [row.key.toLowerCase(), row.jobs]))
  return roomAsks([{ id: ROLE_ROOM_ID, levels: rows }])
    .filter((ask) => !listed.has(ask.key.toLowerCase()))
    .map((ask) => ({ ...ask, rooms: jobs.get(ask.key.toLowerCase()) ?? 1 }))
}

export function askHref(ask: RoomAsk): string {
  return prepHref({ jobId: ask.roomId === ROLE_ROOM_ID ? null : ask.roomId, skill: ask.key })
}
