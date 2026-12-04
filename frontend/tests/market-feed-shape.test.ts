import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8")
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

test("One Home is three columns: you · the feed · the market (#73)", () => {
  const page = code("app/(authed)/market/page.tsx")
  const frame = code("components/market/market-feed-frame.tsx")
  const tab = code("components/market/jobs-tab.tsx")
  const intel = code("components/market/market-intel.css")
  const tokens = read("app/design-tokens.css")
  const skel = code("components/loading/desktop-page-skeletons.tsx")
  const mc = code("app/(authed)/home/mission-control.css")

  assert.match(page, /tm-intel-page tm-feed-page/)
  assert.doesNotMatch(page, /maxWidth:\s*1480/)

  // Left rail = you, centre = the feed, right rail = the market, in DOM order.
  const you = frame.indexOf('className="oh-you')
  const main = frame.indexOf('className="oh-main')
  const market = frame.indexOf('className="oh-market')
  assert.ok(you > -1 && main > you && market > main, "you, then the feed, then the market")
  assert.match(page, /you=\{/)
  assert.ok(page.indexOf("<MissionHeroRail") > page.indexOf("you={"), "the greeting and score sit in the left rail")
  assert.match(page, /<HomeRibbon\b/)
  assert.match(tab, /<ProvenanceCard\b/)
  assert.match(tab, /<MarketRail\b/)
  assert.match(tab, /<FollowedCard\b/)

  // Nested 640+320 inside the feed column would recreate the 1480 shell.
  assert.doesNotMatch(intel, /minmax\(0,\s*640px\)\s+320px/)
  assert.doesNotMatch(intel, /tm-market-layout/)
  assert.doesNotMatch(tab, /tm-market-layout/)
  assert.doesNotMatch(code("components/market/market.css"), /max-width:\s*680px/)

  // Rails stay narrow so the feed keeps its width.
  assert.match(tokens, /--tm-feed-col:\s*732px/)
  assert.match(tokens, /--tm-home-you:\s*225px/)
  assert.match(tokens, /--tm-home-market:\s*300px/)
  assert.match(tokens, /var\(--tm-home-you\)\s+minmax\(0,\s*var\(--tm-feed-col\)\)\s+var\(--tm-home-market\)/)

  // Default workspace rail stays 248: Prep and anything unconverted read it.
  assert.match(mc, /grid-template-columns:\s*248px minmax\(0,\s*1fr\)/)

  // The boot skeleton is the same grid, or the swap to content moves the page.
  const skelFn = skel.indexOf("export function MarketDesktopSkeleton")
  const skelEnd = skel.indexOf("export function IntelDesktopSkeleton")
  const marketSkel = skel.slice(skelFn, skelEnd)
  assert.match(marketSkel, /className="oh-home"/)
  assert.doesNotMatch(marketSkel, /1480/)
  const sYou = marketSkel.indexOf('className="oh-you"')
  const sMain = marketSkel.indexOf('className="oh-main"')
  const sMarket = marketSkel.indexOf('className="oh-market"')
  assert.ok(sYou > -1 && sMain > sYou && sMarket > sMain, "skeleton columns in page order")
})
