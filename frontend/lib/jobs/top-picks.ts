import type { JobFeedItem } from "@/lib/api"

type PickRow = Pick<JobFeedItem, "company_name" | "legitimacy_tier">

/** A posting Myro asks the person to check before trusting ("check details"). */
export function isFlagged(job: Pick<JobFeedItem, "legitimacy_tier">): boolean {
  return job.legitimacy_tier === "caution" || job.legitimacy_tier === "suspicious"
}

/**
 * Myro's picks, as One Home shows them (#73 H4): never a flagged posting, and at
 * most one job per company. The rest stay in the list, just below the divider
 * where the browse feed begins, so nothing is hidden: a pick is a promise, and
 * three cards from one company or a posting we doubt break it.
 *
 * `rankedCount` is the length of the ranked head the server sent; the answer is
 * the reordered list and the new head length.
 */
export function topPicks<T extends PickRow>(jobs: T[], rankedCount: number): { jobs: T[]; rankedCount: number } {
  const head = jobs.slice(0, rankedCount)
  const kept: T[] = []
  const demoted: T[] = []
  const companies = new Set<string>()
  for (const job of head) {
    const company = (job.company_name ?? "").trim().toLowerCase()
    if (isFlagged(job) || (company && companies.has(company))) {
      demoted.push(job)
      continue
    }
    if (company) companies.add(company)
    kept.push(job)
  }
  return { jobs: [...kept, ...demoted, ...jobs.slice(rankedCount)], rankedCount: kept.length }
}
