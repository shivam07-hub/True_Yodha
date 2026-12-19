# CV Resilience, Schema Evolution & Performance Runner

**Architecture spec #78 · Written 2026-12-19 · Builds on [CONTEXT.md](../CONTEXT.md) (§CV Version, §Job Document, §CV Structured Contract, §Durable Answer, §CV Artifact), [ADR-0011](../docs/adr/0011-loading-model.md), [ADR-0020](../docs/adr/0020-cv-artifact-wysiwyg-contract.md), [ADR-0025](../docs/adr/0025-one-document-per-job.md), [ADR-0028](../docs/adr/0028-interface-testing-and-module-depth.md), [ARCHITECTURE_CV_TIER_A.md](ARCHITECTURE_CV_TIER_A.md), [ARCHITECTURE_CV_SCREENS.md](ARCHITECTURE_CV_SCREENS.md), and [ARCHITECTURE_FRONTEND_CI_AND_PERF_RUNNER.md](ARCHITECTURE_FRONTEND_CI_AND_PERF_RUNNER.md) (#77).**

> **Why this spec exists:** On `2026-12-18`, a returning user (`cv_versions.id = 5`, uploaded April 2026 with intact 4,763-char `body_text` and contact-only `cv_structured`) clicked **Tailor CV** and got trapped forever on `<CVWorkstationSkeleton />` while his browser fired 100+ `200 OK` polls of `GET /cv/versions`. Twelve other prod baselines (13/546 total: 4 contact-only legacy rows, 4 `{}` rows, 5 all-empty 7-key shells) sat in the same broken state with zero Notices firing.
>
> Commit `1de63350` shipped the immediate rescue (Forward Pass `cv_structured` self-heal, parser/worker empty-shell rejection, 45s bounded polling, honest preparing/stalled UI, and `POST /v1/telemetry/cv-interface-issue` Notices). **This spec fixes the underlying architectural seams and frontend performance gates so future CV enhancements (new sections, screens `S4`, mobile Tailor, editor upgrades) cannot re-introduce silent stalls, empty-shell writes, schema-drift 500s, or `/cv` bundle/CWV regressions.**

> **VERIFY IN CODE before building each slice.** Line references below are verified at `cf0c33e0` (`2026-12-19`, after Spec #77 `C1–C4` landed on `main`). One slice = one commit on `main`, all six gates in `CLAUDE.md` green, `git add` only your own files (never `-A`), and update both `BACKLOG.md` row **L3** and §4 below in the same commit.

---

## 1 · Live Risk Audit — What Still Breaks When We Enhance the CV

Verified directly against the codebase on `2026-12-19`:

| # | Live Defect / Risk | Exact Location | What Happens on the Next CV Enhancement |
|---|---|---|---|
| **1** | **Write seam checks keys, not content — and 500s on older clients when a new section ships** | `backend/app/repositories/cv.py:988-1012` (`_reject_partial_structured`), `:706-747` (`update_job_draft`), `:827-889` (`update_master`) | (a) An all-empty 8-key shell (`has_content == False`) **passes** `_reject_partial_structured` and overwrites a real CV + wipes `body_text` via `render_baseline_text` / `render_deterministic`. (b) Adding a 9th section to `CONTRACT_KEYS` (e.g. `publications`, `volunteering`) makes `PATCH /cv/versions/{id}/job-draft` (which accepts raw `dict[str, Any]`) return **HTTP 500** for any open browser tab or older cached payload missing the new key. |
| **2** | **Contract & `has_content` rules duplicated across 3+ modules** | `backend/app/services/cv_structured_shape.py:30-79`, `backend/app/routers/cv/structured.py:47-56`, `frontend/lib/cv/durable-answer.ts:9-20`, `frontend/lib/cv/download-master.ts:60-67`, `frontend/components/cv/builder/cv-tab-view.tsx:90` | `download-master.ts` hand-rolled its own third copy of `hasCvContent` and **omitted `certs` and `.trim()`**; `cv-tab-view.tsx:90` still tests raw truthiness (`tailoredStructured ? ...`) instead of `hasCvContent(...)`, so an empty tailored shell paints a blank sheet. Adding a new CV section requires remembering 8+ manual edits with no cross-language contract sync test. |
| **3** | **Layout-wait timer, retry state, and stall telemetry copy-pasted across 4 frontend files** | `frontend/lib/hooks/use-cv-playground.ts:195-282`, `frontend/components/onboarding/first-run-cv-pane.tsx:155-225`, `frontend/app/(authed)/cv/page.tsx:148-196`, `frontend/app/(authed)/cv/export/page.tsx:38-67` | Every new CV view, drawer, or mobile entry point (e.g., mobile Tailor with Mentor, Quality Score `S4`) has to re-implement the 45s wait timer, bounded poll callback, and deduplicated `emitCvInterfaceIssue` effect — or silently regress back to an infinite skeleton. |
| **4** | **`/cv` is the heaviest route in Myro (`433.2 kB` gz JS, 43 chunks) with eager static imports** | `frontend/app/(authed)/cv/page.tsx` (973 lines, statically imports `LibraryView` 264L, `MasterWorkspace` 316L, `PlaygroundView` 616L → `TailorWeave` 517L) | Measured via `lighthouse-runner.mjs` (`measureNextBundle`): `/cv` is `433.2 kB` gz JS / `39.0 kB` gz CSS (`43` chunks) — **62 kB heavier than `/market`** and only **46.8 kB under Spec #77's `480 kB` CI ceiling**. The next CV enhancement risks blowing the JS budget, regressing mobile LCP/TBT, and delaying recovery UI hydration on weak India mobile networks. |
| **5** | **No automated Lighthouse / runtime gate for degraded-CV readiness or polling ceilings** | `frontend/scripts/lighthouse-runner.mjs` & `frontend/perf-budgets.json` (Spec #77) | Bundle size and happy-path CWV alone do not catch a future loading refactor (like `f00bf6fd`) that puts a silent skeleton back in front of an empty `cv_structured` or re-introduces an unbounded 2.5s poll loop. |

---

## 2 · Architectural Deepening Design (`/improve-codebase-architecture`)

All architectural terms below follow the shared glossary (`Module`, `Interface`, `Implementation`, `Depth`, `Seam`, `Adapter`, `Leverage`, `Locality`) and `CONTEXT.md` domain vocabulary (`CV Version`, `Job Document`, `CV Structured Contract`, `Durable Answer`, `CV Artifact`, `Forward Pass`).

### D1 · Schema-Evolution-Safe CV Structured Contract Seam

- **Modules:**
  - `backend/app/services/cv_structured_shape.py` (single contract authority)
  - `backend/app/repositories/cv.py` (`CVVersionsRepository` write seam)
  - `backend/app/routers/cv/structured.py` (`CVStructuredResponse`)
  - `frontend/lib/cv/durable-answer.ts` (`hasCvContent`, `normalizeCvStructured`)
  - `frontend/lib/cv/download-master.ts` & `frontend/components/cv/builder/cv-tab-view.tsx` (callers)
  - `backend/tests/test_cv_structured_contract.py` (cross-language sync guard)
- **Problem:** The **CV Structured Contract** write **seam** (`CVVersionsRepository._reject_partial_structured`) currently enforces the wrong invariant in both directions:
  1. It blocks **forward-compatible schema evolution**: adding an optional section key (such as `achievements`, `publications`, or `volunteering`) causes 500s on any in-flight client sending the prior schema through `PATCH /cv/versions/{id}/job-draft`.
  2. It allows **destructive empty-content overwrites**: a full-key dict where every content section is empty (`has_content(payload) == False`) sails through `update_structured`, `update_master`, `update_job_draft`, and derivative `create`, wiping out both `cv_structured` and `body_text`.
  Meanwhile, frontend callers bypass `hasCvContent` (`cv-tab-view.tsx`) or re-implement it inconsistently (`download-master.ts`).
- **Solution (deepen the single contract seam):**
  1. **Add `prepare_structured_for_write(raw, *, allow_empty: bool, seam: str)` in `cv_structured_shape.py`:**
     - **Unknown/empty input:** When `allow_empty=True` (only `baseline_upload` initial creation before `cv_structured_enrich` runs), `{}` or `None` returns `{}` (legal "not formatted yet" state).
     - **Reject partial/corrupt non-empty writes:** If a dict contains only `contact` (or fails `has_content(normalized)`), raise a typed `EmptyCVContentError` (`HTTP 422` at HTTP write routes, or explicit rejection + `metric cv.empty_structured_blocked seam=<seam>` in workers) when `allow_empty=False`. No write may replace a populated `CV Version` or `Job Document` with an empty shell.
     - **Normalize newly-added optional keys on write:** Instead of 500-ing when an older client omits an additive optional key (defined in `OPTIONAL_ADDITIVE_KEYS`, e.g., `achievements`), fill the missing optional key's empty default via `normalize_structured` **while still rejecting corrupted single-key payloads** (anything missing core required keys or failing `has_content`).
     - **Preserve unknown future keys during rollouts (no silent stripping):** Carry through unknown keys only in explicit forward-migration windows if needed, or enforce that backend deploys always precede frontend writers.
  2. **Route all 4 repository write methods (`create`, `update_structured`, `update_master`, `update_job_draft`) through `prepare_structured_for_write`:**
     - `create(..., kind="baseline_upload")`: `allow_empty=True` (upload stores `body_text` first and enqueues `cv_structured_enrich`).
     - `create(..., kind!="baseline_upload")`, `update_structured`, `update_master`, `update_job_draft`: `allow_empty=False` — every edit, tailor, polish, or enrichment write MUST carry real content (`has_content == True`).
  3. **Delete duplicate frontend checks (Deletion Test):**
     - Remove the hand-rolled `hasContent` check in `frontend/lib/cv/download-master.ts` and delegate to `hasCvContent` from `frontend/lib/cv/durable-answer.ts`.
     - Guard `tailoredStructured` in `frontend/components/cv/builder/cv-tab-view.tsx` with `hasCvContent(tailoredVersion?.cv_structured)` so empty tailored rows never render a blank `TailoredCVPanel`.
  4. **Pin cross-language contract parity in `backend/tests/test_cv_structured_contract.py`:**
     - Assert that Python `CONTRACT_KEYS`, `_CONTENT_SECTIONS`, `CVStructuredResponse.model_fields`, `cv_section_order.SECTION_KEYS`, and TypeScript `CVStructured` / `SECTION_KEYS` / `hasCvContent` stay 100% aligned (same pattern as `test_telemetry_vocabulary.py`). Adding a new section anywhere without updating every contract member fails fast in pytest.
- **Deletion Test:** Deleting the bespoke `hasContent` logic in `download-master.ts` and the separate key-only check in `cv.py` removes duplication and concentrates every structural and content rule in `cv_structured_shape.py` (Python) and `durable-answer.ts` (TS).
- **Benefits (Locality & Leverage):** Every future CV enhancement (new section, AI rewrite, mobile editor, reservoir projection) crosses one deep write **seam** that can never lose a user's CV to an empty shell and can never 500 cached browser tabs during a rolling deploy.
- **ADR Alignment:** Strengthens `ADR-0020` (no blank artifact renders) and `ADR-0025` (one `Job Document` per job cannot be wiped by an empty patch); updates `CONTEXT.md` §CV Structured Contract from "seven keys" to the single `CONTRACT_KEYS` definition.

---

### D2 · Single Deep CV Layout-Readiness & Stall-Telemetry Module

- **Modules:**
  - `frontend/lib/cv/layout-readiness.ts` (new pure state-machine **module**, replacing scattered timer/telemetry logic; absorbs `durable-answer.ts` readiness helpers)
  - `frontend/lib/hooks/use-cv-layout-readiness.ts` (thin React **adapter** over the pure module)
  - Callers simplified: `use-cv-playground.ts`, `cv/page.tsx`, `cv/export/page.tsx`, `first-run-cv-pane.tsx`
  - `frontend/components/cv/cv-layout-gate.tsx` (single surface **seam** pairing readiness state with `<CvStructuredRecovery>` / `<CvLayoutStatusBanner>`)
- **Problem:** Commit `1de63350` had to duplicate the same ~60-line wait-timer + `waitStartRef` + `reportedIssueRef` + `emitCvInterfaceIssue` state machine across four separate files (`use-cv-playground.ts`, `first-run-cv-pane.tsx`, `cv/page.tsx`, `cv/export/page.tsx`). That is **shallow** architecture with low **locality**: the next CV surface we add (e.g., mobile Tailor with Mentor, CV Quality `S4` drawer, or a new onboarding review step) will miss one of the four invariants (bounded poll, 45s stall transition, Upload-fresh-CV escape door, or single-shot Notice telemetry).
- **Solution:**
  1. **Deep headless module (`frontend/lib/cv/layout-readiness.ts`):**
     - Owns the pure state machine (`"none" | "ready" | "preparing" | "stalled" | "error"`), bounded polling (`nextLayoutPollInterval`), timeout computation, and idempotent stall-report key deduplication (`shouldEmitCvIssue(seenKeys, snapshot) → CVInterfaceIssuePayload | null`).
     - Zero React or DOM dependencies — every transition (`0 baselines → none`, `contact-only → preparing → stalled at 45s`, `retry resets timer`, `new baselineId resets timer`, `versionsError → error`, `single-shot telemetry per (surface, reason, baselineId, jobId)`) is unit-tested directly through its **interface** in Node (`ADR-0028`).
  2. **Thin hook adapter (`useCvLayoutReadiness({ token, surface, versions, isLoading, isFetching, isError, jobId, onRefetch })`):**
     - Single hook consumed by `useCVPlayground`, `FirstRunCvPane`, and `/cv/export`.
     - Automatically fires `emitCvInterfaceIssue` once on `stalled` or `error`, manages the `setTimeout` cleanly with pure render state, and returns `{ state, refetchInterval, isRetrying, retry }`.
  3. **Single UI seam (`<CvLayoutGate>`):**
     - Follows `ADR-0011` (Truth over comfort + Section-readiness, never a silent skeleton): any CV surface wraps its structured-CV body in `<CvLayoutGate mode="full" | "banner" ...>`, guaranteeing that `preparing` renders honest formatting status, `stalled` / `error` renders **Upload fresh CV** + **Try loading again** + back link, and **no caller can ever accidentally show `<CVWorkstationSkeleton />` for a missing `cv_structured`**.
- **Deletion Test:** Deleting the duplicated refs, timeout `useEffect`s, and `emitCvInterfaceIssue` `useEffect`s from `use-cv-playground.ts`, `cv/page.tsx`, `cv/export/page.tsx`, and `first-run-cv-pane.tsx` eliminates ~180 lines of duplicated state plumbing and concentrates all CV wait/recovery/alert behaviour in one testable module.
- **Benefits (Locality & Leverage):** One fix or threshold change updates every CV surface simultaneously. Adding a new CV surface takes 5 lines at one **seam**, with automatic Notice alerting and zero silent skeleton regressions.
- **ADR Alignment:** Directly implements `ADR-0011`'s `SectionGate` / headless-engine precedent (`field-motion.ts`, `createTaxonomy`) and `ADR-0028` Rule 1 & Rule 3.

---

### D3 · Forward-Pass Upgrade Contract for Future CV Enhancements

- **Modules:** `backend/app/services/forward_pass.py`, `backend/app/services/xp_policy.py`, `backend/app/notice/fingerprint.py`, `specs/ARCHITECTURE_CV_*.md`
- **Problem:** Whenever a CV enhancement ships after existing users have already uploaded CVs, there is a recurring trap: the new feature reads a field or enrichment that legacy rows do not have, and either (a) silently degrades to a permanent loading state, or (b) tempts someone into writing a risky bulk DB backfill against the shared prod database.
- **Solution — Mandatory 5-Point Contract for Every Future CV Enhancement Spec:**
  Any PR or spec adding a new CV section, score, or derived CV artifact MUST satisfy all five gates before merge:
  1. **Additive, normalized read shape:** New keys default cleanly in `cv_structured_shape.normalize_structured()` and optional TS fields; zero 500s on rows written before the deploy.
  2. **Non-blocking Durable Answer:** A missing new field NEVER blocks rendering existing CV content or shows an infinite skeleton (`ADR-0011` + `CONTEXT.md` §Durable Answer).
  3. **Claim-gated Forward Pass (when re-derivation is needed):** Register an idempotent pass in `forward_pass.PASSES` invoked on a high-reach path (`GET /cv/versions` or `GET /home/bootstrap`), with **0 DB/Redis ops on already-upgraded rows** (fast-path check on the in-memory row), a Redis cooldown claim, and `LANE_FAST` enqueue for user-visible heals (`LANE_BULK` for background-only enrichments).
  4. **Explicit AI pricing & Notice wiring:** Any new route/pass that reaches an LLM registers its `AI_PRICES` exemption (`_FORWARD`) in `xp_policy.py` and emits a structured `Notice` sighting (`work_lane` or `upload_guarantee`) on permanent failure — never silent `200 OK` failure.
  5. **Degraded-fixture test:** Include at least one backend test and one frontend render test using a **legacy/minimal CV row** (e.g., 7-key pre-`achievements` row and contact-only baseline) to prove zero crash and honest recovery.

---

### D4 · View-Boundary Code Splitting on `/cv`

- **Modules:** `frontend/app/(authed)/cv/page.tsx`, `frontend/components/cv/builder/playground-view.tsx`, `frontend/components/cv/builder/master-workspace.tsx`, `frontend/components/cv/builder/tailor-weave.tsx`
- **Problem:** `app/(authed)/cv/page.tsx` statically imports `LibraryView`, `MasterWorkspace`, and `PlaygroundView` (which statically imports `TailorWeave`, `GapSession`, `CVExportView`, and all diagnosis screens). A user landing on `/cv` (Main CV) downloads the entire Tailor + Master Editor + Weave JS graph (`432.3 kB` gz JS) before React can even hydrate the recovery banner or Main CV sheet.
- **Solution:**
  - Dynamically import `MasterWorkspace` (loaded only when `view === "master-edit"`) and `PlaygroundView` (loaded only when `view === "playground" && isDesktop && !!cvData`) via `next/dynamic` with matching co-located skeletons (`CVWorkstationSkeleton`), and dynamically import modal-only flows (`TailorWeave`, `GapSession`) inside `PlaygroundView` so they load on click rather than route entry.
  - Keep `LibraryView`, `CvLayoutGate`, and `CvStructuredRecovery` statically in the base `/cv` chunk so healthy Main CV views and degraded-CV recovery UI paint immediately with minimum JS parse time.
- **Benefits (Leverage & Performance):** Reclaims ~80–110 kB gz JS on `/cv` initial paint, creating durable headroom for upcoming CV enhancements (`S4` Quality Score, mobile Tailor) while improving mobile LCP and TBT on India 4G networks.

---

## 3 · Performance & Lighthouse Runner Specification (`/performance-lighthouse-runner` — `D5`)

This section extends Spec #77 ([ARCHITECTURE_FRONTEND_CI_AND_PERF_RUNNER.md](ARCHITECTURE_FRONTEND_CI_AND_PERF_RUNNER.md)) — reusing its single runner module (`frontend/scripts/lighthouse-runner.mjs`) and budget file (`frontend/perf-budgets.json`) rather than creating a second runner.

### 3.1 · CV Route Bundle Budgets (Mode 1 — Deterministic `Frontend CI` Gate)

Add `/cv/export` alongside `/cv` in `frontend/perf-budgets.json` and ratchet `/cv` down immediately after `D4` lands:

| Route | Measured Baseline (`2026-12-19`, `measureNextBundle`) | Current Ceiling (Spec #77) | Post-`D4` Ratchet Ceiling | Rationale |
|---|---:|---:|---:|---|
| `/cv` | `433.2 kB` JS · `39.0 kB` CSS (`43` chunks) | `480 kB` JS · `52 kB` CSS | **`360 kB` JS · `45 kB` CSS** | Splitting `MasterWorkspace`, `PlaygroundView`, and `TailorWeave` keeps Main CV & recovery UI fast as `S4` + mobile Tailor land. |
| `/cv/export` | `242.1 kB` JS · `7.4 kB` CSS (`20` chunks) | *(not yet budgeted)* | **`275 kB` JS · `15 kB` CSS** | High-intent download surface must stay lean and never pull editor/weave bundles. |

Any CV enhancement PR that pulls a heavy modal, parser, or chart library into the base `/cv` or `/cv/export` chunk fails `npm run check:perf-budget` automatically in `Frontend CI`.

### 3.2 · Lighthouse CWV & Category Thresholds for CV Surfaces (Mode 2 — Pre-Release & On-Demand Runner)

Executed via `npm run perf:lighthouse -- --profile cv` against local (`http://localhost:3000`) or production (`https://www.himyro.com`) using the QA account session (never real user data):

| Surface | Preset | Performance | Accessibility | Best Practices | LCP | CLS | TBT |
|---|---|---:|---:|---:|---:|---:|---:|
| `/cv` (Main CV) | Mobile (`375px`, 4G throttle) | `≥ 0.80` | `≥ 0.95` | `≥ 0.95` | `≤ 2500ms` | `≤ 0.10` | `≤ 200ms` |
| `/cv` (Main CV) | Desktop (`1280px`) | `≥ 0.90` | `≥ 0.95` | `≥ 0.95` | `≤ 1800ms` | `≤ 0.05` | `≤ 150ms` |
| `/cv?jobId=<qa_job>` (Tailor) | Desktop (`1280px`) | `≥ 0.85` | `≥ 0.95` | `≥ 0.95` | `≤ 2200ms` | `≤ 0.10` | `≤ 200ms` |
| `/cv/export?jobId=<qa_job>` | Mobile & Desktop | `≥ 0.85` | `≥ 0.95` | `≥ 0.95` | `≤ 2200ms` | `≤ 0.05` | `≤ 150ms` |

### 3.3 · Degraded-CV Readiness & Polling-Ceiling Audit (`--profile cv-resilience`)

Standard Lighthouse audits only the happy path. Add a deterministic `--profile cv-resilience` check to `frontend/scripts/lighthouse-runner.mjs` (backed by a pure evaluator `evaluateCvResilienceRun` tested in `frontend/tests/perf-budget.test.mjs`) that runs headless Chrome with a mocked `GET /cv/versions` response returning a contact-only baseline (`{"contact": {"name": "QA"}}`, intact `body_text`):

| Assertion | Budget / Invariant | Defect Prevented |
|---|---|---|
| **Zero silent skeleton trap** | Within `≤ 1500ms` of navigation to `/cv?jobId=R-TEST` and `/cv?edit=1`, visible `[role="status"]` ("Preparing your CV…") + **Upload a fresh CV instead** control are rendered; `<CVWorkstationSkeleton />` is absent. | Regression of `f00bf6fd` infinite shimmer trap. |
| **Bounded polling ceiling** | Over a simulated `60s` window (or accelerated clock), `GET /cv/versions` requests stay strictly `≤ 20` (`ceil(45000 / 2500) + 2`), then stop completely (`0` requests in the final 10s). | Infinite 2.5s polling loop draining backend bulkhead & mobile battery. |
| **Stalled recovery door** | After timeout (`45s`), `[role="alert"]` appears with clickable **Upload fresh CV** and **Try loading again** shadcn `<Button>` controls (`a11y` focusable, 44px touch target on 375px). | User dead-end when worker or LLM fails. |
| **Exact-once operator telemetry** | Exactly `1` `POST /v1/telemetry/cv-interface-issue` fires with `{ surface, reason: "layout_timeout" }` — never `0` (blind spot) and never `N` (alert storm). | Silent production failures with `200 OK`. |
| **Layout stability across recovery** | `CLS ≤ 0.10` across `preparing → ready` (when mock upgrades to full `cv_structured`) and `preparing → stalled`. | Jarring relayout / jumping CTA buttons. |

### 3.4 · `frontend/perf-budgets.json` Schema Extension

Matches the existing `bundleBudgets` / `lighthouse` schema shipped by Spec #77:

```json
{
  "bundleBudgets": {
    "/cv": { "maxJsKb": 360, "maxCssKb": 45 },
    "/cv/export": { "maxJsKb": 275, "maxCssKb": 15 }
  },
  "cvResilience": {
    "maxVersionPolls": 20,
    "maxPreparingPaintMs": 1500,
    "layoutTimeoutMs": 45000,
    "expectedTelemetryCount": 1,
    "maxTransitionCls": 0.1
  }
}
```

---

## 4 · Ordered Implementation Slices & Done Criteria

Each slice is independently shippable, tested strictly through module interfaces (`ADR-0028`, zero `fs.readFileSync` source greps), and follows the six gates in `CLAUDE.md`.

| Slice | Scope | Key Verification (Interface Tests + Live Proof) | Status |
|---|---|---|---|
| **R-CV1 · Contract Write Seam & Sync Guard (`D1`)** | Add `prepare_structured_for_write` in `cv_structured_shape.py`; enforce non-empty writes (`allow_empty=False`) + optional-key normalization across `create`, `update_structured`, `update_master`, `update_job_draft`; delete duplicate `hasContent` in `download-master.ts`; guard `cv-tab-view.tsx` with `hasCvContent`; add cross-language contract parity test in `backend/tests/test_cv_structured_contract.py`. | Pytest proves: empty 8-key shell blocked on master/job-draft/enrich writes; 7-key older client payload missing optional `achievements` normalizes cleanly instead of 500ing; Python ↔ TS contract keys/sections match 1:1. | **Built 2026-12-19.** `prepare_structured_for_write` + `StructuredWriteRejected` (`partial` → 500, `empty_content` → 409 "still being formatted", `metric cv.empty_structured_blocked`); `OPTIONAL_ADDITIVE_DEFAULTS` fills `achievements` for older writers; only a new `baseline_upload` may store `{}`. Measured before: 12 `deterministic` job documents on prod had empty content (last 2026-11-17), seeded from baselines whose layout never arrived. One contract file, `frontend/lib/cv/structured-contract.json`, read by `test_cv_structured_contract.py` and `cv-structured-contract.test.ts`; `hasCvContent` iterates `CV_CONTENT_SECTIONS`; `download-master.ts`'s private copy (which ignored `certs`) deleted; `cv-tab-view.tsx` no longer paints an empty tailored row. |
| **R-CV2 · Deep Layout-Readiness Module & `<CvLayoutGate>` (`D2`)** | Extract headless `frontend/lib/cv/layout-readiness.ts` + thin `useCvLayoutReadiness` hook + `<CvLayoutGate>` component; delete duplicated wait-timer & telemetry effects from `use-cv-playground.ts`, `cv/page.tsx`, `cv/export/page.tsx`, and `first-run-cv-pane.tsx`. | Node interface tests cover all 5 states, bounded polling, baseline change reset, retry reset, and exact-once telemetry payload generation; existing `cv-layout-recovery.test.tsx` + `first-run-cv-pane.test.tsx` stay green. | **Built 2026-12-19.** Pure `lib/cv/layout-readiness.ts` (`layoutState` with `error`, per-surface `isRenderable` so a job's own paper counts, `nextLayoutPollInterval`, `layoutIssue` report + dedupe key) and one adapter, `lib/hooks/use-cv-versions-read.ts`, which owns `GET /cv/versions`, the 45s window, retry and the single stall report. `useCVPlayground` (now takes `surface`), `/cv`, `/cv/export` and onboarding read through it; ~150 lines of copied timers and telemetry effects deleted. **`<CvLayoutGate>` not built:** with one rendering adapter (`CvStructuredRecovery` / `CvLayoutStatusBanner`) it would be a hypothetical seam, so callers pass `layout.timedOut` to the existing components. Tests: `cv-layout-readiness.test.ts`. |
| **R-CV3 · `/cv` View Splitting & Budget Ratchet (`D4` + `D5.1`)** | Convert `MasterWorkspace`, `PlaygroundView`, `TailorWeave`, and `GapSession` to `next/dynamic` boundaries; add `/cv/export` to `frontend/perf-budgets.json` and ratchet `/cv` ceiling down to `≤ 360 kB` gz JS / `≤ 45 kB` gz CSS once measured. | `npm run build && npm run check:perf-budget && npm run check:ui-drift && npm run check:reach` green; desktop + 375px screenshots of `/cv`, `/cv?jobId=...`, `/cv?edit=1`. | **Built 2026-12-19.** Split `PlaygroundView` and `MasterWorkspace` on `/cv` (with `CVWorkstationSkeleton` fallback), `GapSession` and `TailorWeave` inside `PlaygroundView`, and `ReservoirProfile`, `MemoryPanel`, and `MobileCVHub` inside `LibraryView` via `next/dynamic`. Measured `/cv` initial transfer dropped **`433.4 kB → 346.4 kB` gz JS (`-87.0 kB`)** and **`39.0 kB → 29.3 kB` gz CSS (`-9.7 kB`, `43 → 37` chunks)**; locked `/cv` at `360 kB` JS / `40 kB` CSS and added `/cv/export` (`242.9 kB` JS / `7.4 kB` CSS) at `275 kB` JS / `15 kB` CSS in `frontend/perf-budgets.json`. |
| **R-CV4 · CV Lighthouse & Degraded-CV Readiness Profile (`D5.2–D5.3`)** | Extend `frontend/scripts/lighthouse-runner.mjs` & `frontend/perf-budgets.json` with `--profile cv` and `--profile cv-resilience` plus pure `evaluateCvResilienceRun` unit tests in `frontend/tests/perf-budget.test.mjs`. | Unit tests prove poll-ceiling, skeleton-absence, single-telemetry, and CLS breach detection; 1 live QA run of `--profile cv` and `--profile cv-resilience` logged. | **Built 2026-12-19.** Added `cvLighthouse` (4 mobile/desktop CV surfaces) and `cvResilience` budgets to `frontend/perf-budgets.json`; added `resolveProfileRuns`, `evaluateCvResilienceRun`, `--profile cv`, and headless Playwright `--profile cv-resilience` (accelerated clock probing `role="status"`, absence of `data-testid="cv-workstation-skeleton"`, `<= 20` bounded polls, `0` post-timeout tail polls, `role="alert"` + Upload/Retry CTAs, exact-once `cv-interface-issue` beacon, and `CLS <= 0.10`) in `frontend/scripts/lighthouse-runner.mjs`, covered by `frontend/tests/perf-budget.test.mjs`; also switched `cv-structured-contract.test.ts` to direct JSON import (`sourceGrepTestFiles` `47 → 46`). |
| **R-CV5 · Forward-Pass Enhancement Checklist (`D3`)** | Add the 5-point CV Enhancement Contract check to `backend/tests/test_forward_pass.py` (verifying every `cv_*` pass is claim-gated, has an `AI_PRICES` row, and fails soft with a structured metric). | Pytest verifies all registered `forward_pass.PASSES` obey fail-soft + pricing invariants. | **Built 2026-12-19.** Parametrized tests in `backend/tests/test_forward_pass.py` enforce across every registered `(name, run)` in `forward_pass.PASSES` (`stray_skills`, `cv_source`, `cv_structured`): (1) `debounce.claim` gates before any `get_supabase_admin()` call; (2) DB exceptions fail soft (`return False`) and log `metric forward_pass.failed pass=<name>`; (3) legacy 7-key pre-`achievements` baselines normalized on read pay 0 Redis and 0 DB ops; (4) `GET /cv/versions` and `GET /cv/structured` stay registered under `AI_PRICES["forward_pass_reads"]` (`_FORWARD`) and both `cv_layout_missing` / `cv_interface_stalled` Notice fingerprints remain active. |

---

## 5 · How We Know It Worked

1. **Zero silent CV stalls in production:** Any future empty/missing `cv_structured` self-heals on arrival via `forward_pass.enrich_missing_structured`, never shows an infinite skeleton, and opens `upload_guarantee:cv_interface_stalled` in your Notice digest if formatting ever stalls past 45s.
2. **Zero schema-evolution 500s or empty overwrites:** Adding the next CV section (e.g. `publications` or `S4` fields) cannot 500 open tabs or let an empty shell overwrite a real CV — enforced at one write seam and verified by one cross-language contract test.
3. **Zero `/cv` performance regression:** `Frontend CI` (`check:perf-budget`) locks `/cv` at `≤ 360 kB` gz JS and `/cv/export` at `≤ 275 kB` gz JS, while `perf:lighthouse -- --profile cv-resilience` verifies CWV, zero silent skeletons, and `≤ 20` polls before every major CV enhancement release.
