/**
 * match-score — "asks proved": how many of this job's asks the CV in front of
 * the person proves.
 *
 * MATCH1 (Shivam, 2026-11-30). One job used to show two numbers called "Match":
 * the judge's verdict on the card ("82 Strong") and a CV number here that also
 * subtracted a content penalty, so it read 0 for almost everyone. Someone read 82
 * on the card and 0 as they applied. Now "Match" is the judge's number alone (the
 * card and the Apply window, `match_score`), and the CV page counts asks.
 *
 * An ask is one of the JD's real requirements (Lane C coverage, parsed by a
 * judgment-lane model, never job_skills), classified against the person's career
 * stories AND their on-CV lines. Proved = covered. A partial is not proved yet,
 * so a fix that turns it into covered moves the count. CV issues (Quantify / Verb
 * / Cut) are not in it: they stay in the fix list and subtract from nothing.
 */

export interface CoverageCounts {
  covered: number
  weak: number
  gap: number
}

export function projectCoverage(
  rows: { status: string; source?: string; story_pointer: string }[] | undefined,
  hiddenTexts: Set<string>,
): CoverageCounts | null {
  if (!rows || rows.length === 0) return null
  let covered = 0
  let weak = 0
  let gap = 0
  for (const row of rows) {
    let status = row.status
    if (row.source === "cv" && row.story_pointer && hiddenTexts.has(row.story_pointer)) {
      status = "gap"
    }
    if (status === "covered") covered += 1
    else if (status === "weak") weak += 1
    else gap += 1
  }
  return { covered, weak, gap }
}

export interface AsksProved {
  proved: number
  total: number
}

/** Null until the coverage parse lands (or when it finds nothing): the header
 *  then shows no count, never a made-up one. */
export function asksProved(counts: CoverageCounts | null | undefined): AsksProved | null {
  if (!counts) return null
  const total = counts.covered + counts.weak + counts.gap
  if (total <= 0) return null
  return { proved: counts.covered, total }
}

/** Share proved, 0–100, for the meter's fill and band. */
export function provedPct(p: AsksProved): number {
  return Math.round((p.proved / p.total) * 100)
}
