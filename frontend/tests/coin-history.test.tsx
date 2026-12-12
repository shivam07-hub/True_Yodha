import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { CoinHistoryList, formatCoinDelta } from "../components/xp/coin-history-list"
import type { CoinHistoryItem } from "../lib/api"

test("formatCoinDelta formats credits and debits with sign and grouping", () => {
  assert.equal(formatCoinDelta(1500), "+1,500")
  assert.equal(formatCoinDelta(-100), "−100")
  assert.equal(formatCoinDelta(-34), "−34")
  assert.equal(formatCoinDelta(0), "0")
})

test("CoinHistoryList renders plain-words rows for passes, judged jobs, and credits", () => {
  const items: CoinHistoryItem[] = [
    {
      id: 3,
      delta: -34,
      balance_after: 866,
      action: "judged_jobs",
      label: "Judged 34 jobs",
      created_at: "2026-12-12T08:00:00Z",
      job_id: null,
    },
    {
      id: 2,
      delta: -100,
      balance_after: 900,
      action: "job_pass",
      label: "Opened a pass on Zinnov · Account Manager",
      created_at: "2026-12-11T10:00:00Z",
      job_id: "job-1",
    },
    {
      id: 1,
      delta: 1000,
      balance_after: 1000,
      action: "welcome",
      label: "Welcome gift",
      created_at: "2026-12-10T09:00:00Z",
      job_id: null,
    },
  ]

  const html = renderToStaticMarkup(<CoinHistoryList items={items} />)
  assert.match(html, /Judged 34 jobs/)
  assert.match(html, /Opened a pass on Zinnov · Account Manager/)
  assert.match(html, /Welcome gift/)
  assert.match(html, /data-sign="credit"[^>]*>\+1,000/)
  assert.match(html, /data-sign="debit"[^>]*>−100/)
  assert.match(html, /866 left/)
})

test("CoinHistoryList renders empty state with a single next action", () => {
  const html = renderToStaticMarkup(<CoinHistoryList items={[]} />)
  assert.match(html, /No coin activity yet/)
  assert.match(html, /href="\/market"/)
})
