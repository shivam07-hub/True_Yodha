"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { getPersistedCVUploadJobId, users, type ActiveWorkItem } from "@/lib/api"
import {
  CV_UPLOAD_JOB_EVENT,
  CV_UPLOAD_PROGRESS_EVENT,
  CV_UPLOAD_TERMINAL_EVENT,
  type CVUploadProgressEventDetail,
  type CVUploadTerminalEventDetail,
} from "@/lib/cv-upload-events"
import { dataKeys } from "@/lib/domain-data"
import { formatCount } from "@/lib/format"
import { useSession } from "@/lib/hooks/use-auth"
import {
  refreshIsLive,
  useJobRefreshStore,
  type RefreshState,
  type RevealedJob,
} from "@/lib/hooks/use-job-refresh"
import { useViewport } from "@/mobile"
import { openRefreshGate, useRefreshGateStore } from "@/store/refreshGateStore"

export const BACKGROUND_WORK_CHECK_EVENT = "myro:background-work-check"
const PROBE_WINDOW_MS = 10_000
const ACTIVE_POLL_MS = 3_000

/**
 * Notify the shell that a user action just kicked off background work on a
 * server Work Lane so `BackgroundWorkStrip` checks `/users/me/active-work`
 * immediately instead of polling continuously while idle.
 */
export function announceBackgroundWorkCheck(): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(BACKGROUND_WORK_CHECK_EVENT))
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

function withExtraWorkSuffix(detail: string | null, extraCount: number): string | null {
  if (extraCount <= 0) return detail
  const suffix = `+${formatCount(extraCount)} more running`
  return detail ? `${detail} · ${suffix}` : suffix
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
  serverItems: ActiveWorkItem[]
  pathname: string
}): TopStripBanner | null {
  const nonRefreshServerCount = serverItems.filter((i) => i.kind !== "job_refresh").length

  // 1. Live Myro Search (JobRefresh SSE stream)
  if (refreshIsLive(jobRefresh.state)) {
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
    const extraCount = nonRefreshServerCount + (cvUpload && cvUpload.phase !== "done" ? 1 : 0)
    return {
      id: "job_refresh_live",
      state: "running",
      headline,
      detail: withExtraWorkSuffix(latest ?? jobRefresh.progressLabel, extraCount),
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
    const extraServer = serverItems.filter((i) => i.kind !== "cv_upload").length
    if (cvUpload.phase === "queued") {
      return {
        id: "cv_upload_queued",
        state: "running",
        headline: "Reading your CV",
        detail: withExtraWorkSuffix("Queued for skill extraction · Step 1 of 3", extraServer),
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
        detail: withExtraWorkSuffix("Extracting skills & experience · Step 2 of 3", extraServer),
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
        detail: withExtraWorkSuffix("Building your baseline CV · Step 3 of 3", extraServer),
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
    const baseDetail = lead.latest || lead.detail || null
    const detail = withExtraWorkSuffix(baseDetail, Math.max(0, serverItems.length - 1))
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

export function BackgroundWorkStripView({
  banner,
  variant,
  onAction,
  onDismiss,
}: {
  banner: TopStripBanner | null
  variant: "desktop" | "mobile"
  onAction?: () => void
  onDismiss?: () => void
}) {
  if (!banner) return null

  return (
    <div
      className={`tm-work-strip tm-work-strip--${variant}`}
      data-state={banner.state}
      data-work-id={banner.id}
      role="status"
      aria-live="polite"
    >
      <div className="tm-work-strip-inner">
        <span
          className="tm-work-strip-dot"
          data-state={banner.state}
          aria-hidden="true"
        />
        <div className="tm-work-strip-copy">
          <span className="tm-work-strip-headline">{banner.headline}</span>
          {banner.detail ? (
            <span className="tm-work-strip-detail"> · {banner.detail}</span>
          ) : null}
        </div>
        <div className="tm-work-strip-actions">
          {banner.actionLabel && onAction ? (
            <Button variant="neutral" size="sm" onClick={onAction}>
              {banner.actionLabel}
            </Button>
          ) : null}
          {banner.dismissible && onDismiss ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onDismiss}
              aria-label="Dismiss background status"
            >
              Dismiss
            </Button>
          ) : null}
        </div>
      </div>
      {banner.progressRatio != null && banner.state === "running" ? (
        <div className="tm-work-strip-track" aria-hidden="true">
          <div
            className="tm-work-strip-fill"
            style={{ transform: `scaleX(${banner.progressRatio})` }}
          />
        </div>
      ) : null}
    </div>
  )
}

function normalizeUploadPhase(raw: string | null | undefined): CVUploadStripPhase {
  if (raw === "saving") return "saving"
  if (raw === "finding_skills") return "finding_skills"
  return "queued"
}

/**
 * Deep shell-wide Background-Work Top Strip module.
 *
 * Mounted once in desktop chrome (`AuthedTopStrip`) and once in phone chrome
 * (`MobileTopBar`), gated on viewport so only the active chrome adapter drives
 * queries and `html[data-work-strip]`. Collapses to `null` (0px, 0 polling) when idle.
 */
export function BackgroundWorkStrip({ variant }: { variant: "desktop" | "mobile" }) {
  const { isDesktop } = useViewport()
  const activeForViewport = variant === "desktop" ? isDesktop : !isDesktop
  const { token } = useSession()
  const queryClient = useQueryClient()
  const pathname = usePathname() || "/"
  const router = useRouter()

  const refreshState = useJobRefreshStore((s) => s.state)
  const progressLabel = useJobRefreshStore((s) => s.progressLabel)
  const progressDone = useJobRefreshStore((s) => s.progressDone)
  const progressTotal = useJobRefreshStore((s) => s.progressTotal)
  const revealed = useJobRefreshStore((s) => s.revealed)
  const matchesWritten = useJobRefreshStore((s) => s.matchesWritten)
  const dismissedBanner = useJobRefreshStore((s) => s.dismissedBanner)
  const dismissRefreshBanner = useJobRefreshStore((s) => s.dismissBanner)
  const ensureStreamForServerTicket = useJobRefreshStore((s) => s.ensureStreamForServerTicket)
  const gateOpen = useRefreshGateStore((s) => s.open)

  const [cvUpload, setCvUpload] = useState<CVUploadStripState | null>(null)
  const probeUntilRef = useRef<number>(0)
  const doneClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!activeForViewport) return
    if (getPersistedCVUploadJobId()) {
      setCvUpload((prev) => prev ?? { phase: "finding_skills" })
    }

    const triggerWorkProbe = () => {
      probeUntilRef.current = Date.now() + PROBE_WINDOW_MS
      if (token) {
        void queryClient.invalidateQueries({ queryKey: dataKeys.activeWork() })
      }
    }

    const onStart = () => {
      if (doneClearTimerRef.current) clearTimeout(doneClearTimerRef.current)
      setCvUpload({ phase: "queued" })
    }
    const onProgress = (e: Event) => {
      const detail = (e as CustomEvent<CVUploadProgressEventDetail>).detail
      const phase = normalizeUploadPhase(detail?.status?.current_phase)
      setCvUpload({ phase })
    }
    const onTerminal = (e: Event) => {
      const detail = (e as CustomEvent<CVUploadTerminalEventDetail>).detail
      if (!detail) return
      if (detail.outcome === "done") {
        const skills =
          typeof detail.result?.skills_detected === "number"
            ? detail.result.skills_detected
            : undefined
        setCvUpload({ phase: "done", skillsDetected: skills })
        // CV upload spawns `cv_structured_enrich` on the fast lane — probe active-work cleanly.
        triggerWorkProbe()
        if (doneClearTimerRef.current) clearTimeout(doneClearTimerRef.current)
        doneClearTimerRef.current = setTimeout(() => {
          setCvUpload((cur) => (cur?.phase === "done" ? null : cur))
        }, 8_000)
      } else {
        setCvUpload(null)
      }
    }

    window.addEventListener(CV_UPLOAD_JOB_EVENT, onStart)
    window.addEventListener(CV_UPLOAD_PROGRESS_EVENT, onProgress)
    window.addEventListener(CV_UPLOAD_TERMINAL_EVENT, onTerminal)
    window.addEventListener(BACKGROUND_WORK_CHECK_EVENT, triggerWorkProbe)
    return () => {
      window.removeEventListener(CV_UPLOAD_JOB_EVENT, onStart)
      window.removeEventListener(CV_UPLOAD_PROGRESS_EVENT, onProgress)
      window.removeEventListener(CV_UPLOAD_TERMINAL_EVENT, onTerminal)
      window.removeEventListener(BACKGROUND_WORK_CHECK_EVENT, triggerWorkProbe)
      if (doneClearTimerRef.current) clearTimeout(doneClearTimerRef.current)
    }
  }, [activeForViewport, queryClient, token])

  const { data: activeWorkData } = useQuery({
    queryKey: [...dataKeys.activeWork(), token],
    queryFn: () => users.activeWork(token!),
    enabled: Boolean(token) && activeForViewport,
    staleTime: 2_500,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? []
      if (items.length > 0 || Date.now() < probeUntilRef.current) return ACTIVE_POLL_MS
      return false
    },
  })

  const serverItems = useMemo(() => activeWorkData?.items ?? [], [activeWorkData?.items])

  // Re-attach SSE stream after a full browser reload if a server JobRefresh ticket is live.
  useEffect(() => {
    if (!activeForViewport || !token) return
    const liveServerRefresh = serverItems.find(
      (item) => item.kind === "job_refresh" && item.ticket_id,
    )
    if (liveServerRefresh?.ticket_id) {
      ensureStreamForServerTicket(token, liveServerRefresh.ticket_id, {
        done: liveServerRefresh.done,
        total: liveServerRefresh.total,
        detail: liveServerRefresh.detail,
      })
    }
  }, [activeForViewport, ensureStreamForServerTicket, serverItems, token])

  const banner = activeForViewport
    ? resolveTopStripBanner({
        jobRefresh: {
          state: refreshState,
          progressLabel,
          progressDone,
          progressTotal,
          revealed,
          matchesWritten,
          dismissedBanner,
        },
        gateOpen,
        cvUpload,
        serverItems,
        pathname,
      })
    : null

  // Mobile fixed-topbar offset sync: adds `--tm-work-strip-h` ONLY when visible.
  useEffect(() => {
    if (variant !== "mobile" || !activeForViewport) return
    if (banner) {
      document.documentElement.dataset.workStrip = "open"
    } else {
      delete document.documentElement.dataset.workStrip
    }
    return () => {
      delete document.documentElement.dataset.workStrip
    }
  }, [activeForViewport, banner, variant])

  const handleAction = useCallback(() => {
    if (!banner) return
    if (banner.actionKind === "open_search_gate") {
      openRefreshGate("review")
      if (!pathname.startsWith("/market")) {
        router.push("/market")
      }
      return
    }
    if (banner.actionKind === "see_matches") {
      dismissRefreshBanner()
      if (!pathname.startsWith("/market")) {
        router.push("/market")
      }
      return
    }
    if (banner.actionKind === "navigate" && banner.actionHref) {
      if (banner.id === "cv_upload_done") {
        setCvUpload(null)
      }
      router.push(banner.actionHref)
    }
  }, [banner, dismissRefreshBanner, pathname, router])

  const handleDismiss = useCallback(() => {
    if (!banner) return
    if (banner.id === "job_refresh_done") {
      dismissRefreshBanner()
    } else if (banner.id === "cv_upload_done") {
      setCvUpload(null)
    }
  }, [banner, dismissRefreshBanner])

  if (!activeForViewport || !banner) return null

  return (
    <BackgroundWorkStripView
      banner={banner}
      variant={variant}
      onAction={banner.actionLabel ? handleAction : undefined}
      onDismiss={banner.dismissible ? handleDismiss : undefined}
    />
  )
}
