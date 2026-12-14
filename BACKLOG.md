# MYRO — Active Backlog (Click-Click-Click Loop · Reliability · Revenue)

> **Closure Rule (Shivam, 2026-12-13):** Keep this file short and honest — **never
> close a UI/UX loop item without real screenshots (desktop + 375px phone) proving
> the click-click-click flow works**, and **never close a reliability item without
> measured DB/latency proof**. Shipped history stays in [ARCHIVE.md](ARCHIVE.md)
> (full pre-prune snapshot: `git show d68423b8:BACKLOG.md`).
> Cockpit: [CLAUDE.md](CLAUDE.md) · Revenue & Backlog Operator: [marketing/REVENUE_AGENT.md](marketing/REVENUE_AGENT.md).

---

## LIVE BASELINE (verified 2026-12-13)

- **Corpus & product live on `main`:** 64,990 live verified MNC jobs · 271 companies · One Home (`/market`) + Title Scan & Fusion Pile (`#75` T0–T5) · CV Tailor + Mentor (`#58`, `#62`) · Prep Room (`#67`) · `/ghost-index` · `/hiring` · `/mcp/open` · `GET /partner/v1/roles` · Android TWA `S1–S8`.
- **Funnel & revenue today:** 1,160 real users (58 in 30d) · **₹198 verified revenue ever** (2 payments) · **0** B2B contracts · **0** Play Store installs.

---

## 1 · CLICK-CLICK-CLICK USER LOOP (Small Frontend & UI/UX — Owned by Intern via `intern/<topic>` PRs)

Every step from landing to apply/upskill must be one clean click with zero dead ends and clean visual craft. Per [CLAUDE.md](CLAUDE.md), the intern works on `intern/<topic>` branches and opens PRs (never pushes `main`, never runs DB migrations).

| # | Owner | Loop Step | What Is Still Open | Proof Needed to Close |
|---|---|---|---|---|
| **L1** | **Intern** (real-phone QA w/ Shivam) | **Upload & Front Door** (`#57`, `U1–U3`) | Shipped 2026-12-13: mobile top-nav `Live Job Data` icon, single-row horizontal role chips pulling CV dropzone above 812px fold, `"1 job"` grammar & small live-check count suppression, `/hiring` `Sign in →` + 1-click role chips + clean `refresh_sector_panel()` skill hygiene. Still open: real-phone upload progress/retry (`U1`), hard/scanned PDFs (`U2`), onboarding phone taps (`U3`). | Desktop + 375px + real-phone screenshots showing upload → skills → first target/job with zero hangs. |
| **L2** | **Intern** | **Find the Job (`/market`)** (`#73`, `#75`, `FD3`) | Verified live 2026-12-13 (desktop + 375px screenshots): `/market` first card at **301px** desktop (was 425px, target ≤365px) & ≤395px mobile (was 549px, target ≤406px); `Saved` 375px 2×2 buttons zero overlap/clip; `VirtualFeed` container height fixed so market rail never bleeds behind Saved/Note; `FD3` cache invalidation live; `#75` Title Filter & infinite scroll verified live; right rail shows `67,873 Live tracked openings`; phone summary row wraps on 375px (`#364`: `Run Myro Search` on its own line, first card **386px** ≤406px). **Open for Intern:** `#73 (2)` Internship pile personalization + any small `/market` UI polish. | Internship pile personalized by skills/direction + desktop & 375px screenshots. |
| **L3** | **Intern** | **CV Builder & Tailor** (`#58`, `#62`, `T1–T3`, `FD2`, `FD5`) | Verified live 2026-12-13 & 2026-12-14 (desktop + 375px screenshots): Education Story bullets end-to-end (`Grade / CGPA / %` + `＋ Add achievement / activity` live in `/cv?edit=1`, parser, PDF/DOCX/compose), Summary & Skills optional, compact CV header, mobile `/cv` zero bottom-nav occlusion, desktop `Replace Main CV` (`#363`), and 2026-12-14 Tailor with Mentor unified overhaul (one shared modal shell/backdrop/header across `GapSession` & `TailorWeave` with zero double-modal flash or premature `WeaveLoom` before interview, verbatim JD excerpts + in-modal highlighted full-JD viewer on both steps, Grammarly red/green inline word diff across `GapSession`/`WeaveRoleCard`/`WeaveExtrasCard`/`BulletRewrite` with single `Edit` toggle & zero legend/tab clutter, strict ≤3-button modal footer law everywhere, backend `Recommended` pre-selected story + CV line mix on `TailorInterview` + `← Back` + save-before-tailor `Tailor CV now →`, pitch-grade JD-mirrored `cv_weave` prompt with honesty guards intact, fast-fail on daily TPD 429s + log redaction fix, deduplicated Closing Panel linking directly to Preparation Room with static non-hoverable skill pills, 1→2→3 header CTA progression `Tailor` → unified `Download CV ▾` split template menu → direct `Apply` + 1-click Copy Job ID/title replacing `ApplyModal`, and `JobPathResponse` `source_url`/`job_description` race fix). **Open for Intern:** `FD5` role-guard audit + mobile fixes queue parity. | `FD5` audit + live prod walk screenshot after Railway deploy. |
| **L4** | **Intern** (frontend) · **Shivam** (scraper `#9`) | **Apply & Give a Job** (`A1`, Jobs2Web `#9`, Myro Supported) | Verified `/recruiters` ("Give a Job" / Myro Supported) renders cleanly live 2026-12-13. Still open: (a) `A1` live Apply screenshot; (b) **5,412 live Jobs2Web links** (`myro-job-scraper#9`, scraper repo); (c) walk 1 real employer job/internship post + seeker apply end-to-end. | Screenshot of Apply opening a live company posting + 1 walked employer job/internship opening. |
| **L5** | **Intern** | **Prepare & Button Consistency** (`#67`, `#59`) | Verified 2026-12-13 & 2026-12-14 (desktop + 375px screenshots): unified platform-wide Cast & Stamped `<Button>` system (`10px` `--tm-button-radius` across all sizes, `font-semibold`, cast shadow + active stamp, solid Myro blue expanded/pressed states) across Jobs (`/market` `StageActions`, `JobDetailDrawer`, `ShareJobButton`, `ApplyCapturePrompt`), Preparation (`/preparations` Steps 1–3, `CoveragePanel`, `RehearsePanel`, `LevelRows`, `PrepRoom` + 375px rehearsal wrap), and CV (`/cv` header, `GapSession`, `TailorWeave`, `TailorInterview`, `WeaveReview`, `CvLineRewrite`, `BulletRewrite`; `rawButtonElement` `431 → 373`). **Open for Intern:** live mobile Prep walk; **Core:** `#59` golden-list digest preview & go-live. | Approved digest preview + live mobile Prep walk screenshot. |

---

## 2 · RELIABILITY & ZERO-ALERT OPS (Owned by Core / Shivam — Live DB / Latency Proof)

No Railway failure emails, no slow-read alerts, no silent scraper/DB degradation.

| # | Owner | Area | Open Issue | Proof Needed to Close |
|---|---|---|---|---|
| **R1** | **Core** | **Slow Reads & Micro DB** (`R3`, `R10`, `R13`, `#16`) | Verified 2026-12-13: `company_open_roles_page` (`228.8 ms`), `company_jobs_for_notes` (`8.9 ms`), `count_job_demand_for_skills` (`6,075 ms → 26.2 ms`, 232×), `_compute` (`indexable_companies`, `28.6 ms`), `list_internships` (`26.4 ms` exec), `/jobs/feed-state` (`1.79 ms` + `SharedFeedStateCache` onto `shared_cache`); canonical Stage A classification (`20261213170000`, `career_band_unstored` `879 → 0`, mismatch `538 → 0`) & 14-sector Company Industry (`20261213180000`/`190000`, `unknown` `616 → 0`); moved `top_companies_at` onto Tier-0 `company_scope_counts_snapshot` (`20261213200000`, **`4,007 ms → 2.73 ms`**, 1,469×) + 16 MB `work_mem` in `run_snapshot_sql_refresh`; deepened `search_live_jobs` (`2,673 ms → 211 ms`) & `search_job_companies` (`42.6 ms → 10.7 ms`, `20261213202000`) + `company_dominant_industry` RPC; locked down exposed `SECURITY DEFINER` RPCs/views/matviews (`20261213201000`) & 17 hot-table `auth_rls_initplan` policies (`20261213203000`); permanently retired batch verifier worker/health code (keeping Intent Gate on `jobs`). Remaining: paste destructive Scripts B1/B2/B3 in Supabase SQL Editor and confirm post-reset `pg_stat_statements`. | Fresh `route.latency` + post-reset `pg_stat_statements` read confirming p95 under budget and zero active error Notices. |
| **R2** | **Shivam** | **DB & Migration Cleanup** (`R14`, `#75 T5`) | Destructive SQL scripts staged for Supabase SQL Editor (~160 MB reclaimed): **(B1)** immediate drops (`live_pile` `#75 T5`, `jobs_india`, `company_skill_run_facts` 7 MB, `job_versions`, `job_postings`, `location_rule_violations`, ~30 MB unused/duplicate indexes); **(B2)** drop 4 replaced `jobs` indexes (86.9 MB: `idx_jobs_live_industry_company`, `idx_jobs_live_city_company`, `idx_jobs_job_title_trgm_all`, `idx_jobs_company_name_trgm_all`); **(B3)** retire batch-verifier tables/triggers/RPCs (36.6 MB + `match_jobs_semantic` + `pg_stat_statements_reset()`); **(B4 — gate-blocked)** `R14` Skill Floor Queue S2 (`sfq_new_since_s1 = 0`, last scrape `2026-12-07` — run only after next post-S1 scrape drains cleanly). | Verified in `pg_proc` / `pg_indexes` / `information_schema` with zero Railway errors. |
| **R3** | **Shivam** | **Scraper & Corpus Health** (`#75 T6`, `R9`) | Daily scrapes + `skill_floor` drain settle cleanly; Workday 59% null `role_family` / 33% vector share (`T6`), Jobs2Web `#9`, and employer volume-folding in `myro-job-scraper`. | Live `job_source_runs` showing daily `complete` runs and improved Workday coverage. |

---

## 3 · DISTRIBUTION & REVENUE (Owned by Shivam + Core — Play Store + Outreach)

| # | Owner | Track | Exact Action | Done When |
|---|---|---|---|---|
| **G1** | **Shivam + Core** | **Google Play Store Launch (`#61 S8–S9`)** | Built & signed 2026-12-13 (`com.himyro.app`, targetSdk 36, `startUrl: /market?shell=android`, SHA-256 `E9:55:DD:82:...` synced to `assetlinks.json`): `~/Myro-local/android/build-twa/app-release-bundle.aab` (`3.7 MB`) + `app-release-signed.apk`; Play web deletion section (`S8`) merged into `/terms#delete-account` (`/account/delete` 308 redirect, single `hello@himyro.com` email across legal/support surfaces, verified desktop + 375px 2026-12-13). Permanent keystore saved offline at `~/Myro-local/android/himyro-upload.keystore`. **Remaining:** upload `.aab` to Play Console Internal Testing (note: once Play App Signing generates Google's app-signing SHA-256, add that second fingerprint to `assetlinks.json`), test on 3 Android phones, promote to Production. | `com.himyro.app` live & installable on Google Play Store (with Play Store listing screenshot). |
| **G2** | **Shivam + Core** | **B2B Data, EdTech & University Outreach (`#76`)** | 10-message live-data outreach pack + 15-min call sheet ready in `~/Myro-local/revenue/2026-12-13_launch_pack.md` (covering **Universities ₹25k–₹1.5L**, **EdTech partners like Finlatics**, **Employers / Give a Job**, and **B2B Hiring Intelligence**). Connected via Gmail plugin + `myro-outreach-bridge` (signed-in Chrome for LinkedIn/Instagram/X/Substack/YouTube + `titan-email`). | **₹1,00,000+ collected** in paid B2B/campus/partner contracts. |
| **G3** | **Shivam + Core** | **Live Checkout & Free Distribution (`#56`, `#63`)** | Set prod `HUMAN_CHECK_REVIEWER_NAME` / `_EMAIL` + Razorpay `payment.captured` & `payment.failed` webhooks + prove **1 real ₹199 checkout**; submit `/mcp/open` ([MCP_DIRECTORY_SUBMISSION.md](marketing/MCP_DIRECTORY_SUBMISSION.md)); run weekly [marketing/AGENT.md](marketing/AGENT.md) distribution to Play Store + CV upload. | 1 verified live ₹199 checkout + `/mcp/open` submitted + weekly installs/signups/₹ scorecard. |

---

## PARKED (Out of Active Scope Until Above Moves)

Non-blocking items parked in [ARCHIVE.md](ARCHIVE.md): `#65` target pay C1–C3, `#73 H4c` role-family rail snapshot, `#74` 800-char JD length study, `#60 S5/S6`, `company_key` read-surface migration (0/278 names disagree today), Free PDFs page, legal counsel placeholders (Terms §07/§08 CIN & Grievance Officer check before high-volume consumer billing), and Myrology tiers above ₹299.
