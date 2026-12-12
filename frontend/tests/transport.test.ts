/**
 * Behavioural tests at the Frontend HTTP Transport interface (ADR-0028).
 * Replaces source-text greps in api-session-contract and paid-llm-timeout.
 */
import assert from "node:assert/strict"
import test from "node:test"

import { ApiError } from "../lib/api-error"
import {
  LLM_REQUEST_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  createHttpTransport,
  isSessionUnauthorized,
  resolveTimeoutMs,
  type TransportSessionAdapter,
} from "../lib/transport"

function makeSession(overrides: Partial<TransportSessionAdapter> = {}) {
  const events: string[] = []
  let tokens: { accessToken: string; refreshToken?: string | null } | null = null
  const shortfalls: Array<{ detail: unknown; path: string }> = []
  let locked = false

  const adapter: TransportSessionAdapter = {
    isBrowser: () => true,
    getRefreshToken: () => "rt_initial",
    setSessionTokens: (next) => {
      tokens = next
      events.push(`setTokens:${next.accessToken}`)
    },
    clearSessionTokens: () => {
      tokens = null
      events.push("clearTokens")
    },
    acquireRefreshLock: () => {
      if (locked) return false
      locked = true
      return true
    },
    releaseRefreshLock: () => {
      locked = false
    },
    waitForAccessTokenChange: async () => tokens?.accessToken ?? null,
    onRefreshed: () => events.push("refreshed"),
    onForceLogout: () => events.push("forceLogout"),
    onCoinShortfall: (detail, path) => shortfalls.push({ detail, path }),
    ...overrides,
  }

  return { adapter, events, shortfalls, getTokens: () => tokens }
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  })
}

test("resolveTimeoutMs picks read default, llm ceiling, or explicit override", () => {
  assert.equal(resolveTimeoutMs(undefined), REQUEST_TIMEOUT_MS)
  assert.equal(resolveTimeoutMs({ callClass: "read" }), REQUEST_TIMEOUT_MS)
  assert.equal(resolveTimeoutMs({ callClass: "llm" }), LLM_REQUEST_TIMEOUT_MS)
  assert.equal(resolveTimeoutMs({ callClass: "llm", timeoutMs: 45_000 }), 45_000)
})

test("concurrent 401s coalesce into one refresh call and retry with the new token", async () => {
  const { adapter, events } = makeSession()
  let refreshCalls = 0
  const authHeadersSeen: string[] = []

  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.endsWith("/auth/refresh")) {
      refreshCalls += 1
      await new Promise((r) => setTimeout(r, 15))
      return jsonResponse({ access_token: "fresh_jwt", refresh_token: "rt_next" })
    }
    const auth = (init?.headers as Record<string, string>)?.Authorization ?? ""
    authHeadersSeen.push(auth)
    if (auth === "Bearer stale_jwt") {
      return jsonResponse({ detail: "Invalid or expired token" }, 401)
    }
    return jsonResponse({ ok: true })
  }

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })
  const [a, b] = await Promise.all([
    transport.request<{ ok: boolean }>("/jobs/feed", { headers: { Authorization: "Bearer stale_jwt" } }),
    transport.request<{ ok: boolean }>("/users/me", { headers: { Authorization: "Bearer stale_jwt" } }),
  ])

  assert.deepEqual([a.ok, b.ok], [true, true])
  assert.equal(refreshCalls, 1, "parallel 401s must share one refresh rotation")
  assert.equal(authHeadersSeen.filter((h) => h === "Bearer fresh_jwt").length, 2)
  assert.ok(events.includes("setTokens:fresh_jwt"))
  assert.ok(events.includes("refreshed"))
  assert.ok(!events.includes("forceLogout"))
})

test("401 refresh retry preserves LLM timeoutMs instead of falling back to the 15s default", async () => {
  const { adapter } = makeSession()
  let attempt = 0

  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input)
    if (url.endsWith("/auth/refresh")) {
      return jsonResponse({ access_token: "fresh_jwt", refresh_token: "rt_2" })
    }
    attempt += 1
    if (attempt === 1) {
      return jsonResponse({ detail: "Invalid or expired token" }, 401)
    }
    // Wait longer than defaultTimeoutMs (25ms) but shorter than llmTimeoutMs (200ms).
    // Before the fix, retry dropped timeoutMs and aborted at defaultTimeoutMs.
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, 60)
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(t)
        reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError"))
      })
    })
    return jsonResponse({ generated: true })
  }

  const transport = createHttpTransport({
    baseUrl: "https://api.test",
    fetchFn,
    session: adapter,
    defaultTimeoutMs: 25,
    llmTimeoutMs: 250,
  })

  const out = await transport.request<{ generated: boolean }>("/jobs/j1/reach/pack", {
    method: "POST",
    headers: { Authorization: "Bearer stale_jwt" },
    callClass: "llm",
  })
  assert.equal(out.generated, true)
  assert.equal(attempt, 2)
})

test("non-session 401 (e.g. Razorpay error) throws ApiError without logging the user out", async () => {
  const { adapter, events } = makeSession({ getRefreshToken: () => null })
  const fetchFn: typeof fetch = async () =>
    jsonResponse({ detail: "Razorpay authentication failed" }, 401, { "X-Request-Id": "tr_123" })

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })

  assert.equal(isSessionUnauthorized({ detail: "Razorpay authentication failed" }), false)
  assert.equal(isSessionUnauthorized({ detail: "Invalid or expired token" }), true)

  await assert.rejects(
    () => transport.request("/payments/order", { method: "POST" }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 401 &&
      err.traceId === "tr_123" &&
      err.message === "Razorpay authentication failed",
  )
  assert.ok(!events.includes("forceLogout"))
  assert.ok(!events.includes("clearTokens"))
})

test("session-unauthorized 401 after refresh failure clears tokens and forces logout", async () => {
  const { adapter, events } = makeSession({ getRefreshToken: () => null })
  const fetchFn: typeof fetch = async () => jsonResponse({ detail: "Session expired" }, 401)

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })

  await assert.rejects(() => transport.request("/users/me"), /Session expired/)
  assert.deepEqual(events, ["clearTokens", "forceLogout"])
})

test("coin shortfall notifies shortfall handler and still surfaces ApiError", async () => {
  const { adapter, shortfalls } = makeSession()
  const fetchFn: typeof fetch = async () =>
    jsonResponse({ detail: { code: "insufficient_coins", message: "Not enough coins" } }, 402)

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })

  await assert.rejects(
    () => transport.request("/cv/weave", { method: "POST" }),
    (err: unknown) => err instanceof ApiError && err.status === 402 && err.code === "insufficient_coins",
  )
  assert.equal(shortfalls.length, 1)
  assert.equal(shortfalls[0]?.path, "/cv/weave")
})

test("requestConditional forwards If-None-Match and distinguishes 304 from 200", async () => {
  const { adapter } = makeSession()
  let sentIfNoneMatch: string | null = null

  const fetchFn: typeof fetch = async (_input, init) => {
    sentIfNoneMatch = (init?.headers as Record<string, string>)["If-None-Match"] ?? null
    return new Response(null, { status: 304, headers: { ETag: '"v2"' } })
  }

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })
  const res = await transport.requestConditional("/jobs/feed/state", "tok", '"v1"')

  assert.equal(sentIfNoneMatch, '"v1"')
  assert.deepEqual(res, { status: 304, etag: '"v2"', json: null })
})

test("requestConditional preserves backend error codes on non-2xx responses", async () => {
  const { adapter } = makeSession()
  const fetchFn: typeof fetch = async () =>
    jsonResponse({ detail: { code: "feed_stale", message: "Retry feed" } }, 503)

  const transport = createHttpTransport({ baseUrl: "https://api.test", fetchFn, session: adapter })

  await assert.rejects(
    () => transport.requestConditional("/jobs/feed/state", "tok", null),
    (err: unknown) => err instanceof ApiError && err.status === 503 && err.code === "feed_stale",
  )
})
