/**
 * Consecutive-day streak, ending today, from ISO datetimes or dates (any order).
 * Home's practice streak reads it off the days a Prep quiz was cleared.
 */
export function computeStreakFromDates(isoDates: string[]): number {
  const days = new Set(isoDates.map((d) => d.slice(0, 10)))
  let streak = 0
  const d = new Date()
  while (true) {
    const key = d.toISOString().slice(0, 10)
    if (!days.has(key)) break
    streak++
    d.setDate(d.getDate() - 1)
  }
  return streak
}
