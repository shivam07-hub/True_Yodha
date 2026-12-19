# Frontend CI Seams, Pure-Domain Depth & Performance Lighthouse Runner

**Architecture spec #77 · Written 2026-12-19 · Builds on [ADR-0028](../docs/adr/0028-interface-testing-and-module-depth.md), [ADR-0020](../docs/adr/0020-cv-artifact-wysiwyg-contract.md), and [ARCHITECTURE_READ_PATH.md](ARCHITECTURE_READ_PATH.md).**

---

## 1 · Failure Autopsy (Measured 2026-12-19 on `main`)

Two independent CI seams broke on `main` while local developer runs stayed green:

| Workflow | Failing Runs | Exact Failure | Why Local Missed It |
|---|---|---|---|
| `Frontend CI / build` (`.github/workflows/frontend-ci.yml`) | `50374230456` (`1de63350`), `50377426746` (`6f02c622`) | `Tests` failed `2/868` (`frontend/tests/cv-screens.test.ts`, `frontend/tests/target-confirm-replace.test.ts`): `SyntaxError: Unexpected token '.'` on `.tw-loom {` in `frontend/components/cv/builder/mentor-thinking.css` via `Module._extensions..js` → `require()` | Local Mac runs Node `24.14.1` where `module.registerHooks` intercepts **both** ESM and CommonJS. CI runs Node `20.20.2` where `css-noop-loader.mjs` fell back to `module.register`, which intercepts **ESM only** — leaving CommonJS `require()` emitted by `tsx` completely unadapted. |
| `Backend CI / CV Artifact PDF Golden (ADR-0020)` (`.github/workflows/backend-ci.yml`) | `50374230405` (`1de63350`) | `playwright install --with-deps chromium` exited `100`: `E: Package 'libasound2' has no installation candidate` (virtual package provided by `libasound2t64`) | `ubuntu-latest` moved to Ubuntu `26.04` (`resolute`), removing the transitional `libasound2` package name expected by the locked Playwright release. |

When `Frontend CI` failed, GitHub skipped the downstream `clever-embrace - True_Yodha` deployment check even though `myro-web-prod` and `mirror-backend-prod` built cleanly.

---

## 2 · Architectural Deepening Analysis (`/improve-codebase-architecture`)

Using the architecture glossary (`Module`, `Interface`, `Implementation`, `Depth`, `Seam`, `Adapter`, `Leverage`, `Locality`):

### Candidate 1 · Dual-Protocol CSS Test Adapter (`C1`)
- **Modules:** `frontend/tests/css-noop-loader.mjs`, `frontend/tests/css-noop-loader.test.mjs`, `frontend/package.json`.
- **Problem:** The **interface** of `css-noop-loader.mjs` (`ADR-0028` Rule 1) promises that any React or TypeScript module importing `.css` can be imported under `npm test`. Because `frontend/package.json` has no `"type": "module"`, `tsx` compiles `.ts`/`.tsx` modules to CommonJS `require()`. On Node 20 (`frontend-ci.yml`), `css-noop-loader.mjs` mounted an **ESM-only adapter** (`nodeModule.register`) and left the **CommonJS seam** (`Module._extensions[".css"]`) with no adapter. Zero tests exercised the CommonJS seam directly.
- **Solution:** Mount a CommonJS `.css` **adapter** unconditionally via `nodeModule.createRequire(import.meta.url).extensions[".css"]` alongside the ESM hook (`registerHooks` / `register`). Verify both the CommonJS seam (`createRequire`) and the ESM seam (`import()`) against a real stylesheet (`mentor-thinking.css`) in `frontend/tests/css-noop-loader.test.mjs`.
- **Benefits (Locality & Leverage):** Every `.test.ts`, `.test.mjs`, and `.test.tsx` file across Node 20, 22, and 24 crosses the same reliable seam without per-test workarounds or source-grep regressions.

### Candidate 2 · Deepen Pure Domain Modules Instead of Exporting Pure Logic From Client UI Shells (`C2`)
- **Modules:**
  - `frontend/components/cv/mobile/mobile-main-editor.tsx` (446 lines, `"use client"`) → `frontend/components/cv/mobile/mobile-cv-model.ts` (pure mobile CV model).
  - `frontend/components/onboarding/target-confirm.tsx` (567 lines, `"use client"`) → `frontend/lib/career-target.ts` (pure career target contract).
- **Problem:** Pure decision functions (`sectionOf(issue)` mapping an `Issue` to a `MobileCVSection`, and `initialDirectionStepIndex(needs)` picking the opening Direction step) were defined inside heavy `"use client"` UI modules that import React, React Query, `WeaveLoom`, and CSS stylesheets. Pure unit tests (`cv-screens.test.ts`, `target-confirm-replace.test.ts`) paid the full transitive UI + stylesheet dependency graph just to call a 10-line deterministic rule.
- **Deletion test:** Moving `sectionOf` into `mobile-cv-model.ts` and `DIRECTION_STEP_KEYS` / `DirectionStepKey` / `initialDirectionStepIndex` into `lib/career-target.ts` (keeping a re-export in each UI module so existing UI callers remain stable) creates **zero new files**, concentrates mobile CV mapping and career-target direction rules in their existing pure domain modules, and cuts transitive UI/CSS coupling out of pure logic tests.
- **Benefits (Locality & Leverage):** Pure model rules live beside the types they operate on; tests execute directly against pure domain interfaces without booting React or CSS loaders; tree-shaking stays clean across routes.

### Candidate 3 · Deterministic Chromium Runner Seam in Backend CI (`C3`)
- **Module:** `.github/workflows/backend-ci.yml` (`cv-pdf-golden` job, `ADR-0020` + `ADR-0028` Rule 2).
- **Problem:** `playwright install --with-deps chromium` in the locked Playwright release requests retired Debian/Ubuntu package name `libasound2`, which was replaced by `libasound2t64` starting in Ubuntu 24.04 (`noble`) and 26.04 (`resolute`), causing exit code `100` before pytest ever runs.
- **Solution:** Pin `cv-pdf-golden` to `runs-on: ubuntu-24.04`, install the explicit t64 Chromium runtime shared libraries (`libasound2t64`, `libatk1.0-0t64`, `libatk-bridge2.0-0t64`, `libcups2t64`, `libnss3`, `libgbm1`, etc.) via `apt-get`, and run `python -m playwright install chromium` while keeping `REQUIRE_CHROMIUM=1` strict.

---

## 3 · Frontend Performance & Lighthouse Runner Specification (`/performance-lighthouse-runner` — `C4`)

Myro already enforces backend read-path budgets (`ARCHITECTURE_READ_PATH.md`: `≤3` concurrent reads, `<500ms` p95) and mobile render quality (`mobile-render-gate.yml`), but had **no automated frontend bundle-weight or Lighthouse performance runner**.

### Two-Tier Runner Architecture (`frontend/scripts/lighthouse-runner.mjs` + `frontend/perf-budgets.json`)

One deep runner module with two execution modes behind a single budget contract (`frontend/perf-budgets.json`):

1. **Mode 1 · Deterministic Build Bundle Budget Gate (`npm run check:perf-budget`) — runs in `Frontend CI` right after `next build`:**
   - Reads `.next/app-build-manifest.json` + `.next/app-path-routes-manifest.json` and computes exact **gzipped JS and CSS transfer sizes** per core-loop route using Node's built-in `node:zlib` (zero network, zero new npm dependencies, `<100ms`).
   - Fails CI if any core-loop route exceeds its gzipped JS or CSS budget ceiling, catching accidental heavy imports (e.g., pulling an editor, chart library, or unsplit stylesheet into an unrelated route).

   **Measured baseline (2026-12-19, `next build` gzipped transfer bytes) & locked ceilings:**

   | Core-loop route | Measured JS (gz) | Budget ceiling JS (gz) | Measured CSS (gz) | Budget ceiling CSS (gz) |
   |---|---:|---:|---:|---:|
   | `/onboarding` | `227.7 kB` | `260 kB` | `0.0 kB` | `20 kB` |
   | `/partners` | `291.7 kB` | `325 kB` | `8.0 kB` | `20 kB` |
   | `/` | `306.7 kB` | `345 kB` | `18.7 kB` | `30 kB` |
   | `/preparations` | `324.8 kB` | `360 kB` | `15.3 kB` | `28 kB` |
   | `/preparations/[jobId]` | `324.8 kB` | `360 kB` | `15.3 kB` | `28 kB` |
   | `/market` | `371.2 kB` | `415 kB` | `32.8 kB` | `45 kB` |
   | `/cv` | `432.3 kB` | `480 kB` | `39.0 kB` | `52 kB` |

2. **Mode 2 · Live Lighthouse Audit Runner (`npm run perf:lighthouse -- --url <url>`) — on-demand local & pre-release verification:**
   - Runs Lighthouse CLI (`npx lighthouse`) in headless Chrome for mobile (`375px` preset) and desktop (`1280px` preset) against any running URL (`http://localhost:3000` or `https://www.himyro.com`), writing JSON reports under `frontend/.perf-reports/` (gitignored) and checking the Core Web Vitals + category floors from `frontend/perf-budgets.json`:
     - **Categories:** Performance `≥ 0.80` (mobile) / `≥ 0.90` (desktop), Accessibility `≥ 0.95`, Best Practices `≥ 0.95`, SEO `≥ 0.90` (public routes).
     - **Core Web Vitals:** LCP `≤ 2500ms`, CLS `≤ 0.10`, TBT `≤ 200ms`.
   - Exits non-zero when any category or metric regresses past budget, printing a compact pass/fail table, and passes `--no-enable-error-reporting` so headless/CI runs never pause on interactive prompts.

   **Measured Lighthouse CWV audit (2026-12-19):**

   | Surface | Preset | Before `C5` | After `C5` | Status |
   |---|---|---|---|---|
   | `/` (Front door) | Desktop (`1350×940`) | Perf `67` · LCP `1728ms` · **CLS `0.465`** · TBT `0ms` *(failed)* | **Perf `100`** · A11y `97` · BP `96` · SEO `100` · LCP `467ms` · **CLS `0.000`** · TBT `0ms` | ✓ green |
   | `/` (Front door) | Mobile (`375×812`) | Perf `90` · LCP `1873ms` · **CLS `0.169`** · TBT `56ms` *(failed)* | **Perf `100`** · A11y `97` · BP `96` · SEO `100` · LCP `1526ms` · **CLS `0.000`** · TBT `0ms` | ✓ green |
   | `/partners` (live prod) | Desktop (`1350×940`) | — | **Perf `97`** · A11y `100` · BP `100` · SEO `100` · LCP `1156ms` · **CLS `0.000`** · TBT `0ms` | ✓ green |
   | `/partners` (live prod) | Mobile (`375×812`) | — | **Perf `97`** · A11y `100` · BP `100` · SEO `100` · LCP `1985ms` · **CLS `0.000`** · TBT `44ms` | ✓ green |

3. **Interface Contract Tests (`frontend/tests/perf-budget.test.mjs`):**
   - Tests the runner's pure evaluation seam (`evaluateBundleBudgets`, `evaluateLighthouseMetrics`) directly — verifying passes, JS/CSS budget breaches, missing-route detection, and Lighthouse CWV threshold enforcement without spawning Chrome in unit tests.

---

## 4 · Chunks & Status

| Chunk | Scope | State |
|---|---|---|
| **C1 · Dual ESM+CJS CSS test adapter** | Add CommonJS `.css` adapter (`createRequire().extensions[".css"]`) to `frontend/tests/css-noop-loader.mjs`, add `frontend/tests/css-noop-loader.test.mjs`, amend `docs/adr/0028-interface-testing-and-module-depth.md` | built 2026-12-19 on `main` |
| **C2 · Pure-domain seam deepening** | Move `sectionOf` → `frontend/components/cv/mobile/mobile-cv-model.ts` and `initialDirectionStepIndex` → `frontend/lib/career-target.ts` (re-export from UI modules; update `cv-screens.test.ts`, `mobile-cv-queue.test.tsx`, & `target-confirm-replace.test.ts`) | built 2026-12-19 on `main` |
| **C3 · Backend CI Chromium runner pin** | Pin `cv-pdf-golden` in `.github/workflows/backend-ci.yml` to `ubuntu-24.04` with explicit t64 Chromium runtime packages (`libasound2t64`, `libatk1.0-0t64`, `libatk-bridge2.0-0t64`, `libcups2t64`, etc.) + `python -m playwright install chromium` under `REQUIRE_CHROMIUM=1` | built 2026-12-19 on `main` |
| **C4 · Frontend Performance & Lighthouse Runner** | Add `frontend/perf-budgets.json`, `frontend/scripts/lighthouse-runner.mjs` (`--no-enable-error-reporting`), `npm run check:perf-budget`, `npm run perf:lighthouse`, `frontend/tests/perf-budget.test.mjs`, wire `check:perf-budget` into `.github/workflows/frontend-ci.yml`, gitignore `.perf-reports/` | built 2026-12-19 on `main` |
| **C5 · Front-Door CLS, Read-Budget & TBT Stabilization** | Reserve SSR height in `BridgeRail`, unify `RolePicker` pending/loaded DOM (`SKELETON_CHIP_WIDTHS` + `.lp-role-chip-row` + `.lp-role-controls`), hold structural `[data-bridge-step]` chapter skeletons in `LandingOpenJobs` & `LandingRoleSkills` (`useChapterRolesState`), drop the duplicate `275 KB` `/jobs/analytics` read from `useLandingData` in favour of cached `/public/landing-roles` + `/public/stats` (`≤ 3` Tier-0 reads on `/`), lazy-split off-screen chapters (`LandingOutcomes`, `LandingReviewer`, `LandingClose` + `content-visibility: auto`), and pin with `frontend/tests/landing-cls-stability.test.tsx` (`/` CLS `0.465 → 0.000` desktop, `0.169 → 0.000` mobile) | built 2026-12-19 on `main` |
