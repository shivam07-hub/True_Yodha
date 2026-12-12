"use client"

/**
 * Thin React adapter over the deep Pre-flight Order controller
 * (`frontend/lib/preflight/order-controller.ts`, ADR-0028).
 */

import { useCallback, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"

import { preflight, tracks as tracksApi } from "@/lib/api"
import { invalidateTargetRoleData } from "@/lib/domain-data"
import {
  createTurnController,
  type ProposalVerdict,
  type TurnSnapshot,
} from "@/lib/preflight/order-controller"
import { invalidateOrder, useOrderMutations } from "@/lib/preflight/use-order"
import type { LineKind } from "@/lib/preflight/types"

export function useOrderTurns(token: string | null) {
  const client = useQueryClient()
  const { answerLine, rewordLine, addLine, apply, undo } = useOrderMutations(token)

  const latestRef = useRef({ token, client, addLine, apply, undo })
  latestRef.current = { token, client, addLine, apply, undo }

  const [snapshot, setSnapshot] = useState<TurnSnapshot>({
    proposals: [],
    proposalAnswers: {},
    pending: false,
    error: null,
  })

  const controllerRef = useRef<ReturnType<typeof createTurnController> | null>(null)
  if (!controllerRef.current) {
    controllerRef.current = createTurnController(
      {
        setSaid: (text) => preflight.setSaid(latestRef.current.token!, text),
        proposals: (input) => preflight.proposals(latestRef.current.token!, input),
        applyEffects: (effects, origin) =>
          latestRef.current.apply.mutateAsync({ effects, origin }),
        openTrack: (input) => tracksApi.open(latestRef.current.token!, input),
        addLine: (input) => latestRef.current.addLine.mutateAsync(input),
        undoEntry: (entryId) => latestRef.current.undo.mutateAsync(entryId),
        invalidateOrder: () => invalidateOrder(latestRef.current.client),
        invalidateFeed: () => invalidateTargetRoleData(latestRef.current.client),
      },
      (next) => setSnapshot(next),
    )
  }
  const controller = controllerRef.current

  const setError = useCallback((err: string | null) => controller.setError(err), [controller])
  const reset = useCallback(() => controller.reset(), [controller])
  const undoLast = useCallback((entryId: string) => controller.undoLast(entryId), [controller])
  const saySomething = useCallback(
    async (text: string) => {
      if (!latestRef.current.token) return
      await controller.saySomething(text)
    },
    [controller],
  )
  const proposeTopic = useCallback(
    async (topic: string) => {
      if (!latestRef.current.token) return
      await controller.proposeTopic(topic)
    },
    [controller],
  )
  const answerProposal = useCallback(
    (id: string, verdict: ProposalVerdict) => controller.answerProposal(id, verdict),
    [controller],
  )
  const addToSlot = useCallback(
    async (kind: LineKind, text: string, roleFamily?: string) => {
      if (!latestRef.current.token) return
      await controller.addToSlot(kind, text, roleFamily)
    },
    [controller],
  )

  return {
    answerLine,
    rewordLine,
    proposals: snapshot.proposals,
    proposalAnswers: snapshot.proposalAnswers,
    pending: snapshot.pending,
    error: snapshot.error,
    setError,
    reset,
    undoLast,
    saySomething,
    proposeTopic,
    answerProposal,
    addToSlot,
  }
}
