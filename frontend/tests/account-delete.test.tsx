/**
 * #61 S8 — Account deletion lives inside Terms of Service (/terms#delete-account),
 * with /account/delete permanently redirecting there for Play's web deletion URL.
 */
import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import nextConfig from "../next.config.mjs"
import { SITE_ROUTES, footerColumns } from "../lib/site-routes"
import { TermsDeleteAccountContent } from "../app/terms/delete-account-section"

test("Terms account deletion subsection explains what is deleted, uses hello@himyro.com, and switches control by auth state", () => {
  const signedOutHtml = renderToStaticMarkup(
    <TermsDeleteAccountContent token={null} ready={true} onSignIn={() => {}} />,
  )
  assert.match(signedOutHtml, /id="delete-account"/)
  assert.match(signedOutHtml, /Delete your account/)
  assert.match(signedOutHtml, /What is deleted/)
  assert.match(signedOutHtml, /Your CVs and the files uploaded with them/)
  assert.match(signedOutHtml, /DELETE/)
  assert.match(signedOutHtml, /Erase permanently/)
  assert.match(signedOutHtml, /mailto:hello@himyro\.com/)
  assert.doesNotMatch(signedOutHtml, /grievance@himyro\.com/)
  assert.match(signedOutHtml, /Sign in to delete account/)

  const signedInHtml = renderToStaticMarkup(
    <TermsDeleteAccountContent token="session-tok" ready={true} onSignIn={() => {}} />,
  )
  assert.match(signedInHtml, />Delete account</)
  assert.doesNotMatch(signedInHtml, /Sign in to delete account/)
})

test("Legal footer drops the standalone Delete account row and /account/delete redirects permanently to /terms#delete-account", async () => {
  const legalCol = footerColumns().find((col) => col.title === "Legal")
  assert.ok(legalCol)
  assert.deepEqual(
    legalCol.links.map((l) => l.href),
    ["/privacy", "/terms"],
  )
  assert.equal(
    SITE_ROUTES.some((r) => r.path === "/account/delete"),
    false,
  )

  const redirects = await nextConfig.redirects!()
  const deletionRedirect = redirects.find((r) => r.source === "/account/delete")
  assert.deepEqual(deletionRedirect, {
    source: "/account/delete",
    destination: "/terms#delete-account",
    permanent: true,
  })
})
