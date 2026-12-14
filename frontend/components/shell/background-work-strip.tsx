"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { getPersistedCVUploadJobId } from "@/lib/api"
import {
  announceBackgroundWorkCheck,
  BACKGROUND_WORK_CHECK_EVENT,
  fetchActiveWork,
  resolveTopStripBanner,
  type CVUploadStripPhase,
  type CVUploadStripState,
  type TopStripBanner,
} from "@/lib/active-work"
import {
  CV_UPLOAD_JOB_EVENT,
  CV_UPLOAD_PROGRESS_EVENT,
  CV_UPLOAD_TERMINAL_EVENT,
  type CVUploadProgressEventDetail,
  type CVUploadTerminalEventDetail,
} from "@/lib/cv-upload-events"
import { useSession } from "@/lib/hooks/use-auth"
import { useViewport } from "@/mobile"
import { useJobRefreshStore } from "@/store/jobRefreshStore"
import { openRefreshGate, useRefreshGateStore } from "@/store/refreshGateStore"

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
 * Shell-wide Background-Work Top Strip.
 *
 * Mounted once in desktop chrome (`AuthedTopStrip`) and once in phone chrome
 * (`MobileTopBar`), gated on viewport so only the active chrome adapter drives
 * queries and `html[data-work-strip]`. Collapses to `null` (0px) when idle.
 */
export function BackgroundWorkStrip({ variant }: { variant: "desktop" | "mobile" }) {
  const { isDesktop } = useViewport()
  const activeForViewport = variant === "desktop" ? isDesktop : !isDesktop
  const { token } = useSession()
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
  const [probeTicksRemaining, setProbeTicksRemaining] = useState(0)
  const doneClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!activeForViewport) return
    if (getPersistedCVUploadJobId()) {
      setCvUpload((prev) => prev ?? { phase: "finding_skills" })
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
        // CV upload spawns `cv_structured_enrich` on the fast lane — check server work briefly.
        announceBackgroundWorkCheck()
        if (doneClearTimerRef.current) clearTimeout(doneClearTimerRef.current)
        doneClearTimerRef.current = setTimeout(() => {
          setCvUpload((cur) => (cur?.phase === "done" ? null : cur))
        }, 8_000)
      } else {
        setCvUpload(null)
      }
    }
    const onWorkCheck = () => {
      setProbeTicksRemaining(3)
    }

    window.addEventListener(CV_UPLOAD_JOB_EVENT, onStart)
    window.addEventListener(CV_UPLOAD_PROGRESS_EVENT, onProgress)
    window.addEventListener(CV_UPLOAD_TERMINAL_EVENT, onTerminal)
    window.addEventListener(BACKGROUND_WORK_CHECK_EVENT, onWorkCheck)
    return () => {
      window.removeEventListener(CV_UPLOAD_JOB_EVENT, onStart)
      window.removeEventListener(CV_UPLOAD_PROGRESS_EVENT, onProgress)
      window.removeEventListener(CV_UPLOAD_TERMINAL_EVENT, onTerminal)
      window.removeEventListener(BACKGROUND_WORK_CHECK_EVENT, onWorkCheck)
      if (doneClearTimerRef.current) clearTimeout(doneClearTimerRef.current)
    }
  }, [activeForViewport])

  const { data: activeWorkData } = useQuery({
    queryKey: ["activeWork", token],
    queryFn: async () => {
      if (probeTicksRemaining > 0) {
        setProbeTicksRemaining((n) => Math.max(0, n - 1))
      }
      return fetchActiveWork(token!)
    },
    enabled: Boolean(token) && activeForViewport,
    staleTime: 2_500,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? []
      if (items.length > 0 || probeTicksRemaining > 0) return 3_000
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
