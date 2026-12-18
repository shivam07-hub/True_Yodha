/**
 * useCvVersionsRead — GET /cv/versions plus the layout wait every CV surface
 * shares: bounded polling, the 45s window, retry, and one stall report.
 *
 * React adapter over `lib/cv/layout-readiness.ts` (pure, unit-tested). The
 * Main CV, a job's playground, the export page and onboarding all read their
 * CV through this hook, so none of them can go back to an unbounded poll or a
 * silent skeleton. specs/ARCHITECTURE_CV_RESILIENCE_AND_PERF.md D2.
 */
"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { cv, emitCvInterfaceIssue, type CVInterfaceSurface, type CVVersion } from "@/lib/api"
import {
  CV_LAYOUT_WAIT_TIMEOUT_MS,
  baselineIsRenderable,
  layoutIssue,
  layoutState,
  nextLayoutPollInterval,
  type CvLayoutState,
} from "@/lib/cv/layout-readiness"
import { latestBaseline } from "@/lib/cv/durable-answer"
import { dataKeys } from "@/lib/domain-data"

export interface CvLayout {
  state: CvLayoutState
  /** Baseline exists, nothing renderable yet, still inside the window. */
  pending: boolean
  /** Baseline exists, nothing renderable, window passed. */
  timedOut: boolean
  /** How long the wait ran when it timed out (0 otherwise). */
  waitedMs: number
  /** Restart the window and read again. */
  retry: () => void
}

export function useCvVersionsRead({
  token,
  jobId,
  enabled,
  surface,
  staleTime = 30 * 1000,
  isRenderable = baselineIsRenderable,
}: {
  token: string | null
  jobId: string | null
  enabled: boolean
  /** Where the person is. Stalls are reported under this name. */
  surface: CVInterfaceSurface
  staleTime?: number
  /** Can this surface show the person something from these rows? Default:
   *  the latest baseline has content. Keep the function stable (useCallback). */
  isRenderable?: (versions: CVVersion[] | undefined) => boolean
}) {
  const waitStartRef = useRef<number | null>(null)
  const renderableRef = useRef(isRenderable)
  renderableRef.current = isRenderable

  const query = useQuery({
    queryKey: dataKeys.cvVersions(jobId),
    queryFn: () => cv.versions.list(token!, jobId),
    enabled: enabled && !!token,
    staleTime,
    refetchInterval: (q) => {
      const versions = q.state.data?.versions
      if (latestBaseline(versions) && !renderableRef.current(versions) && waitStartRef.current == null) {
        waitStartRef.current = Date.now()
      }
      return nextLayoutPollInterval(versions, waitStartRef.current, Date.now(), renderableRef.current)
    },
  })

  const versions = query.data?.versions
  const baselineId = latestBaseline(versions)?.id ?? null
  const needsLayout = baselineId != null && !isRenderable(versions)

  const [timedOut, setTimedOut] = useState(false)
  const [waitedMs, setWaitedMs] = useState(0)
  const [retryNonce, setRetryNonce] = useState(0)
  const prevBaselineRef = useRef<number | null>(null)

  // The window: starts when a baseline is waiting on layout, restarts on a new
  // baseline or a retry, and clears the moment there is something to show.
  useEffect(() => {
    if (!enabled || !needsLayout) {
      waitStartRef.current = null
      prevBaselineRef.current = baselineId
      setTimedOut(false)
      setWaitedMs(0)
      return
    }
    if (prevBaselineRef.current !== baselineId || waitStartRef.current == null) {
      prevBaselineRef.current = baselineId
      waitStartRef.current = Date.now()
    }
    const startedAt = waitStartRef.current
    const remaining = CV_LAYOUT_WAIT_TIMEOUT_MS - (Date.now() - startedAt)
    if (remaining <= 0) {
      setWaitedMs(Date.now() - startedAt)
      setTimedOut(true)
      return
    }
    setTimedOut(false)
    const timer = setTimeout(() => {
      setWaitedMs(Date.now() - startedAt)
      setTimedOut(true)
    }, remaining)
    return () => clearTimeout(timer)
  }, [enabled, needsLayout, baselineId, retryNonce])

  const state: CvLayoutState = query.isLoading
    ? "preparing"
    : timedOut && needsLayout
      ? "stalled"
      : layoutState({
          versions,
          isError: query.isError,
          isRenderable,
          // The timer owns "stalled"; the pure read never times out on its own here.
          waitStartedAtMs: null,
        })

  // One report per surface, reason, baseline and job.
  const reportedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!enabled || !token) return
    const issue = layoutIssue({ surface, state, versions, jobId, waitedMs })
    if (!issue || reportedRef.current.has(issue.key)) return
    reportedRef.current.add(issue.key)
    emitCvInterfaceIssue(token, issue.payload)
  }, [enabled, token, surface, state, versions, jobId, waitedMs])

  const refetch = query.refetch
  const retry = useCallback(() => {
    waitStartRef.current = Date.now()
    setTimedOut(false)
    setWaitedMs(0)
    setRetryNonce((n) => n + 1)
    void refetch()
  }, [refetch])

  const layout: CvLayout = {
    state,
    pending: needsLayout && !timedOut,
    timedOut: needsLayout && timedOut,
    waitedMs: needsLayout && timedOut ? waitedMs : 0,
    retry,
  }
  return { query, versions, layout }
}
