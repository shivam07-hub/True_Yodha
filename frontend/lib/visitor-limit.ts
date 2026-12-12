import { trackEvent } from "@/lib/analytics"
import { useSignupGateStore } from "@/store/signupGateStore"

/** First-party cookie + header carrying the visitor's free-try id (#68 P5). */
export const VISITOR_COOKIE = "myro_vid"
export const VISITOR_HEADER = "X-Myro-Visitor-Id"
export const VISITOR_LIMIT = "visitor_limit"

const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60
const VALID_ID = /^[A-Za-z0-9_-]{12,64}$/

let memoryVisitorId: string | null = null

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null
  const prefix = `${name}=`
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim()
      if (VALID_ID.test(value)) return value
    }
  }
  return null
}

function generateVisitorId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "")
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`
}

/**
 * Return a stable first-party visitor id stored in `myro_vid` (30 days, Lax).
 * Falls back to an in-memory id if cookies are disabled. Returns "" during SSR.
 */
export function getVisitorId(): string {
  if (typeof window === "undefined") return ""
  const fromCookie = readCookie(VISITOR_COOKIE)
  if (fromCookie) {
    memoryVisitorId = fromCookie
    return fromCookie
  }
  const id = memoryVisitorId ?? generateVisitorId()
  memoryVisitorId = id
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : ""
    document.cookie = `${VISITOR_COOKIE}=${id}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`
  } catch {
    // Cookies blocked — the backend falls back to client IP when no id arrives.
  }
  return id
}

export function visitorHeaders(): Record<string, string> {
  const id = getVisitorId()
  return id ? { [VISITOR_HEADER]: id } : {}
}

/**
 * Open the canonical sign-up door when a public AI endpoint returns
 * `code: "visitor_limit"` on a visitor's second try. The first result already
 * on screen stays untouched.
 */
export function openVisitorLimit(detail: unknown): boolean {
  if (typeof window === "undefined" || !detail || typeof detail !== "object") return false
  const fields = detail as Record<string, unknown>
  if (fields.code !== VISITOR_LIMIT) return false
  const door = typeof fields.door === "string" && fields.door ? fields.door : VISITOR_LIMIT
  useSignupGateStore.getState().openGate({
    surface: "visitor_limit",
    mode: "signup",
    source: door,
  })
  const hasRef = /\bmyro_ref=/.test(document.cookie)
  trackEvent("signup_modal_shown", {
    surface: "visitor_limit",
    has_ref: hasRef ? "1" : "0",
    source: door,
  })
  return true
}

export function resetVisitorIdForTests(): void {
  memoryVisitorId = null
}
