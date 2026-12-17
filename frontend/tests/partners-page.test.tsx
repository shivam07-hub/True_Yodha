import { describe, it } from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import PartnersWelcomePage from "../app/partners/page"
import { footerColumns, publicRouteSegments } from "../lib/site-routes"

const CALENDLY_URL = "https://calendly.com/himyro/myro-discovery"
const EMAIL = "hello@himyro.com"

describe("Partners welcome page (/partners)", () => {
  it("renders all 3 Year-End welcome PDF download links and each file exists in public/downloads", () => {
    const html = renderToStaticMarkup(React.createElement(PartnersWelcomePage))
    const expectedPdfs = [
      "/downloads/myro-intro-deck.pdf",
      "/downloads/myro-campus-hiring-brief-2026-12.pdf",
      "/downloads/myro-b2b-hiring-brief-2026-12.pdf",
    ]
    for (const pdfHref of expectedPdfs) {
      assert.ok(html.includes(pdfHref), `Expected /partners to link to ${pdfHref}`)
      const diskPath = path.join(process.cwd(), "public", pdfHref.replace(/^\//, ""))
      assert.ok(fs.existsSync(diskPath), `Expected PDF file to exist on disk: ${diskPath}`)
      assert.ok(fs.statSync(diskPath).size > 50_000, `Expected non-empty PDF: ${diskPath}`)
    }
    assert.ok(html.includes("Year-End"), "Expected Year-End brief framing on /partners")
  })

  it("exposes 2027 next-brief CTA, Calendly link, and email with zero phone numbers or internal FDE jargon", () => {
    const html = renderToStaticMarkup(React.createElement(PartnersWelcomePage))
    assert.ok(html.includes(CALENDLY_URL), "Expected Calendly booking link")
    assert.ok(html.includes(`mailto:${EMAIL}`), "Expected hello@himyro.com mailto link")
    assert.ok(html.includes("2027"), "Expected 2027 next-brief interest CTA")
    assert.ok(!html.includes("tel:"), "Phone tel: links must not appear on /partners")
    assert.ok(!/\+91[\s-]?\d{5}/.test(html), "Phone numbers must not appear on /partners")
    assert.ok(!/forward-deployed|\bfde\b/i.test(html), "Internal FDE ops model must not appear on public /partners")
  })

  it("is wired into the single site-routes registry (footer + route coverage)", () => {
    const productCol = footerColumns().find((c) => c.title === "Product")
    assert.ok(productCol?.links.some((l) => l.href === "/partners"), "Expected /partners in Product footer")
    assert.ok(publicRouteSegments().includes("partners"), "Expected partners in publicRouteSegments()")
  })
})
