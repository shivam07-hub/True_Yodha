#!/usr/bin/env node
/**
 * Myro Frontend Performance & Lighthouse Runner (spec #77 C4).
 *
 * Two modes behind one budget contract (`frontend/perf-budgets.json`):
 *   1. `--mode bundle` (`npm run check:perf-budget`):
 *      Deterministic CI gate over `.next/app-build-manifest.json` +
 *      `.next/app-path-routes-manifest.json`. Measures exact gzipped JS & CSS
 *      transfer size per core-loop route in <100ms with zero network calls.
 *   2. `--mode lighthouse --url <url> [--preset mobile|desktop] [--public]`
 *      (`npm run perf:lighthouse`):
 *      Runs Lighthouse CLI in headless Chrome, saves full JSON report to
 *      `frontend/.perf-reports/`, and enforces category + CWV budgets.
 */

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"

const __dirname = dirname(fileURLToPath(import.meta.url))
const FRONTEND_DIR = resolve(__dirname, "..")
const DEFAULT_BUDGETS_PATH = join(FRONTEND_DIR, "perf-budgets.json")

/** Measure exact gzipped JS & CSS transfer sizes (in kB) for every App Router route. */
export function measureNextBundle(nextDir) {
  const appManifestPath = join(nextDir, "app-build-manifest.json")
  const routesManifestPath = join(nextDir, "app-path-routes-manifest.json")
  if (!existsSync(appManifestPath) || !existsSync(routesManifestPath)) {
    throw new Error(`Missing Next.js build manifests in ${nextDir}. Run "npm run build" first.`)
  }
  const appManifest = JSON.parse(readFileSync(appManifestPath, "utf8"))
  const pathRoutes = JSON.parse(readFileSync(routesManifestPath, "utf8"))

  const gzCache = new Map()
  const gzipBytes = (relPath) => {
    if (gzCache.has(relPath)) return gzCache.get(relPath)
    const full = join(nextDir, relPath)
    const size = existsSync(full) ? gzipSync(readFileSync(full)).length : 0
    gzCache.set(relPath, size)
    return size
  }

  /** @type {Record<string, { jsKb: number; cssKb: number; chunks: number }>} */
  const measured = {}
  for (const [appPath, route] of Object.entries(pathRoutes)) {
    const files = appManifest.pages?.[appPath]
    if (!Array.isArray(files)) continue
    let jsBytes = 0
    let cssBytes = 0
    const unique = new Set(files)
    for (const rel of unique) {
      if (rel.endsWith(".js")) jsBytes += gzipBytes(rel)
      else if (rel.endsWith(".css")) cssBytes += gzipBytes(rel)
    }
    measured[route] = {
      jsKb: Math.round((jsBytes / 1024) * 10) / 10,
      cssKb: Math.round((cssBytes / 1024) * 10) / 10,
      chunks: unique.size,
    }
  }
  return measured
}

/** Compare measured route bundle weights against `perf-budgets.json` ceilings. */
export function evaluateBundleBudgets(measured, budgets) {
  const rows = []
  const violations = []
  for (const [route, limit] of Object.entries(budgets)) {
    const actual = measured[route]
    if (!actual) {
      violations.push(`${route}: missing from .next/app-path-routes-manifest.json`)
      rows.push({ route, jsKb: null, maxJsKb: limit.maxJsKb, cssKb: null, maxCssKb: limit.maxCssKb, ok: false })
      continue
    }
    const jsOver = actual.jsKb > limit.maxJsKb
    const cssOver = actual.cssKb > limit.maxCssKb
    if (jsOver) {
      violations.push(`${route}: JS ${actual.jsKb} kB gz exceeds budget ${limit.maxJsKb} kB gz`)
    }
    if (cssOver) {
      violations.push(`${route}: CSS ${actual.cssKb} kB gz exceeds budget ${limit.maxCssKb} kB gz`)
    }
    rows.push({
      route,
      jsKb: actual.jsKb,
      maxJsKb: limit.maxJsKb,
      cssKb: actual.cssKb,
      maxCssKb: limit.maxCssKb,
      ok: !jsOver && !cssOver,
    })
  }
  return { ok: violations.length === 0, rows, violations }
}

/** Evaluate a Lighthouse JSON report (LHR) against category & Core Web Vitals budgets. */
export function evaluateLighthouseMetrics(lhr, budget, { checkSeo = true } = {}) {
  const categories = lhr?.categories ?? {}
  const audits = lhr?.audits ?? {}

  const metrics = {
    performance: categories.performance?.score ?? null,
    accessibility: categories.accessibility?.score ?? null,
    bestPractices: categories["best-practices"]?.score ?? null,
    seo: categories.seo?.score ?? null,
    lcpMs: audits["largest-contentful-paint"]?.numericValue ?? null,
    cls: audits["cumulative-layout-shift"]?.numericValue ?? null,
    tbtMs: audits["total-blocking-time"]?.numericValue ?? null,
  }

  const violations = []
  const checkMin = (key, label) => {
    if (budget[key] == null) return
    const val = metrics[key]
    if (val == null || val < budget[key]) {
      violations.push(`${label}: ${val == null ? "missing" : Math.round(val * 100)} < ${Math.round(budget[key] * 100)}`)
    }
  }
  const checkMax = (key, label, unit) => {
    if (budget[key] == null) return
    const val = metrics[key]
    if (val == null || val > budget[key]) {
      violations.push(`${label}: ${val == null ? "missing" : Math.round(val * 1000) / 1000}${unit} > ${budget[key]}${unit}`)
    }
  }

  checkMin("performance", "Performance")
  checkMin("accessibility", "Accessibility")
  checkMin("bestPractices", "Best Practices")
  if (checkSeo) checkMin("seo", "SEO")
  checkMax("lcpMs", "LCP", "ms")
  checkMax("cls", "CLS", "")
  checkMax("tbtMs", "TBT", "ms")

  return { ok: violations.length === 0, metrics, violations }
}

function parseArgs(argv) {
  const out = { mode: "bundle", url: "", preset: "mobile", isPublic: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--mode" && argv[i + 1]) out.mode = argv[++i]
    else if (arg === "--url" && argv[i + 1]) out.url = argv[++i]
    else if (arg === "--preset" && argv[i + 1]) out.preset = argv[++i]
    else if (arg === "--public") out.isPublic = true
  }
  return out
}

function runBundleCheck(budgets) {
  const measured = measureNextBundle(join(FRONTEND_DIR, ".next"))
  const result = evaluateBundleBudgets(measured, budgets.bundleBudgets)
  console.log("Frontend performance bundle budgets (gzipped):")
  for (const row of result.rows) {
    const mark = row.ok ? "✓" : "✗"
    const js = row.jsKb == null ? "missing" : `${row.jsKb}kB / ${row.maxJsKb}kB`
    const css = row.cssKb == null ? "missing" : `${row.cssKb}kB / ${row.maxCssKb}kB`
    console.log(`  ${mark} ${row.route.padEnd(24)} JS ${js.padEnd(18)} CSS ${css}`)
  }
  if (!result.ok) {
    console.error("\nBundle budget violations:")
    for (const v of result.violations) console.error(`  - ${v}`)
    process.exit(1)
  }
  console.log("\n✓ All core-loop route bundle budgets green.")
}

function runLighthouseAudit(budgets, { url, preset, isPublic }) {
  if (!url) {
    console.error("Usage: npm run perf:lighthouse -- --url http://localhost:3000/ [--preset mobile|desktop] [--public]")
    process.exit(2)
  }
  const budget = budgets.lighthouse?.[preset]
  if (!budget) {
    console.error(`Unknown preset "${preset}". Use "mobile" or "desktop".`)
    process.exit(2)
  }
  const reportsDir = join(FRONTEND_DIR, ".perf-reports")
  mkdirSync(reportsDir, { recursive: true })
  const slug = url.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 48)
  const reportPath = join(reportsDir, `lh-${preset}-${slug}.json`)

  const lhArgs = [
    "--yes",
    "lighthouse",
    url,
    "--output=json",
    `--output-path=${reportPath}`,
    "--quiet",
    '--chrome-flags=--headless --no-sandbox --disable-gpu',
    ...(preset === "desktop" ? ["--preset=desktop"] : []),
  ]
  execFileSync("npx", lhArgs, { stdio: "inherit" })
  const lhr = JSON.parse(readFileSync(reportPath, "utf8"))
  const result = evaluateLighthouseMetrics(lhr, budget, { checkSeo: isPublic })
  const summaryPath = join(reportsDir, `lh-${preset}-${slug}.summary.json`)
  writeFileSync(summaryPath, JSON.stringify({ url, preset, ...result }, null, 2))

  console.log(`\nLighthouse (${preset}) — ${url}`)
  console.log(
    `  Perf=${Math.round((result.metrics.performance ?? 0) * 100)} ` +
    `A11y=${Math.round((result.metrics.accessibility ?? 0) * 100)} ` +
    `BP=${Math.round((result.metrics.bestPractices ?? 0) * 100)} ` +
    `SEO=${Math.round((result.metrics.seo ?? 0) * 100)} | ` +
    `LCP=${Math.round(result.metrics.lcpMs ?? 0)}ms ` +
    `CLS=${(result.metrics.cls ?? 0).toFixed(3)} ` +
    `TBT=${Math.round(result.metrics.tbtMs ?? 0)}ms`,
  )
  if (!result.ok) {
    console.error("Lighthouse budget violations:")
    for (const v of result.violations) console.error(`  - ${v}`)
    process.exit(1)
  }
  console.log("✓ Lighthouse budgets passed.")
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2))
  const budgets = JSON.parse(readFileSync(DEFAULT_BUDGETS_PATH, "utf8"))
  if (args.mode === "lighthouse") runLighthouseAudit(budgets, args)
  else runBundleCheck(budgets)
}
