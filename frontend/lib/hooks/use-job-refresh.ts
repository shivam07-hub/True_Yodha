"use client"

import { useCallback, useEffect } from "react"
import type { RefreshOutcomeKind } from "@/lib/api"
import {
  REFRESH_XP_COST,
  refreshIsLive,
  useJobRefreshStore,
  type AttachedTicket,
  type RefreshState,
  type RevealedJob,
} from "@/store/jobRefreshStore"
import { useXPStore } from "@/store/xpStore"

export { REFRESH_XP_COST, refreshIsLive, type AttachedTicket, type RefreshOutcomeKind, type RefreshState, type RevealedJob }

export interface UseJobRefreshResult {
  state: RefreshState
  progressLabel: string | null
  cost: number
  canAfford: boolean
  matchesWritten: number | null
  outcomeKind: RefreshOutcomeKind | null
  errorMessage: string | null
  progressDone: number | null
  progressTotal: number | null
  revealed: RevealedJob[]
  refresh: () => void
  attach: (ticket: AttachedTicket) => void
  reset: () => void
}

/**
 * Shell-persistent Job Refresh view-model (ADR-0009).
 *
 * Backed by `useJobRefreshStore` so navigating from `/market` to `/cv`,
 * `/preparations`, or public pages never aborts an in-flight Myro Search stream,
 * and every chrome adapter (`PreflightGate`, `MatchesRefreshBanner`, and
 * `BackgroundWorkStrip`) reads one live count and role tape.
 */
export function useJobRefresh(token: string | null): UseJobRefreshResult {
  const balance = useXPStore((s) => s.balance)
  const state = useJobRefreshStore((s) => s.state)
  const progressLabel = useJobRefreshStore((s) => s.progressLabel)
  const matchesWritten = useJobRefreshStore((s) => s.matchesWritten)
  const outcomeKind = useJobRefreshStore((s) => s.outcomeKind)
  const errorMessage = useJobRefreshStore((s) => s.errorMessage)
  const progressDone = useJobRefreshStore((s) => s.progressDone)
  const progressTotal = useJobRefreshStore((s) => s.progressTotal)
  const revealed = useJobRefreshStore((s) => s.revealed)
  const startRefresh = useJobRefreshStore((s) => s.startRefresh)
  const attachTicket = useJobRefreshStore((s) => s.attachTicket)
  const reset = useJobRefreshStore((s) => s.reset)

  // Clear any in-flight stream if the user signs out.
  useEffect(() => {
    if (!token && state !== "idle") {
      reset()
    }
  }, [token, state, reset])

  const refresh = useCallback(() => {
    void startRefresh(token)
  }, [startRefresh, token])

  const attach = useCallback(
    (ticket: AttachedTicket) => {
      attachTicket(token, ticket)
    },
    [attachTicket, token],
  )

  return {
    state,
    progressLabel,
    cost: REFRESH_XP_COST,
    canAfford: balance >= REFRESH_XP_COST,
    matchesWritten,
    outcomeKind,
    errorMessage,
    progressDone,
    progressTotal,
    revealed,
    refresh,
    attach,
    reset,
  }
}
