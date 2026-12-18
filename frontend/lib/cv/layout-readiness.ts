/**
 * CV layout readiness — the one answer to "can this person see their CV yet,
 * and if not, what do we tell them and the operator?"
 *
 * A baseline's text (`body_text`) lands at upload; its layout (`cv_structured`)
 * is a later write. Between the two, every CV surface waits the same way:
 * poll `GET /cv/versions` for a bounded window, say honestly that the CV is
 * being prepared, and after the window offer Upload fresh CV / Try again and
 * report the stall once. Before this module the rule was copied into four
 * files; a fifth surface that missed one copy was a silent skeleton again
 * (2026-12-18, baseline #5). specs/ARCHITECTURE_CV_RESILIENCE_AND_PERF.md D2.
 *
 * Pure: no React, no DOM, no network. `use-cv-versions-read.ts` adapts it.
 */
import type { CVInterfaceIssueReason, CVInterfaceSurface, CVVersion } from "@/lib/api"
import { hasCvContent, latestBaseline } from "@/lib/cv/durable-answer"

export const CV_LAYOUT_POLL_MS = 2500
export const CV_LAYOUT_WAIT_TIMEOUT_MS = 45_000

/** `none` no CV uploaded · `ready` a CV to show · `preparing` inside the wait
 *  window · `stalled` past it · `error` the versions read itself failed. */
export type CvLayoutState = "none" | "ready" | "preparing" | "stalled" | "error"

/** Default: the latest baseline is the CV a surface shows. A surface that can
 *  render something else (a job's own paper) passes its own answer. */
export function baselineIsRenderable(versions: CVVersion[] | undefined): boolean {
  return hasCvContent(latestBaseline(versions)?.cv_structured)
}

export function layoutState({
  versions,
  isError = false,
  isRenderable = baselineIsRenderable,
  waitStartedAtMs,
  nowMs = Date.now(),
}: {
  versions: CVVersion[] | undefined
  isError?: boolean
  isRenderable?: (versions: CVVersion[] | undefined) => boolean
  waitStartedAtMs: number | null
  nowMs?: number
}): CvLayoutState {
  if (isError) return "error"
  if (!latestBaseline(versions)) return "none"
  if (isRenderable(versions)) return "ready"
  if (waitStartedAtMs != null && nowMs - waitStartedAtMs >= CV_LAYOUT_WAIT_TIMEOUT_MS) return "stalled"
  return "preparing"
}

/** React Query `refetchInterval`: poll only while preparing. Never for a
 *  person with no CV, never past the window. */
export function nextLayoutPollInterval(
  versions: CVVersion[] | undefined,
  waitStartedAtMs: number | null,
  nowMs: number = Date.now(),
  isRenderable: (versions: CVVersion[] | undefined) => boolean = baselineIsRenderable,
): number | false {
  return layoutState({ versions, isRenderable, waitStartedAtMs, nowMs }) === "preparing"
    ? CV_LAYOUT_POLL_MS
    : false
}

/** Backwards-compatible four-state reading (no error input). */
export function layoutReadiness(
  versions: CVVersion[] | undefined,
  waitStartedAtMs: number | null,
  nowMs: number = Date.now(),
): Exclude<CvLayoutState, "error"> {
  return layoutState({ versions, waitStartedAtMs, nowMs }) as Exclude<CvLayoutState, "error">
}

export interface CvLayoutIssue {
  /** Dedupe key: one report per surface, reason, baseline and job. */
  key: string
  payload: {
    surface: CVInterfaceSurface
    reason: CVInterfaceIssueReason
    baselineVersionId: number | null
    jobId: string | null
    waitedMs: number | null
    detail: string
  }
}

/** The operator report a state deserves, or null. `stalled` and `error` are
 *  reported; every other state is a working CV or an honest wait. */
export function layoutIssue({
  surface,
  state,
  versions,
  jobId,
  waitedMs,
}: {
  surface: CVInterfaceSurface
  state: CvLayoutState
  versions: CVVersion[] | undefined
  jobId: string | null
  waitedMs: number
}): CvLayoutIssue | null {
  if (state !== "stalled" && state !== "error") return null
  const baseline = latestBaseline(versions)
  const baselineVersionId = baseline?.id ?? null
  const reason: CVInterfaceIssueReason = state === "error" ? "versions_error" : "layout_timeout"
  const detail = state === "error"
    ? "cv_versions_query_error"
    : baseline?.body_text?.trim()
      ? "body_text_present_structured_empty"
      : "body_text_and_structured_empty"
  return {
    key: `${surface}:${reason}:${baselineVersionId ?? "none"}:${jobId ?? ""}`,
    payload: {
      surface,
      reason,
      baselineVersionId,
      jobId,
      waitedMs: state === "stalled" ? waitedMs : null,
      detail,
    },
  }
}
