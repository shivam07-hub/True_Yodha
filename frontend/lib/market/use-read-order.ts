"use client"

import { useCallback, useMemo, useState } from "react"
import { useLaneYields } from "@/store/matchRunStore"
import {
  createReadOrderState,
  deriveMarketGates,
  markStageSettled,
  type MarketReadGates,
  type MarketStage,
} from "./read-order"

export interface MarketReadOrderController extends MarketReadGates {
  onFeedSettled: () => void
  onHeroSettled: () => void
  onDemandSettled: () => void
  onAnalyticsSettled: () => void
}

/**
 * Thin React adapter over the pure Market Read-Order module.
 */
export function useMarketReadOrder(
  token: string | null,
  profileSettled: boolean,
): MarketReadOrderController {
  const [state, setState] = useState(createReadOrderState)
  const laneYielding = useLaneYields()

  const settle = useCallback(
    (stage: MarketStage) => {
      setState((prev) => markStageSettled(prev, stage, token))
    },
    [token],
  )

  const onFeedSettled = useCallback(() => settle("feed"), [settle])
  const onHeroSettled = useCallback(() => settle("hero"), [settle])
  const onDemandSettled = useCallback(() => settle("demand"), [settle])
  const onAnalyticsSettled = useCallback(() => settle("analytics"), [settle])

  const gates = useMemo(
    () => deriveMarketGates(state, { token, profileSettled, laneYielding }),
    [state, token, profileSettled, laneYielding],
  )

  return {
    ...gates,
    onFeedSettled,
    onHeroSettled,
    onDemandSettled,
    onAnalyticsSettled,
  }
}
