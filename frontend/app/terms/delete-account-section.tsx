"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { AccountDeletionPanel } from "@/components/settings/account-deletion-panel"
import { Button } from "@/components/ui/button"
import {
  clearAccountDeletionReturn,
  stashAccountDeletionReturn,
} from "@/lib/account-deletion-return"
import { loginRedirectTarget, useSession } from "@/lib/hooks/use-auth"
import { Li, P, Sub, Ul } from "../privacy/privacy-components"

export function TermsDeleteAccountContent({
  token,
  ready,
  onSignIn,
}: {
  token: string | null
  ready: boolean
  onSignIn: () => void
}) {
  return (
    <div
      id="delete-account"
      style={{
        marginTop: 16,
        paddingTop: 16,
        borderTop: "1px solid var(--tm-border-soft)",
        scrollMarginTop: "calc(var(--tm-desktop-nav-h) + 16px)",
      }}
    >
      <h3
        style={{
          margin: "0 0 8px",
          fontSize: "var(--tm-fs-body)",
          fontWeight: 600,
          color: "var(--tm-text)",
        }}
      >
        Delete your account
      </h3>

      <Sub title="What is deleted" />
      <Ul>
        <Li>Your sign-in</Li>
        <Li>Your CVs and the files uploaded with them</Li>
        <Li>Your profile, and the activity stored on the account</Li>
      </Ul>
      <div style={{ marginTop: 8 }}>
        <P>A job or other shared record you added stays up. Your name is taken off it.</P>
      </div>

      <Sub title="How" />
      <P>
        Sign in, type <strong>DELETE</strong>, and press <strong>Erase permanently</strong>. Deletion finishes immediately and cannot be undone. If it does not finish, write to{" "}
        <a href="mailto:hello@himyro.com" style={{ color: "var(--tm-interactive)" }}>
          hello@himyro.com
        </a>
        .
      </P>

      {token ? (
        <AccountDeletionPanel token={token} align="start" />
      ) : ready ? (
        <div style={{ paddingTop: 8 }}>
          <Button type="button" variant="outline" size="sm" onClick={onSignIn}>
            Sign in to delete account
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function TermsDeleteAccountSection() {
  const router = useRouter()
  const { token, ready } = useSession()

  useEffect(() => {
    if (ready && token) {
      clearAccountDeletionReturn()
    }
  }, [ready, token])

  function handleSignIn() {
    stashAccountDeletionReturn()
    router.push(loginRedirectTarget())
  }

  return <TermsDeleteAccountContent token={token} ready={ready} onSignIn={handleSignIn} />
}
