/**
 * Deep HTTP Transport module for the Mirror FastAPI backend (ADR-0028).
 *
 * Owns request timeout policy (read vs LLM call classes), single-flight 401
 * token refresh across tabs, session-only logout, Coin shortfall dispatch,
 * and structured error classification behind one injectable seam so callers
 * and tests cross the same interface.
 */

import {
  acquireRefreshLock,
  clearSessionTokens,
  getRefreshToken,
  releaseRefreshLock,
  setSessionTokens,
  waitForAccessTokenChange,
} from "./session"
import { queryClient } from "./query-client"
import { ApiError, classifyError, readErrorCode, readTraceId } from "./api-error"
import { openCoinShortfall } from "./coin-shortfall"

/**
 * Hard ceiling on a single read/standard request. Without this a server that
 * accepts the connection but never responds wedges the surface on its skeleton.
 */
export const REQUEST_TIMEOUT_MS = 15_000

/**
 * LLM-backed endpoints (tailor, rewrite, polish, outreach pack, prep brief)
 * run a provider chain with fallbacks and routinely take 20–30s. The 15s
 * default aborts them mid-flight while the server still charges and caches.
 */
export const LLM_REQUEST_TIMEOUT_MS = 60_000

export type CallClass = "read" | "llm"

/** request() init plus call-class or explicit timeout override. */
export type ApiRequestInit = RequestInit & {
  callClass?: CallClass
  timeoutMs?: number
}

export interface TransportSessionAdapter {
  isBrowser: () => boolean
  getRefreshToken: () => string | null
  setSessionTokens: (tokens: { accessToken: string; refreshToken?: string | null }) => void
  clearSessionTokens: () => void
  acquireRefreshLock: (ttlMs: number) => boolean
  releaseRefreshLock: () => void
  waitForAccessTokenChange: (timeoutMs: number) => Promise<string | null>
  onRefreshed: () => void
  onForceLogout: () => void
  onCoinShortfall: (detail: unknown, path: string) => void
}

export interface HttpTransportDeps {
  baseUrl: string
  fetchFn: typeof fetch
  session: TransportSessionAdapter
  defaultTimeoutMs?: number
  llmTimeoutMs?: number
  refreshLockTtlMs?: number
}

export function extractError(body: unknown, status: number): string {
  if (typeof body !== "object" || body === null) return `HTTP ${status}`
  const detail = (body as Record<string, unknown>).detail
  if (typeof detail === "string") return detail
  if (typeof detail === "object" && detail !== null) {
    const maybeMessage = (detail as Record<string, unknown>).message
    if (typeof maybeMessage === "string") return maybeMessage
    return `HTTP ${status}`
  }
  if (Array.isArray(detail)) {
    return detail.map((e: { msg?: string }) => e.msg ?? JSON.stringify(e)).join("; ")
  }
  return `HTTP ${status}`
}

export function isSessionUnauthorized(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return true
  const detail = (body as Record<string, unknown>).detail
  if (typeof detail !== "string") return false
  return [
    "Authentication required",
    "Invalid token",
    "Invalid or expired token",
    "Not authenticated",
    "Session expired",
  ].includes(detail)
}

export function resolveTimeoutMs(
  init: Pick<ApiRequestInit, "callClass" | "timeoutMs"> | undefined,
  defaultMs = REQUEST_TIMEOUT_MS,
  llmMs = LLM_REQUEST_TIMEOUT_MS,
): number {
  if (typeof init?.timeoutMs === "number") return init.timeoutMs
  if (init?.callClass === "llm") return llmMs
  return defaultMs
}

/** Combine the caller's AbortSignal (if any) with a timeout into one signal. */
export function withTimeout(
  signal: AbortSignal | null | undefined,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): {
  signal: AbortSignal
  done: () => void
} {
  const controller = new AbortController()
  const timer = setTimeout(
    () => controller.abort(new DOMException("Timeout", "AbortError")),
    timeoutMs,
  )
  const onCallerAbort = () => controller.abort(signal?.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener("abort", onCallerAbort, { once: true })
  }
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer)
      if (signal) signal.removeEventListener("abort", onCallerAbort)
    },
  }
}

export function createHttpTransport(deps: HttpTransportDeps) {
  const defaultMs = deps.defaultTimeoutMs ?? REQUEST_TIMEOUT_MS
  const llmMs = deps.llmTimeoutMs ?? LLM_REQUEST_TIMEOUT_MS
  const lockTtlMs = deps.refreshLockTtlMs ?? 6_000

  // Deduplicates concurrent refresh calls within a tab — Supabase rotates
  // refresh tokens on each use, so parallel 401s must share one refresh.
  let refreshInFlight: Promise<string | null> | null = null

  async function tryRefreshToken(): Promise<string | null> {
    if (!deps.session.isBrowser()) return null
    if (refreshInFlight) return refreshInFlight
    const refreshToken = deps.session.getRefreshToken()
    if (!refreshToken) return null

    if (!deps.session.acquireRefreshLock(lockTtlMs)) {
      return deps.session.waitForAccessTokenChange(lockTtlMs)
    }

    refreshInFlight = (async () => {
      try {
        const res = await deps.fetchFn(`${deps.baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
        })
        if (!res.ok) return null
        const data = (await res.json()) as {
          access_token: string
          refresh_token: string | null
        }
        deps.session.setSessionTokens({
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
        })
        deps.session.onRefreshed()
        return data.access_token
      } catch {
        return null
      } finally {
        deps.session.releaseRefreshLock()
        refreshInFlight = null
      }
    })()
    return refreshInFlight
  }

  function forceLogout(): never {
    deps.session.clearSessionTokens()
    deps.session.onForceLogout()
    throw new Error("Session expired. Please sign in again.")
  }

  async function request<T>(
    path: string,
    init?: ApiRequestInit,
    _isRetry = false,
  ): Promise<T> {
    const {
      headers: extraHeaders,
      signal: callerSignal,
      timeoutMs,
      callClass,
      ...rest
    } = init ?? {}
    const effectiveTimeout = resolveTimeoutMs({ timeoutMs, callClass }, defaultMs, llmMs)
    const { signal, done } = withTimeout(callerSignal, effectiveTimeout)
    let res: Response
    try {
      res = await deps.fetchFn(`${deps.baseUrl}${path}`, {
        headers: { "Content-Type": "application/json", ...extraHeaders },
        signal,
        ...rest,
      })
    } catch (e) {
      throw classifyError(e)
    } finally {
      done()
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({ detail: res.statusText }))
      if (res.status === 401 && deps.session.isBrowser()) {
        if (!_isRetry) {
          const newToken = await tryRefreshToken()
          if (newToken) {
            const newHeaders = {
              ...((extraHeaders as Record<string, string>) ?? {}),
              Authorization: `Bearer ${newToken}`,
            }
            // Preserve callerSignal, callClass, and timeoutMs across retry so
            // an LLM tap whose token expired mid-session never drops back to 15s.
            return request<T>(
              path,
              {
                ...rest,
                headers: newHeaders,
                signal: callerSignal,
                timeoutMs,
                callClass,
              },
              true,
            )
          }
        }
        if (isSessionUnauthorized(body)) forceLogout()
      }
      deps.session.onCoinShortfall((body as Record<string, unknown>).detail, path)
      throw new ApiError(extractError(body, res.status), {
        status: res.status,
        kind: "http",
        traceId: readTraceId(res, body),
        code: readErrorCode(body),
      })
    }
    if (res.status === 204) return undefined as T
    return res.json() as Promise<T>
  }

  async function requestConditional(
    path: string,
    token: string,
    etag: string | null,
  ): Promise<{ status: number; etag: string | null; json: unknown }> {
    const { signal, done } = withTimeout(null, defaultMs)
    let res: Response
    try {
      res = await deps.fetchFn(`${deps.baseUrl}${path}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          ...(etag ? { "If-None-Match": etag } : {}),
        },
        signal,
      })
    } catch (e) {
      throw classifyError(e)
    } finally {
      done()
    }
    if (res.status === 304) {
      return { status: 304, etag: res.headers.get("ETag") ?? etag, json: null }
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({ detail: res.statusText }))
      throw new ApiError(extractError(body, res.status), {
        status: res.status,
        kind: "http",
        traceId: readTraceId(res, body),
        code: readErrorCode(body),
      })
    }
    return { status: res.status, etag: res.headers.get("ETag"), json: await res.json() }
  }

  return { request, requestConditional, tryRefreshToken, forceLogout }
}

const DEFAULT_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  ""

export const defaultTransport = createHttpTransport({
  baseUrl: DEFAULT_BASE,
  fetchFn: (...args) => fetch(...args),
  session: {
    isBrowser: () => typeof window !== "undefined",
    getRefreshToken,
    setSessionTokens,
    clearSessionTokens,
    acquireRefreshLock,
    releaseRefreshLock,
    waitForAccessTokenChange,
    onRefreshed: () => {
      void queryClient.invalidateQueries()
    },
    onForceLogout: () => {
      queryClient.clear()
      if (typeof window !== "undefined") window.location.href = "/login"
    },
    onCoinShortfall: openCoinShortfall,
  },
})
