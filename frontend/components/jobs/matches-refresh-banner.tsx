"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import "@/components/dashboard/dashboard.css"
import { Button } from "@/components/ui/button"
import { useParticleMoment } from "@/components/particle"
import { announceBackgroundWorkCheck } from "@/components/shell/background-work-strip"
import { jobs, type MatchHealth } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { useJobMatches } from "@/lib/hooks/use-job-matches"
import { useMyroSearch } from "@/lib/hooks/use-myro-search"
import { openRefreshGate } from "@/store/refreshGateStore"
import { useLaneYields } from "@/store/matchRunStore"

/**
 * Myro Search host on Jobs (/market). Owns the new-inventory → search flow:
 *   - keeps the shared matches cache (`dataKeys.jobs()`) warm;
 *   - hosts `<PreflightGate>`, including the `?search=1` deep-link handoff;
 *   - fires the successful-refresh celebration;
 *   - surfaces a free recovery retry strictly when a prior AI pass failed or degraded.
 */
export function MatchesRefreshBanner({ token }: { token: string | null }) {
  const { refreshVm, gate } = useMyroSearch(token)
  const fireMoment = useParticleMoment()
  const yieldLane = useLaneYields()

  const { data: matchesData } = useJobMatches(token, !yieldLane)

  const firedRef = useRef(false)
  useEffect(() => {
    if (refreshVm.state === "done" && (refreshVm.matchesWritten ?? 0) > 0) {
      if (!firedRef.current) {
        firedRef.current = true
        fireMoment({ intensity: 1.4 })
      }
    } else {
      firedRef.current = false
    }
  }, [refreshVm.state, refreshVm.matchesWritten, fireMoment])

  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    if (params.get("search") !== "1") return
    params.delete("search")
    const qs = params.toString()
    window.history.replaceState({}, "", window.location.pathname + (qs ? `?${qs}` : ""))
    openRefreshGate()
  }, [])

  return (
    <>
      <MatchVettingBanner token={token} health={matchesData?.match_health} />
      {gate}
    </>
  )
}

/**
 * Honest Career-Ops failure recovery banner. Shown ONLY when an attempted AI
 * vetting pass actually failed (`failed`) or degraded to un-vetted overlap
 * (`overlap_only`). Un-searched directions are normal on a user-pulled platform
 * (`ADR-0027` amended) and never trigger a warning banner here.
 */
export function MatchVettingBanner({ token, health }: { token: string | null; health?: MatchHealth }) {
  const queryClient = useQueryClient()
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    if (!retrying || !token) return
    let ticks = 0
    const id = window.setInterval(() => {
      ticks += 1
      void queryClient.invalidateQueries({ queryKey: dataKeys.jobs() })
      if (ticks >= 15) {
        setRetrying(false)
      }
    }, 4000)
    return () => window.clearInterval(id)
  }, [retrying, token, queryClient])

  useEffect(() => {
    if (retrying && health && health !== "failed" && health !== "overlap_only") {
      setRetrying(false)
    }
  }, [retrying, health])

  const needsBanner = health === "overlap_only" || health === "failed"
  if (!needsBanner && !retrying) return null

  async function onRetry() {
    if (!token || retrying) return
    setRetrying(true)
    try {
      await jobs.retryMatches(token)
      announceBackgroundWorkCheck()
    } catch {
      setRetrying(false)
    }
  }

  const failed = health === "failed"
  return (
    <div className="db db-stale db-vetting" style={{ marginTop: 14 }} role="status" aria-live="polite">
      <span>
        {retrying
          ? "Re-checking these with Myro Ops…"
          : failed
            ? "Myro Ops couldn’t rank your matches. Your matches aren’t AI-vetted yet."
            : "These matches aren’t AI-vetted yet — Myro Ops couldn’t finish."}
      </span>
      <Button variant="neutral" size="sm" loading={retrying} onClick={onRetry}>
        {retrying ? "Retrying…" : "Retry — free"}
      </Button>
    </div>
  )
}
