import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { openCoinShortfall } from "../lib/coin-shortfall"
import { useXPGateStore } from "../store/xpGateStore"
import { useXPStore } from "../store/xpStore"

// openCoinShortfall is a browser-only door; give it a window.
;(globalThis as { window?: unknown }).window = globalThis

const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), "utf8")

test("a shortfall opens the dialog with the server's cost and balance", () => {
  useXPGateStore.setState({ open: false, cost: 0, balance: null, action: "" })
  const opened = openCoinShortfall({ code: "insufficient_xp", message: "Out", cost: 100, balance: 40 }, "/cv/rewrite")
  assert.equal(opened, true)
  const gate = useXPGateStore.getState()
  assert.deepEqual([gate.open, gate.cost, gate.balance, gate.action], [true, 100, 40, "/cv/rewrite"])
  assert.equal(useXPStore.getState().balance, 40, "the pill agrees with the dialog")
})

test("any other failure leaves the dialog shut", () => {
  useXPGateStore.setState({ open: false, cost: 0, balance: null, action: "" })
  assert.equal(openCoinShortfall({ code: "rate_limited", message: "Slow down" }, "/x"), false)
  assert.equal(openCoinShortfall("Out of Myro Coins", "/x"), false)
  assert.equal(openCoinShortfall(null, "/x"), false)
  assert.equal(useXPGateStore.getState().open, false)
})

test("both ways a paid action answers reach the one door", () => {
  assert.match(read("lib/api.ts"), /openCoinShortfall\(\(body as Record<string, unknown>\)\.detail, path\)/)
  const stream = read("lib/hooks/use-streaming-text.ts")
  assert.match(stream, /openCoinShortfall\(refused\?\.detail, path\)/, "refused before the stream")
  assert.match(stream, /openCoinShortfall\(ev, path\)/, "ran out at settle")
  assert.match(read("components/providers.tsx"), /<XPGateModal \/>/, "mounted outside AppShell too")
})
