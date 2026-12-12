import assert from "node:assert/strict"
import test from "node:test"

import {
  VISITOR_COOKIE,
  VISITOR_LIMIT,
  getVisitorId,
  openVisitorLimit,
  resetVisitorIdForTests,
} from "../lib/visitor-limit"
import { useSignupGateStore } from "../store/signupGateStore"

function withFakeBrowser(fn: () => void) {
  let cookieJar = ""
  const prevWindow = (globalThis as Record<string, unknown>).window
  const prevDocument = (globalThis as Record<string, unknown>).document
  ;(globalThis as Record<string, unknown>).window = { location: { protocol: "https:" } }
  ;(globalThis as Record<string, unknown>).document = {
    get cookie() {
      return cookieJar
    },
    set cookie(v: string) {
      const pair = v.split(";")[0]
      cookieJar = cookieJar ? `${cookieJar}; ${pair}` : pair
    },
  }
  useSignupGateStore.getState().closeGate()
  resetVisitorIdForTests()
  try {
    fn()
  } finally {
    ;(globalThis as Record<string, unknown>).window = prevWindow
    ;(globalThis as Record<string, unknown>).document = prevDocument
    useSignupGateStore.getState().closeGate()
    resetVisitorIdForTests()
  }
}

test("getVisitorId mints and reuses a first-party myro_vid cookie", () => {
  withFakeBrowser(() => {
    const first = getVisitorId()
    assert.ok(first.length >= 12)
    assert.match(document.cookie, new RegExp(`${VISITOR_COOKIE}=${first}`))
    assert.equal(getVisitorId(), first)
  })
})

test("openVisitorLimit opens the sign-up door on visitor_limit and ignores other errors", () => {
  withFakeBrowser(() => {
    assert.equal(openVisitorLimit({ code: "other" }), false)
    assert.equal(useSignupGateStore.getState().open, false)

    assert.equal(
      openVisitorLimit({ code: VISITOR_LIMIT, door: "rewrite", message: "Sign up" }),
      true,
    )
    const state = useSignupGateStore.getState()
    assert.equal(state.open, true)
    assert.equal(state.mode, "signup")
    assert.equal(state.surface, "visitor_limit")
    assert.equal(state.source, "rewrite")
  })
})
