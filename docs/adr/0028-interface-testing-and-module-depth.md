# Interface-Only Testing Criteria and Module Depth

**Status:** Accepted
**Date:** 2026-12-12
**Related:** ADR-0020 (CV Artifact WYSIWYG contract), ADR-0025 (one document per job), CLAUDE.md

## Context

An audit of the pre-merge suite on 2026-12-12 measured **5,742 tests across 669 files** (454 backend, 215 frontend). Two opposite failures had accumulated side by side:

1. **High-friction, zero-runtime tests crowded CI.** 54 backend files only read immutable, already-applied `.sql` files in `database/migrations/` to assert substrings; 67 frontend files never imported app code or rendered React — they ran `fs.readFileSync` regexes over `.tsx` and `.css` source text. Every single one of the top six highest-churn frontend test files was a source-grep test (up to 36 commits on one file), caused directly by splitting cohesive modules into shallow hooks to stay under an arbitrary 300-line file cap.
2. **Core user-value checks silently skipped.** All 7 Chromium **CV Artifact** PDF golden tests in `backend/tests/test_cv_artifact_golden.py` and `backend/tests/test_cv_pdf_html.py` skipped on every run of `.github/workflows/backend-ci.yml` because Chromium was never installed in that workflow.

Myro wins against generic chat models and job boards by delivering a **lowest-tap loop**: upload a CV once, receive upgraded MNC job matches fast, refine and tailor in place, download a WYSIWYG CV, and apply on the company portal. Every pre-merge test must protect an outcome on that loop.

## Decision

Five rules govern module shape and pre-merge test admission across the repository:

1. **The interface is the test surface.** Tests execute through a module's interface (function call, HTTP contract, SSR/DOM render, or real browser render). New `fs.readFileSync` / `.read_text()` source-code greps of app logic or JSX wiring, and per-migration historical `.sql` text tests, are rejected. Repo-wide static guards are reserved for security, reach, design-system ratchets, retired-symbol cleanup, and migration directory integrity (`backend/tests/test_secret_safety.py`, `backend/tests/test_retired_remnants.py`, `backend/tests/test_migrations_integrity.py`, `frontend/scripts/ui-drift-guard.mjs`, `frontend/scripts/reach-guard.mjs`).
   - **Enforced in CI (2026-12-13):** `sourceGrepTestFiles` in `frontend/scripts/ui-drift-guard.mjs` ratchets `frontend/tests/` so zero new `readFileSync` source-grep test files can merge.
   - **CSS-safe rendering (2026-12-13; amended 2026-12-19):** `frontend/tests/css-noop-loader.mjs` is preloaded by `npm test`, stubbing `.css` imports across **both** the ESM seam (`registerHooks` / `register`) and the CommonJS seam (`createRequire(import.meta.url).extensions[".css"]`) so any React or TypeScript module can be imported and rendered directly across Node 20–24 without splitting files or falling back to source greps. Verified at both seams by `frontend/tests/css-noop-loader.test.mjs`. Golden examples: `frontend/tests/account-delete.test.tsx` and `frontend/tests/cv-replace-door.test.tsx`.
   - **Pure domain rules stay in pure modules (2026-12-19):** deterministic mapping and routing helpers (such as `sectionOf` in `frontend/components/cv/mobile/mobile-cv-model.ts` and `initialDirectionStepIndex` in `frontend/lib/career-target.ts`) live in pure domain modules rather than `"use client"` UI shells, keeping test locality high and bundle budgets enforceable via `frontend/scripts/lighthouse-runner.mjs` (`specs/ARCHITECTURE_FRONTEND_CI_AND_PERF_RUNNER.md`).
2. **Core-loop checks never silently skip in CI.** Every step of the loop (CV upload/parse → List Reading / Match Verdict → Job Document tailor → CV Artifact PDF/DOCX download → Apply Transport → Coin balance / Settlement) runs deterministically in CI. The Chromium CV PDF golden suite runs in a dedicated parallel job in `.github/workflows/backend-ci.yml` with `REQUIRE_CHROMIUM=1`, failing loudly if Chromium is unavailable.
3. **Depth over arbitrary line caps.** Keep files concise to avoid bloat, but there is no hard 300-line file cap (or 200-line hard cap on `CLAUDE.md`). Never slice a cohesive module into shallow pass-through hooks or helper files just to meet a line count or mock an internal function; deepen the module so callers and tests cross the same seam.
4. **Non-product tooling stays out of core CI.** Local marketing, Substack, and carousel script tests live under `scripts/tests/` and do not block `backend-ci.yml` or `frontend-ci.yml`.
5. **One shared test adapter per external seam (forward migration).** New backend tests that touch Supabase use `backend/tests/supabase_fake.py` (`InMemorySupabase`) rather than hand-rolling private `_FakeSupabase` / `_Db` / `_Query` builders. Whenever an existing backend test file with a bespoke Supabase stub is touched for any reason, migrate it onto `backend/tests/supabase_fake.py` in the same commit.

## Consequences

- Deleting 121 historical SQL text and pure frontend source-grep test files removed ~8,500 lines of refactor tax without reducing behavioural coverage.
- `backend/app/services/cv_pdf_html.py` exposes pure document assembly (`build_pdf_document`) separated from its Chromium print adapter so assembly runs unconditionally in fast pytest while full PDF extraction runs in parallel in CI.
- Deepening high-churn frontend seams (HTTP Transport, Market Read-Order, Pre-flight Order) replaces regex diff-mirrors with fast, deterministic tests at each module's interface.
