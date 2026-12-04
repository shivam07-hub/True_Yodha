import type { CollectionStage } from "@/lib/api"

/**
 * The one ribbon on /market (#73 One Home). "Picked for you" is the open feed:
 * Myro's picks, then the browse feed. The other three are the person's own
 * stages from the Collection Record, in the order they move through them.
 */
export type HomeTab = "picked" | "saved" | "tailored" | "applied"
export type StageTab = Exclude<HomeTab, "picked">

export const HOME_TABS: ReadonlyArray<{ key: HomeTab; label: string }> = [
  { key: "picked", label: "Picked for you" },
  { key: "saved", label: "Saved" },
  { key: "tailored", label: "Tailored" },
  { key: "applied", label: "Applied" },
]

/** `?tab=` on /market. Anything else, including no param, is the open feed. */
export function parseHomeTab(value: string | null): HomeTab {
  return value === "saved" || value === "tailored" || value === "applied" ? value : "picked"
}

/**
 * Which tab holds a job in this stage. `found` is Myro's own picks, which open
 * the feed. `closed` has no tab: the listing is down, so the feed is the place
 * to go next.
 */
export function homeTabForStage(stage: CollectionStage): HomeTab {
  if (stage === "saved" || stage === "tailored" || stage === "applied") return stage
  return "picked"
}

/** The URL for a tab, optionally opening one job in it. */
export function homeHref(tab: HomeTab, jobId?: string | null): string {
  const params = new URLSearchParams()
  if (tab !== "picked") params.set("tab", tab)
  if (jobId && tab !== "picked") params.set("jobId", jobId)
  const query = params.toString()
  return `/market${query ? `?${query}` : ""}`
}
