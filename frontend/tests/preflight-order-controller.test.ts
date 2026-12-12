/**
 * Interface tests for the deep Pre-flight Order controller (ADR-0028).
 * Replaces source-text grepping in the retired preflight-surface-contract.test.ts.
 */
import assert from "node:assert/strict"
import test from "node:test"

import {
  createLineSequencer,
  createTurnController,
  optimisticRewordPatch,
  patchOrderLine,
  type TurnTransport,
} from "../lib/preflight/order-controller"
import type { Order, OrderProposal, OrderState } from "../lib/preflight/types"

const EMPTY_ORDER_STATE: OrderState = {
  said: "",
  lines: [],
  log: [],
  last_run_at: null,
}

function makeTransport(overrides: Partial<TurnTransport> = {}) {
  const calls: string[] = []
  const transport: TurnTransport = {
    setSaid: async (text) => {
      calls.push(`setSaid:${text}`)
      return EMPTY_ORDER_STATE
    },
    proposals: async (input) => {
      calls.push(input.topic ? `proposals:topic:${input.topic}` : `proposals:utterance:${input.utterance}`)
      return { proposals: [] }
    },
    applyEffects: async (effects, origin) => {
      calls.push(`apply:${origin}:${effects.map((e) => e.op).join(",")}`)
      return EMPTY_ORDER_STATE
    },
    openTrack: async (input) => {
      calls.push(`openTrack:${input.label}`)
      return { ok: true }
    },
    addLine: async (input) => {
      calls.push(`addLine:${input.kind}:${input.text}`)
      return EMPTY_ORDER_STATE
    },
    undoEntry: async (entryId) => {
      calls.push(`undo:${entryId}`)
      return EMPTY_ORDER_STATE
    },
    invalidateOrder: async () => {
      calls.push("invalidateOrder")
    },
    invalidateFeed: () => {
      calls.push("invalidateFeed")
    },
    ...overrides,
  }
  return { transport, calls }
}

test("rapid-tap line sequencer ignores intermediate replies while newer clicks are in flight", () => {
  const seq = createLineSequencer()
  const click1 = seq.issue()
  const click2 = seq.issue()
  const click3 = seq.issue()

  assert.equal(seq.shouldLand(click1), false, "reply 1 must not roll back clicks 2 & 3")
  assert.equal(seq.shouldLand(click2), false, "reply 2 must not roll back click 3")
  assert.equal(seq.shouldLand(click3), true, "only the latest issued click lands")
})

test("optimisticRewordPatch marks the line kept, user_reworded, and clears unusable", () => {
  const order = {
    ...EMPTY_ORDER_STATE,
    lines: [
      {
        id: "l1",
        kind: "lean",
        text: "No",
        status: "unanswered",
        source: "inferred",
        source_note: "inferred",
        unusable: true,
      },
    ],
  } as unknown as Order

  const patched = patchOrderLine(order, "l1", optimisticRewordPatch("Product Management"))
  assert.equal(patched?.lines[0]?.text, "Product Management")
  assert.equal(patched?.lines[0]?.status, "kept")
  assert.equal(patched?.lines[0]?.source, "user_reworded")
  assert.equal(patched?.lines[0]?.unusable, false)
})

test("proposeTopic queries proposals by topic without overwriting said", async () => {
  const topicProposal: OrderProposal = {
    id: "p_pay",
    eyebrow: "WON'T TAKE",
    value: "Under 25 LPA",
    why: "topic",
    costly: false,
    effects: [{ op: "add", kind: "wont_take", text: "Under 25 LPA", label: "new line · won't take" }],
  }
  const { transport, calls } = makeTransport({
    proposals: async (input) => {
      calls.push(`proposals:${input.topic}`)
      return { proposals: [topicProposal] }
    },
  })

  const ctrl = createTurnController(transport)
  await ctrl.proposeTopic("the pay")

  assert.deepEqual(calls, ["proposals:the pay"])
  assert.equal(ctrl.getState().proposals.length, 1)
  assert.equal(ctrl.getState().pending, false)
})

test("overlapping saySomething turns discard stale proposals from the older turn", async () => {
  let resolveFirst!: (val: { proposals: OrderProposal[] }) => void
  const firstPending = new Promise<{ proposals: OrderProposal[] }>((r) => {
    resolveFirst = r
  })
  let firstEnteredProposals!: () => void
  const firstReachedProposals = new Promise<void>((r) => {
    firstEnteredProposals = r
  })
  const newerProposal: OrderProposal = {
    id: "p_new",
    eyebrow: "ROLE",
    value: "Newer role",
    why: "newer",
    costly: false,
    effects: [],
  }
  const staleProposal: OrderProposal = {
    id: "p_old",
    eyebrow: "ROLE",
    value: "Stale role",
    why: "old",
    costly: false,
    effects: [],
  }

  const { transport } = makeTransport({
    proposals: async (input) => {
      if (input.utterance === "first") {
        firstEnteredProposals()
        return firstPending
      }
      return { proposals: [newerProposal] }
    },
  })

  const ctrl = createTurnController(transport)
  const p1 = ctrl.saySomething("first")
  await firstReachedProposals
  const p2 = ctrl.saySomething("second")
  await p2
  resolveFirst({ proposals: [staleProposal] })
  await p1

  assert.deepEqual(
    ctrl.getState().proposals.map((p) => p.id),
    ["p_new"],
    "stale first-turn proposals must not overwrite newer turn",
  )
  assert.equal(ctrl.getState().pending, false)
})

test("answerProposal routes open_track to openTrack (never apply), invalidates feed only on free narrowing, and rolls back on error", async () => {
  const proposals: OrderProposal[] = [
    {
      id: "p_track",
      eyebrow: "SEARCH",
      value: "PM in Mumbai",
      why: "track",
      costly: true,
      effects: [
        {
          op: "open_track",
          text: "PM in Mumbai",
          label: "second search",
          role_titles: ["Product Manager"],
        },
      ],
    },
    {
      id: "p_narrow",
      eyebrow: "WON'T TAKE",
      value: "Contract roles",
      why: "narrow",
      costly: false,
      effects: [{ op: "add", kind: "wont_take", text: "Contract roles", label: "new line · won't take" }],
    },
    {
      id: "p_widen",
      eyebrow: "ROLE",
      value: "Strategy",
      why: "widen",
      costly: true,
      effects: [{ op: "add", kind: "role", text: "Strategy", label: "new line · role" }],
    },
  ]

  const { transport, calls } = makeTransport({
    proposals: async () => ({ proposals }),
  })
  const ctrl = createTurnController(transport)
  await ctrl.proposeTopic("the work")

  await ctrl.answerProposal("p_track", "kept")
  assert.ok(calls.includes("openTrack:PM in Mumbai"))
  assert.ok(!calls.some((c) => c.startsWith("apply:")))

  await ctrl.answerProposal("p_narrow", "kept")
  assert.equal(calls.filter((c) => c === "invalidateFeed").length, 1, "free narrowing refreshes the feed")

  await ctrl.answerProposal("p_widen", "kept")
  assert.equal(calls.filter((c) => c === "invalidateFeed").length, 1, "widening must not waste a feed read")

  // Failure path: resets verdict, surfaces error, rereads truth
  const failing = makeTransport({
    proposals: async () => ({ proposals: [proposals[1]] }),
    applyEffects: async () => {
      throw new Error("Order changed elsewhere")
    },
  })
  const failCtrl = createTurnController(failing.transport)
  await failCtrl.proposeTopic("the work")
  await failCtrl.answerProposal("p_narrow", "kept")

  assert.equal(failCtrl.getState().proposalAnswers.p_narrow, null)
  assert.match(failCtrl.getState().error ?? "", /Order changed elsewhere/)
  assert.ok(failing.calls.includes("invalidateOrder"))
})
