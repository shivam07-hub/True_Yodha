/**
 * The two caps on a career target.
 *
 * The definition is `backend/app/services/career_target.py`; these repeat it,
 * and `backend/tests/test_target_limits.py` fails if they stop being equal.
 * They used to live one per surface and drifted: the screen allowed five
 * cities while the request model still said three, so the fourth city was a
 * 422 the person could only retry.
 */

/** How many cities a person may target. */
export const MAX_TARGET_LOCATIONS = 5

/** How many kinds of work a person may target. Wide on purpose — retrieval ORs
 *  across them into one ranked list, so the cap only bounds the array. */
export const MAX_TARGET_ROLES = 20

/** The first place a person is searching, or "". */
export function primaryLocation(profile: { target_locations?: string[] | null } | null | undefined): string {
  const first = (profile?.target_locations ?? []).find((place) => place.trim())
  return first ? first.trim() : ""
}

/** Five onboarding Direction screens, in the order they narrow the search:
 *  the field bounds what can be suggested, the work defines it, the level
 *  bounds it, the place filters it, and the rest only colours it. */
export const DIRECTION_STEP_KEYS = ["band", "work", "level", "where", "about"] as const
export type DirectionStepKey = (typeof DIRECTION_STEP_KEYS)[number]

/**
 * First unanswered Direction step, or "The work" (`work`) when every field
 * already has a stored answer (e.g. a returning user confirming/changing Target
 * Direction after replacing their Main CV). Unlike Myro Search's final "Sign
 * off" card, Direction's last step (`about`) hides the role picker — opening on
 * `work` puts the current Target Role and the new CV's role suggestions first.
 */
export function initialDirectionStepIndex(needs: Record<DirectionStepKey, boolean>): number {
  const first = DIRECTION_STEP_KEYS.findIndex((key) => needs[key])
  return first === -1 ? DIRECTION_STEP_KEYS.indexOf("work") : first
}
