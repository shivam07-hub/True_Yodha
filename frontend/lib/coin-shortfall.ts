import { useXPGateStore } from "@/store/xpGateStore"
import { useXPStore } from "@/store/xpStore"

/** The backend code on every coin shortfall (`xp_service.InsufficientXPError`). */
export const COIN_SHORTFALL = "insufficient_xp"

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

/**
 * Open the coin-shortfall dialog when `shortfall` is one: an HTTP error's
 * `detail`, or a stream `error` event. Both carry `code`, `cost`, `balance`.
 * Returns whether it opened, so a caller can tell a shortfall from any other
 * failure without reading the message.
 */
export function openCoinShortfall(shortfall: unknown, action: string): boolean {
  if (typeof window === "undefined" || !shortfall || typeof shortfall !== "object") return false
  const fields = shortfall as Record<string, unknown>
  if (fields.code !== COIN_SHORTFALL) return false
  const balance = count(fields.balance)
  // The server's answer is the true balance; the pill should agree with the dialog.
  if (balance !== null) useXPStore.getState().setBalance(balance)
  useXPGateStore.getState().openGate({ cost: count(fields.cost) ?? 0, balance, action })
  return true
}
