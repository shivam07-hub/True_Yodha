"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { users } from "@/lib/api"
import { forgetDeviceAuth } from "@/lib/auth/last-auth"
import { clearSessionTokens } from "@/lib/session"

export function AccountDeletionPanel({
  token,
  align = "end",
}: {
  token: string | null
  align?: "start" | "end"
}) {
  const [confirming, setConfirming] = useState(false)
  const [confirmation, setConfirmation] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function erase() {
    if (!token || confirmation !== "DELETE") return
    setBusy(true)
    setError(null)
    try {
      await users.deleteAccount(token)
      clearSessionTokens()
      forgetDeviceAuth()
      try {
        window.sessionStorage.clear()
      } catch {
        // The account is already erased server-side.
      }
      window.location.replace("/")
    } catch {
      setBusy(false)
      setError("Deletion could not be completed. Retry, or contact hello@himyro.com.")
    }
  }

  if (!confirming) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: align === "start" ? "flex-start" : "flex-end",
          paddingTop: 12,
        }}
      >
        <Button type="button" variant="danger" size="sm" onClick={() => setConfirming(true)}>
          Delete account
        </Button>
      </div>
    )
  }

  return (
    <div
      style={{
        marginTop: 12,
        border: "1px solid var(--tm-danger)",
        borderRadius: "var(--tm-radius-sm)",
        padding: 14,
      }}
    >
      <label htmlFor="delete-account-confirm" style={{ color: "var(--tm-text)", fontSize: "var(--tm-fs-caption)" }}>
        Type DELETE to permanently erase your account, CVs, activity, and profile.
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input
          id="delete-account-confirm"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          autoComplete="off"
          style={{
            flex: "1 1 150px",
            border: "1px solid var(--tm-border)",
            borderRadius: "var(--tm-radius-sm)",
            background: "var(--tm-surface)",
            color: "var(--tm-text)",
            font: "inherit",
            padding: "6px 10px",
            height: 32,
          }}
        />
        <Button
          type="button"
          variant="danger"
          size="sm"
          loading={busy}
          disabled={confirmation !== "DELETE"}
          onClick={() => void erase()}
        >
          {busy ? "Deleting…" : "Erase permanently"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            setConfirming(false)
            setConfirmation("")
            setError(null)
          }}
        >
          Cancel
        </Button>
      </div>
      {error && (
        <div role="alert" style={{ color: "var(--tm-danger)", fontSize: "var(--tm-fs-caption)", marginTop: 10 }}>
          {error}
        </div>
      )}
    </div>
  )
}
