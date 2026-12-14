import { backendRequest } from "@/lib/api"
import { formatCount } from "@/lib/format"
import type { RefreshState, RevealedJob } from "@/store/jobRefreshStore"

export const BACKGROUND_WORK_CHECK_EVENT = "myro:background-work-check"

export function announceBackgroundWorkCheck(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(BACKGROUND_WORK_CHECK_EVENT))
}

export interface ServerActiveWorkItem {
  kind: string
  job_type: string
  title: string
  detail: string
  href: string
  done: number | null
  total: number | null
  latest: string | null
  ticket_id: string | null
}

export interface ActiveWorkResponse {
  items: ServerActiveWorkItem[]
}

export async function fetchActiveWork(token: string): Promise<ActiveWorkResponse> {
  return backendRequest<ActiveWorkResponse>("/users/me/active-work", {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export type CVUploadStripPhase = "queued" | "finding_skills" | "saving" | "done"

export interface CVUploadStripState {
  phase: CVUploadStripPhase
  skillsDetected?: number
}

export interface JobRefreshStripSnapshot {
  state: RefreshState
  progressLabel: string | null
  progressDone: number | null
  progressTotal: number | null
  revealed: RevealedJob[]
  matchesWritten: number | null
  dismissedBanner: boolean
}

export interface TopStripBanner {
  id: string
  state: "running" | "done"
  headline: string
  detail: string | null
  progressRatio: number | null
  actionKind: "open_search_gate" | "see_matches" | "navigate" | null
  actionLabel: string | null
  actionHref: string | null
  dismissible: boolean
}

function latestRevealedLabel(revealed: RevealedJob[]): string | null {
  for (let i = revealed.length - 1; i >= 0; i -= 1) {
    const item = revealed[i]
    if (!item) continue
    const parts = [item.company, item.title].filter((v): v is string => Boolean(v && v.trim()))
    if (parts.length > 0) return parts.join(" · ")
  }
  return null
}

function actionLabelForHref(href: string, pathname: string): string | null {
  if (!href || pathname === href) return null
  if (href.startsWith("/cv")) return "Open CV"
  if (href.startsWith("/market")) return "Open Jobs"
  if (href.startsWith("/preparations")) return "Open Prep"
  return "Open"
}

export function resolveTopStripBanner({
  jobRefresh,
  gateOpen,
  cvUpload,
  serverItems,
  pathname,
}: {
  jobRefresh: JobRefreshStripSnapshot
  gateOpen: boolean
  cvUpload: CVUploadStripState | null
  serverItems: ServerActiveWorkItem[]
  pathname: string
}): TopStripBanner | null {
  // 1. Live Myro Search (JobRefresh SSE stream)
  const refreshLive =
    jobRefresh.state === "charging" ||
    jobRefresh.state === "queued" ||
    jobRefresh.state === "computing"

  if (refreshLive) {
    const done = jobRefresh.progressDone
    const total = jobRefresh.progressTotal
    const hasCounts = done != null && total != null && total > 0
    const headline = hasCounts
      ? `Evaluating role ${formatCount(done)} of ${formatCount(total)} against your CV`
      : jobRefresh.state === "queued" || jobRefresh.state === "charging"
        ? "Starting Myro Search against your CV"
        : "Evaluating live roles against your CV"
    const latest = latestRevealedLabel(jobRefresh.revealed)
    const ratio = hasCounts ? Math.max(0.05, Math.min(1, done / total)) : null
    return {
      id: "job_refresh_live",
      state: "running",
      headline,
      detail: latest ?? jobRefresh.progressLabel,
      progressRatio: ratio,
      actionKind: gateOpen ? null : "open_search_gate",
      actionLabel: gateOpen ? null : "View progress",
      actionHref: null,
      dismissible: false,
    }
  }

  // 2. Just-completed Myro Search while user is exploring (modal closed)
  if (jobRefresh.state === "done" && !jobRefresh.dismissedBanner && !gateOpen) {
    const n = jobRefresh.matchesWritten ?? 0
    const headline =
      n > 0
        ? `Myro vetted ${formatCount(n)} ${n === 1 ? "role" : "roles"} for you`
        : "Myro Search finished checking your pile"
    return {
      id: "job_refresh_done",
      state: "done",
      headline,
      detail: n > 0 ? "Ranked against your CV and direction" : null,
      progressRatio: 1,
      actionKind: "see_matches",
      actionLabel: "See matches",
      actionHref: "/market",
      dismissible: true,
    }
  }

  // 3. Active CV upload phases (persisted across routes by CVUploadLifecycleObserver)
  if (cvUpload) {
    if (cvUpload.phase === "queued") {
      return {
        id: "cv_upload_queued",
        state: "running",
        headline: "Reading your CV",
        detail: "Queued for skill extraction · Step 1 of 3",
        progressRatio: 0.2,
        actionKind: pathname.startsWith("/cv") ? null : "navigate",
        actionLabel: actionLabelForHref("/cv", pathname),
        actionHref: "/cv",
        dismissible: false,
      }
    }
    if (cvUpload.phase === "finding_skills") {
      return {
        id: "cv_upload_skills",
        state: "running",
        headline: "Reading your CV",
        detail: "Extracting skills & experience · Step 2 of 3",
        progressRatio: 0.6,
        actionKind: pathname.startsWith("/cv") ? null : "navigate",
        actionLabel: actionLabelForHref("/cv", pathname),
        actionHref: "/cv",
        dismissible: false,
      }
    }
    if (cvUpload.phase === "saving") {
      return {
        id: "cv_upload_saving",
        state: "running",
        headline: "Saving your CV profile",
        detail: "Building your baseline CV · Step 3 of 3",
        progressRatio: 0.9,
        actionKind: pathname.startsWith("/cv") ? null : "navigate",
        actionLabel: actionLabelForHref("/cv", pathname),
        actionHref: "/cv",
        dismissible: false,
      }
    }
    if (cvUpload.phase === "done" && !pathname.startsWith("/cv")) {
      const skillsNote =
        cvUpload.skillsDetected && cvUpload.skillsDetected > 0
          ? `${formatCount(cvUpload.skillsDetected)} skills mapped`
          : "Ready to edit and tailor"
      return {
        id: "cv_upload_done",
        state: "done",
        headline: "Your CV analysis is ready",
        detail: skillsNote,
        progressRatio: 1,
        actionKind: "navigate",
        actionLabel: "Open CV",
        actionHref: "/cv",
        dismissible: true,
      }
    }
  }

  // 4. Server-reported ActiveWork (e.g. cv_structured_enrich, job_brain_eval, story_ingest, feed_warm)
  const lead = serverItems[0]
  if (lead) {
    const hasCounts = lead.done != null && lead.total != null && lead.total > 0
    const headline =
      lead.kind === "job_refresh" && hasCounts
        ? `Evaluating role ${formatCount(lead.done!)} of ${formatCount(lead.total!)} against your CV`
        : lead.title
    const detail = lead.latest || lead.detail || null
    const navLabel = actionLabelForHref(lead.href, pathname)
    return {
      id: `server_${lead.kind}`,
      state: "running",
      headline,
      detail,
      progressRatio: hasCounts ? Math.max(0.05, Math.min(1, lead.done! / lead.total!)) : null,
      actionKind: navLabel ? "navigate" : null,
      actionLabel: navLabel,
      actionHref: navLabel ? lead.href : null,
      dismissible: false,
    }
  }

  return null
}
