import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const frontendRoot = process.cwd()
const read = (path: string) => readFileSync(join(frontendRoot, path), "utf8")

/**
 * Offset of the light-surface RULE (not the prose mention of it in the header
 * comment — matching that silently truncated the dark block to the file header
 * and made every dark assertion vacuous).
 */
function lightSurfaceIndex(tokens: string): number {
  const m = tokens.match(/^:root\[data-surface="light"\]/m)
  assert.ok(m?.index !== undefined, "design-tokens.css must declare a :root[data-surface=\"light\"] rule")
  return m!.index!
}

/**
 * There is no third boundary any more. The marketing INK surface was retired
 * on 2026-08-23 (DECISIONS.md ACC1) — both of the measurements it was approved
 * on had gone void: the product base is no longer warm, and ink's card edge
 * (+3.5 L*) turned out to be SMALLER than the azure ramp's (+3.9). The 2.22x
 * luminance ratio that argued for it was an artefact of dividing by a
 * near-black page. Two surfaces now, and the light block ends the file.
 */

/**
 * ⚠️ MAINTENANCE CONTRACT — read before "fixing" a failure here.
 *
 * These hexes are a deliberate brand LOCK. If you changed the palette on
 * purpose, update this test IN THE SAME COMMIT. Never leave it red.
 *
 * History (the reason this warning exists): the palette was warmed on
 * 2026-06-16 and this test kept asserting the retired cool Engine values
 * (#0a0a0c / #13141a). It stayed red for over a month, got logged in session
 * notes as "1 PRE-EXISTING warm-token hex fail", and became background noise —
 * so the one automated check on brand colour was blind while THREE different
 * dark palettes shipped side by side. A red check with no owner is not a
 * check. See CLAUDE.md #28.
 */
test("brand tokens implement the canonical Myro light + dark + ink palettes", () => {
  const tokens = read("app/design-tokens.css")
  const darkBlock = tokens.slice(0, lightSurfaceIndex(tokens))
  const lightBlock = tokens.slice(lightSurfaceIndex(tokens))

  // DARK = AZURE ash (2026-08-23). Supersedes ONE DARK (#191918, 2026-07-27),
  // which supersedes the retired cool Engine (#0a0a0c) and warm-brown
  // (#100c09) ramps. Neutrals sit at ~228 deg, chroma 0.007 rising to 0.016 —
  // the accent with its saturation almost off. Still the PRODUCT surface.
  assert.match(darkBlock, /--tm-bg:\s*#161a1c/)
  assert.match(darkBlock, /--tm-surface:\s*#1d2224/)
  assert.match(darkBlock, /--tm-text:\s*#f2f2ee/)
  assert.match(darkBlock, /--tm-interactive:\s*#4fc7f6/)

  // LIGHT = cool paper + azure (2026-08-23). Supersedes "Firecrawl paper"
  // (warm #faf6f0 + orange #FF4C00). Light is no longer its own brand — one
  // accent runs every surface now.
  assert.match(lightBlock, /--tm-bg:\s*#f3f7f9/)
  assert.match(lightBlock, /--tm-surface:\s*#fbfeff/)
  assert.match(lightBlock, /--tm-text:\s*#202629/)
  assert.match(lightBlock, /--tm-interactive:\s*#0072be/)
  // No dawn on light (#73 Q3): no sun, no coloured cast, flat --tm-bg.
  assert.doesNotMatch(lightBlock, /--tm-depth-core:|--tm-depth-sun:|--tm-sun-x:/)

  // Retired surfaces must not creep back as a third block.
  assert.doesNotMatch(tokens, /tm-ink/)
})

/**
 * The brand/interactive split is now load-bearing, so it gets a check. The
 * MARK stayed teal when the interactive layer moved to azure (Shivam,
 * 2026-08-23). An agent "fixing the inconsistency" is the failure mode this
 * guards: --tm-brand going azure is a brand decision, not a cleanup.
 */
test("the mark stays teal on the dark and ink surfaces", () => {
  const tokens = read("app/design-tokens.css")
  const darkBlock = tokens.slice(0, lightSurfaceIndex(tokens))

  assert.match(darkBlock, /--tm-brand:\s*#00f5d4/)
  assert.doesNotMatch(darkBlock, /--tm-interactive:\s*#00f5d4/)
})

/**
 * Rot-resistant companion to the hex lock above. Hex assertions go stale the
 * moment design moves; these invariants hold across ANY palette, so they keep
 * catching the actual bug class even if someone updates hexes carelessly.
 *
 * The bug they catch is the one that shipped: text tuned for one surface
 * rendered on the other, which is how "My CV" / "Preparations" / "How Myro
 * Coins work" ended up as near-black headings on a near-black page while
 * their own subheadings stayed readable — hierarchy inverted by accident.
 *
 * House rule encoded here: in BOTH themes the card lifts TOWARD white off the
 * page (dark #1d2224 over #161a1c; light #fbfeff over #f3f7f9). A card that
 * sinks below its page reads as a hole, not a surface.
 */
test("each surface keeps card above page, and text legible against its own page", () => {
  const tokens = read("app/design-tokens.css")
  const lightIdx = lightSurfaceIndex(tokens)

  const hexOf = (block: string, name: string) => {
    const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))
    assert.ok(m, `--${name} must be defined as a 6-digit hex in this surface block`)
    return m![1]
  }
  // WCAG relative luminance.
  const lum = (hex: string) => {
    const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    const lin = ch.map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  }
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  for (const [label, block] of [
    ["dark", tokens.slice(0, lightIdx)],
    ["light", tokens.slice(lightIdx)],
  ] as const) {
    const bg = hexOf(block, "tm-bg")
    const surface = hexOf(block, "tm-surface")
    const text = hexOf(block, "tm-text")
    const muted = hexOf(block, "tm-text-muted")

    assert.ok(
      lum(surface) > lum(bg),
      `${label}: --tm-surface (${surface}) must lift ABOVE --tm-bg (${bg}) — a card darker than its page reads as a hole`,
    )
    // Lift must also be *perceptible*, not just numerically positive.
    assert.ok(
      contrast(surface, bg) >= 1.04,
      `${label}: --tm-surface vs --tm-bg is only ${contrast(surface, bg).toFixed(3)}:1 — the card is invisible against the page`,
    )
    assert.ok(
      contrast(text, bg) >= 7,
      `${label}: --tm-text on --tm-bg is ${contrast(text, bg).toFixed(1)}:1, below the 7:1 AAA target`,
    )
    assert.ok(
      contrast(muted, bg) >= 4.5,
      `${label}: --tm-text-muted on --tm-bg is ${contrast(muted, bg).toFixed(1)}:1, below the 4.5:1 AA body target`,
    )
  }
})

test("layout follows the OS surface by default and uses the platform stack", () => {
  const layout = read("app/layout.tsx")
  const tokens = read("app/design-tokens.css")

  // Product UI is system-ui at every width. Grotesk/Inter are gone.
  // Newsreader stays for reading; Geist stays on the CV sheet only.
  assert.doesNotMatch(layout, /Space_Grotesk/)
  assert.doesNotMatch(layout, /^import .+ from "next\/font\/google"/m)
  assert.doesNotMatch(layout, /Plus_Jakarta_Sans/)
  assert.doesNotMatch(layout, /Source_Serif_4/)
  assert.match(layout, /newsreader/)
  assert.match(tokens, /--tm-font-sans:\s*-apple-system/)
  assert.doesNotMatch(tokens, /--tm-font-sans-phone/)
  assert.match(tokens, /font-size:\s*100%/)
  assert.match(tokens, /--tm-fs-body:\s*0\.875rem/)
  assert.match(tokens, /--tm-fs-caption:\s*0\.75rem/)
  assert.match(tokens, /--tm-fs-heading:\s*1\.125rem/)
  assert.match(tokens, /--tm-fs-title:\s*1\.5rem/)
  assert.match(tokens, /--tm-fs-display:\s*2rem/)
  assert.match(tokens, /--tm-card-pad:\s*16px/)
  assert.match(tokens, /--tm-card-gap:\s*8px/)
  assert.match(tokens, /--tm-feed-col:\s*732px/)
  assert.match(tokens, /--tm-home-market:\s*300px/)
  assert.match(tokens, /--tm-workspace-rail:\s*360px/)
  assert.match(tokens, /\.oh-home \{/)
  const landing = read("components/public/landing/landing-base.css")
  assert.match(landing, /--lp-fs-hero:\s*var\(--tm-fs-hero\)/)
  assert.match(landing, /--lp-fs-body:\s*var\(--tm-fs-body\)/)
  assert.doesNotMatch(read("components/public/landing-page.tsx"), /fontClassName/)
  // SSR ships data-surface="light" as the no-JS fallback, but the init script
  // resolves a no-pref visitor to their OS theme (prefers-color-scheme), which
  // MUST match use-surface.ts's "system" default.
  assert.match(layout, /data-surface="light"/)
  assert.match(layout, /prefers-color-scheme/)
})

test("global rhythm exposes separate desktop and phone contracts", () => {
  const tokens = read("app/design-tokens.css")
  const globals = read("app/globals.css")
  const publicNav = read("components/public/public-nav.css")

  assert.match(tokens, /--tm-page-px:\s*32px/)
  assert.match(tokens, /--tm-page-py:\s*32px/)
  assert.match(tokens, /--tm-mobile-page-px:\s*16px/)
  assert.match(tokens, /--tm-desktop-nav-h:\s*60px/)
  assert.match(tokens, /--tm-mobile-topbar-h:\s*56px/)
  assert.match(tokens, /--tm-mobile-bottomnav-h:\s*64px/)
  assert.match(globals, /height:\s*calc\(var\(--tm-mobile-topbar-h\)/)
  assert.match(globals, /height:\s*calc\(var\(--tm-mobile-bottomnav-h\)/)
  assert.match(publicNav, /height:\s*var\(--tm-mobile-topbar-h\)/)
})

test("button primitive uses the superseding radius and theme-specific CTA tokens", () => {
  const button = read("components/ui/button.tsx")

  assert.match(button, /rounded-\[var\(--tm-button-radius\)\]/)
  assert.match(button, /bg-\[var\(--tm-interactive\)\]/)
  assert.doesNotMatch(button, /rounded-\[var\(--tm-radius\)\]/)
})

test("high-impact CSS no longer imports decorative one-off display fonts", () => {
  // first-run-hero.css deleted with the /home dashboard (Collections cutover
  // 2026-07-07); mission-control.css survives as the workspace-rail stylesheet.
  const mission = read("app/(authed)/home/mission-control.css")

  assert.doesNotMatch(mission, /fonts\.googleapis\.com/)
  assert.doesNotMatch(mission, /Instrument Serif/)
})

test("shared shells do not mount decorative particle canvases", () => {
  const appShell = read("components/app-shell.tsx")
  const authShell = read("components/auth/auth-page-shell.tsx")
  const intelPage = read("app/intel/page.tsx")
  const providers = read("components/providers.tsx")

  assert.doesNotMatch(appShell, /ParticleBg/)
  assert.doesNotMatch(authShell, /ParticleBg/)
  assert.doesNotMatch(intelPage, /ParticleBg/)
  assert.doesNotMatch(providers, /ParticleBg/)
  // The light field's pointer driver went with the dawn field (#73 Q3).
  assert.doesNotMatch(providers, /LightFieldDriver/)
})
