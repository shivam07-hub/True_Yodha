/**
 * Deep Pre-flight Order client controller (ADR-0028).
 *
 * Concentrates all client-side Pre-flight Order invariants behind one
 * framework-free interface so rapid tapping, turn fencing, topic proposals,
 * second-search routing, and free-narrowing invalidation are verified directly
 * through the interface rather than by grepping React hooks.
 */

import { applyErrorMessage } from "./apply-error"
import type { LineKind, Order, OrderEffect, OrderProposal, OrderState } from "./types"

export type ProposalVerdict = "kept" | "dropped" | null

export interface LineSequencer {
  issue: () => number
  /** True only when no newer click has been issued since this request left. */
  shouldLand: (seq: number) => boolean
  currentIssued: () => number
}

/**
 * Rapid-tap fencing for serialised line mutations.
 *
 * When a user taps Yes on three guesses in a row (seq 1, 2, 3), reply 1 carries
 * the server's pre-tap-2/3 view of the `lines` array. Merging reply 1 while
 * seq 2 and 3 are still in flight visually un-clicks guesses 2 and 3. Only the
 * latest issued tap may overwrite the optimistic cache.
 */
export function createLineSequencer(): LineSequencer {
  let issued = 0
  return {
    issue: () => {
      issued += 1
      return issued
    },
    shouldLand: (seq: number) => seq === issued,
    currentIssued: () => issued,
  }
}

export function mergeOrderState(prev: Order | undefined, next: OrderState): Order | undefined {
  return prev ? { ...prev, ...next } : undefined
}

export function patchOrderLine(
  order: Order | undefined,
  lineId: string,
  patch: Partial<Order["lines"][number]>,
): Order | undefined {
  if (!order) return undefined
  return {
    ...order,
    lines: order.lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line)),
  }
}

export function optimisticRewordPatch(text: string): Partial<Order["lines"][number]> {
  return {
    text,
    status: "kept",
    source: "user_reworded",
    source_note: "reworded by you — this is what Myro runs",
    unusable: false,
  }
}

export interface TurnTransport {
  setSaid: (text: string) => Promise<OrderState>
  proposals: (input: { utterance?: string; topic?: string }) => Promise<{ proposals: OrderProposal[] }>
  applyEffects: (effects: OrderEffect[], origin: "preflight") => Promise<OrderState>
  openTrack: (input: { label: string; role_titles: string[] }) => Promise<unknown>
  addLine: (input: {
    kind: LineKind
    text: string
    origin: "preflight"
    role_family?: string
  }) => Promise<OrderState>
  undoEntry: (entryId: string) => Promise<OrderState>
  invalidateOrder: () => Promise<unknown>
  invalidateFeed: () => void
}

export interface TurnSnapshot {
  proposals: OrderProposal[]
  proposalAnswers: Record<string, ProposalVerdict>
  pending: boolean
  error: string | null
}

export function createTurnController(
  transport: TurnTransport,
  onChange?: (snapshot: TurnSnapshot) => void,
) {
  let state: TurnSnapshot = {
    proposals: [],
    proposalAnswers: {},
    pending: false,
    error: null,
  }
  let turnSeq = 0

  const emit = (patch: Partial<TurnSnapshot>) => {
    state = { ...state, ...patch }
    onChange?.(state)
  }

  const getState = (): TurnSnapshot => state

  const setError = (error: string | null) => emit({ error })

  const reset = () => {
    turnSeq += 1
    emit({ proposals: [], proposalAnswers: {}, pending: false, error: null })
  }

  const saySomething = async (text: string): Promise<void> => {
    const turn = ++turnSeq
    emit({ pending: true, error: null })
    try {
      await transport.setSaid(text)
      if (turn !== turnSeq) return
      const res = await transport.proposals({ utterance: text })
      if (turn !== turnSeq) return
      emit({ proposals: res.proposals, proposalAnswers: {} })
      await transport.invalidateOrder()
    } catch {
      if (turn !== turnSeq) return
      emit({ error: "Myro couldn't read that just then. Your words are saved — try again." })
    } finally {
      if (turn === turnSeq) emit({ pending: false })
    }
  }

  const proposeTopic = async (topic: string): Promise<void> => {
    const turn = ++turnSeq
    emit({ pending: true, error: null })
    try {
      // Named topic chips never overwrite `said` (sentence one of the brief).
      const res = await transport.proposals({ topic })
      if (turn !== turnSeq) return
      emit({ proposals: res.proposals, proposalAnswers: {} })
    } catch {
      if (turn !== turnSeq) return
      emit({ error: "Myro couldn't read that just then. Nothing changed — try again." })
    } finally {
      if (turn === turnSeq) emit({ pending: false })
    }
  }

  const answerProposal = async (id: string, verdict: ProposalVerdict): Promise<void> => {
    emit({ proposalAnswers: { ...state.proposalAnswers, [id]: verdict } })
    if (verdict !== "kept") return
    const proposal = state.proposals.find((p) => p.id === id)
    if (!proposal) return

    const track = proposal.effects.find((e) => e.op === "open_track")
    if (track) {
      try {
        await transport.openTrack({
          label: track.text,
          role_titles: track.role_titles ?? [],
        })
      } catch (err) {
        emit({
          error: (err as Error)?.message || "Couldn't open that search just now.",
          proposalAnswers: { ...state.proposalAnswers, [id]: null },
        })
      }
      return
    }

    try {
      await transport.applyEffects(proposal.effects, "preflight")
      // Narrowing is free: re-read the feed. Widening brings unrated roles into
      // scope, so refetching now only wastes a read to paint the same list.
      if (!proposal.costly) transport.invalidateFeed()
    } catch (err) {
      emit({
        error: applyErrorMessage(err),
        proposalAnswers: { ...state.proposalAnswers, [id]: null },
      })
      await transport.invalidateOrder()
    }
  }

  const addToSlot = async (kind: LineKind, text: string, roleFamily?: string): Promise<void> => {
    emit({ error: null })
    try {
      await transport.addLine({ kind, text, origin: "preflight", role_family: roleFamily })
    } catch (err) {
      emit({ error: applyErrorMessage(err) })
      await transport.invalidateOrder()
    }
  }

  const undoLast = async (entryId: string): Promise<void> => {
    emit({ error: null })
    try {
      await transport.undoEntry(entryId)
    } catch (err) {
      emit({ error: applyErrorMessage(err) })
      await transport.invalidateOrder()
    }
  }

  return {
    getState,
    setError,
    reset,
    saySomething,
    proposeTopic,
    answerProposal,
    addToSlot,
    undoLast,
  }
}
