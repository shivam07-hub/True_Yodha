/**
 * The step-2 row a link's skill names (ARCHITECTURE_ONE_PREP.md P7).
 *
 * A link may ask for a skill the room does not list — a job card's gap chip, a
 * score lever. The retired practice page served any skill with a bank; here it
 * becomes a row of its own, read from the same practice ladder
 * (`GET /upskilling/skills`): the level held and whether a set exists. The
 * room never claims to ask for it.
 */
import type { LevelRow, UpskillingSkill } from "@/lib/api"

/** A row the link asked for that the room does not ask for itself; `unknown`
 *  when the practice ladder has no such skill, so no key to request it by. */
export type ShownRow = LevelRow & { unasked?: true; unknown?: true }

export const norm = (value: string) => value.trim().toLowerCase()

/** The row a link's skill names: one of the room's own, or one read from the
 *  practice ladder. `undefined` while the ladder is still being read. */
export function askedRow(
  rows: LevelRow[],
  focusKey: string | null,
  ladder: UpskillingSkill[] | undefined,
): { key: string; extra: ShownRow | null } | null | undefined {
  const wanted = focusKey ? norm(focusKey) : ""
  if (!wanted) return null
  const own = rows.find((r) => norm(r.key) === wanted || norm(r.name) === wanted)
  if (own) return { key: own.key, extra: null }
  if (!ladder) return undefined
  const skill = ladder.find((s) => norm(s.skill_key) === wanted || norm(s.display_name) === wanted)
  if (!skill) {
    // No set exists for it anywhere: say so on its own row.
    return {
      key: focusKey!,
      extra: { name: focusKey!.trim(), key: focusKey!, held: 0, required: 1, has_drill: false, unasked: true, unknown: true },
    }
  }
  return {
    key: skill.skill_key,
    extra: {
      name: skill.display_name,
      key: skill.skill_key,
      held: skill.cleared_level,
      required: skill.next_level,
      has_drill: skill.max_bank_level >= skill.next_level,
      unasked: true,
    },
  }
}
