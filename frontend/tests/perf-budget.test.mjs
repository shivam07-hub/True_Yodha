import assert from "node:assert/strict"
import test from "node:test"
import {
  evaluateBundleBudgets,
  evaluateLighthouseMetrics,
} from "../scripts/lighthouse-runner.mjs"

test("evaluateBundleBudgets passes when all core routes sit inside JS and CSS ceilings", () => {
  const measured = {
    "/": { jsKb: 306.7, cssKb: 18.7, chunks: 31 },
    "/preparations": { jsKb: 324.8, cssKb: 15.3, chunks: 27 },
  }
  const budgets = {
    "/": { maxJsKb: 345, maxCssKb: 30 },
    "/preparations": { maxJsKb: 360, maxCssKb: 28 },
  }
  const res = evaluateBundleBudgets(measured, budgets)
  assert.equal(res.ok, true)
  assert.deepEqual(res.violations, [])
})

test("evaluateBundleBudgets flags JS overage, CSS overage, and missing routes", () => {
  const measured = {
    "/": { jsKb: 390.2, cssKb: 18.7, chunks: 31 },
    "/preparations": { jsKb: 324.8, cssKb: 40.5, chunks: 27 },
  }
  const budgets = {
    "/": { maxJsKb: 345, maxCssKb: 30 },
    "/preparations": { maxJsKb: 360, maxCssKb: 28 },
    "/market": { maxJsKb: 415, maxCssKb: 45 },
  }
  const res = evaluateBundleBudgets(measured, budgets)
  assert.equal(res.ok, false)
  assert.equal(res.violations.length, 3)
  assert.match(res.violations[0], /\/: JS 390\.2 kB gz exceeds budget 345 kB gz/)
  assert.match(res.violations[1], /\/preparations: CSS 40\.5 kB gz exceeds budget 28 kB gz/)
  assert.match(res.violations[2], /\/market: missing/)
})

test("evaluateLighthouseMetrics enforces category scores and Core Web Vitals thresholds", () => {
  const budget = {
    performance: 0.8,
    accessibility: 0.95,
    bestPractices: 0.95,
    seo: 0.9,
    lcpMs: 2500,
    cls: 0.1,
    tbtMs: 200,
  }
  const healthyLhr = {
    categories: {
      performance: { score: 0.91 },
      accessibility: { score: 0.98 },
      "best-practices": { score: 1.0 },
      seo: { score: 0.95 },
    },
    audits: {
      "largest-contentful-paint": { numericValue: 1840 },
      "cumulative-layout-shift": { numericValue: 0.02 },
      "total-blocking-time": { numericValue: 80 },
    },
  }
  assert.equal(evaluateLighthouseMetrics(healthyLhr, budget).ok, true)

  const regressedLhr = {
    ...healthyLhr,
    categories: { ...healthyLhr.categories, performance: { score: 0.65 } },
    audits: {
      ...healthyLhr.audits,
      "largest-contentful-paint": { numericValue: 3200 },
      "cumulative-layout-shift": { numericValue: 0.19 },
    },
  }
  const fail = evaluateLighthouseMetrics(regressedLhr, budget, { checkSeo: false })
  assert.equal(fail.ok, false)
  assert.equal(fail.violations.length, 3)
  assert.match(fail.violations[0], /Performance: 65 < 80/)
  assert.match(fail.violations[1], /LCP: 3200ms > 2500ms/)
  assert.match(fail.violations[2], /CLS: 0\.19 > 0\.1/)
})
