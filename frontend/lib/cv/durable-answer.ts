import type { CVStructured, CVVersion } from "@/lib/api"

export const CV_LAYOUT_POLL_MS = 2500
export const CV_LAYOUT_WAIT_TIMEOUT_MS = 45_000

export type CvLayoutReadiness = "none" | "ready" | "preparing" | "stalled"

/** True when a payload is a CV we can show or edit, not an identity header. */
export function hasCvContent(value: CVStructured | null | undefined): value is CVStructured {
  if (!value) return false
  return Boolean(
    value.summary?.trim()
    || value.skills_line?.trim()
    || (value.experience ?? []).length
    || (value.projects ?? []).length
    || (value.education ?? []).length
    || (value.achievements ?? []).length
    || (value.certs ?? []).length,
  )
}

export function latestBaseline(versions: CVVersion[] | undefined): CVVersion | null {
  return (versions ?? []).reduce<CVVersion | null>((best, version) => {
    if (version.kind !== "baseline_upload") return best
    if (best == null || version.user_version_number > best.user_version_number) return version
    return best
  }, null)
}

/**
 * Derive whether the user's latest baseline CV layout (`cv_structured`) is
 * ready, still formatting in the background, or stalled past the wait window.
 *
 * - `"none"`: no baseline CV uploaded yet (never poll).
 * - `"ready"`: structured layout has content (stop polling).
 * - `"preparing"`: baseline exists without content and wait window is active.
 * - `"stalled"`: baseline exists without content past `CV_LAYOUT_WAIT_TIMEOUT_MS`.
 */
export function layoutReadiness(
  versions: CVVersion[] | undefined,
  waitStartedAtMs: number | null,
  nowMs: number = Date.now(),
): CvLayoutReadiness {
  const baseline = latestBaseline(versions)
  if (!baseline) return "none"
  if (hasCvContent(baseline.cv_structured)) return "ready"
  if (waitStartedAtMs != null && nowMs - waitStartedAtMs >= CV_LAYOUT_WAIT_TIMEOUT_MS) {
    return "stalled"
  }
  return "preparing"
}

/**
 * Bounded React Query `refetchInterval` helper for `GET /cv/versions`.
 * Polls ONLY while a baseline exists without structured content inside the wait
 * window — never for brand-new users with 0 baselines, and never indefinitely.
 */
export function nextLayoutPollInterval(
  versions: CVVersion[] | undefined,
  waitStartedAtMs: number | null,
  nowMs: number = Date.now(),
): number | false {
  return layoutReadiness(versions, waitStartedAtMs, nowMs) === "preparing"
    ? CV_LAYOUT_POLL_MS
    : false
}
