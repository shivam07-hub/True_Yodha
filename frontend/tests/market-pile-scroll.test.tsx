/**
 * Cached Pile infinite scroll (#75 T4): replaces Read more with an
 * IntersectionObserver scroll foot, clean pause at 0 coins, and honest
 * end-of-pile marker.
 */
import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { PileScrollFoot } from "../components/market/pile-scroll-foot"
import type { MarketJudgment } from "../lib/api"

const base: MarketJudgment = {
  reading: false,
  read: 60,
  pending: 340,
  cleared: 15,
  notice: null,
  cause: null,
  skills: [],
}

const draw = (judgment: MarketJudgment | null) =>
  renderToStaticMarkup(<PileScrollFoot judgment={judgment} onLoadMore={async () => {}} />)

test("a full list with unread roles renders the infinite-scroll sentinel", () => {
  const html = draw({ ...base, can_read_more: true, out_of_coins: false, pile_exhausted: false })
  assert.match(html, /data-pile-scroll="more"/)
  assert.match(html, /340 more matching roles in your pile/)
})

test("zero Myro Coins pauses scroll cleanly instead of auto-loading", () => {
  const html = draw({ ...base, can_read_more: true, out_of_coins: true })
  assert.match(html, /data-pile-scroll="out-of-coins"/)
  assert.doesNotMatch(html, /data-pile-scroll="more"/)
})

test("an exhausted pile shows the honest end-of-pile count", () => {
  const html = draw({ ...base, pending: 0, can_read_more: false, pile_exhausted: true })
  assert.match(html, /data-pile-scroll="end"/)
  assert.match(html, /60 matching roles checked/)
})

test("a list still reading or with no judgment renders nothing", () => {
  assert.equal(draw({ ...base, reading: true, can_read_more: true }), "")
  assert.equal(draw({ ...base, can_read_more: false, pile_exhausted: false }), "")
  assert.equal(draw(null), "")
})
