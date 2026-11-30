/**
 * The one link builder into a Preparation room (ARCHITECTURE_ONE_PREP.md P7).
 *
 * `/practice` and `/skills` stopped being destinations: practice runs in a
 * room's step 2, the score heads the target-role room's step 1. Every link that
 * used to go there names a room, a step, and maybe a skill, and is built here.
 *
 * - `jobId` names a job's room. Pass it only for context the reader came from;
 *   a job that is not a room (never saved, or its listing closed) falls back to
 *   the target-role room on the same skill, so a job card's gap chip never
 *   lands on "this room doesn't exist".
 * - No `jobId` is the target-role room.
 * - A `skill` is a step-2 ask: the step defaults to 2.
 */

/** The target-role room (`ROLE_ROOM_ID`, held equal by role-room-model.test). */
const ROLE_ROOM_PATH = "/preparations/role"

export function prepHref({
  jobId = null,
  skill = null,
  step = null,
}: {
  jobId?: string | null
  skill?: string | null
  step?: 1 | 2 | 3 | 4 | null
} = {}): string {
  const job = jobId?.trim()
  const path = job ? `/preparations/${encodeURIComponent(job)}` : ROLE_ROOM_PATH
  const asked = skill?.trim()
  const params = new URLSearchParams()
  const at = step ?? (asked ? 2 : null)
  if (at) params.set("step", String(at))
  if (asked) params.set("skill", asked)
  const query = params.toString()
  return query ? `${path}?${query}` : path
}
