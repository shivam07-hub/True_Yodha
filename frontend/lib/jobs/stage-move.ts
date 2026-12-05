import type { CollectionStage } from "@/lib/api"

/**
 * One card, one main button, chosen by where the job is in the person's own
 * progress (#73 H2): Tailor CV until a CV exists for it, then Apply, then Prep
 * for interview. The same rule on every tab of One Home, so a job never changes
 * its verb because the person opened it from a different list.
 */
export type CardStage = "new" | "saved" | "tailored" | "applied" | "closed"
export type StageMove = "tailor" | "apply" | "prep" | "more"

/** The record's stage as the card sees it. A job with no record, and one Myro
 *  found but the person has not claimed, are both new to them. */
export function cardStage(stage: CollectionStage | null | undefined): CardStage {
  if (!stage || stage === "found") return "new"
  return stage
}

export const STAGE_MOVE: Record<CardStage, StageMove> = {
  new: "tailor",
  saved: "tailor",
  tailored: "apply",
  applied: "prep",
  closed: "more",
}

export const tailorHref = (jobId: string) => `/cv?jobId=${encodeURIComponent(jobId)}`
export const prepRoomHref = (jobId: string) => `/preparations/${encodeURIComponent(jobId)}`
