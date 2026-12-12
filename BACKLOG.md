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

## 1 · CLICK-CLICK-CLICK USER LOOP (Must Close With Desktop + 375px Screenshots)

Every step from landing to apply/upskill must be one clean click with zero dead ends and clean visual craft.

| # | Loop Step | What Is Still Broken or Unverified | Proof Needed to Close |
|---|---|---|---|
| **L1** | **Upload & Front Door** (`#57`, `U1–U3`) | Shipped 2026-12-13: mobile top-nav `Live Job Data` icon, mobile single-row horizontal role chips pulling CV dropzone above 812px fold, `"1 job"` grammar & small live-check count suppression, `/hiring` `Sign in →` + 1-click role chips + clean `refresh_sector_panel()` skill hygiene. Still open: real-phone upload progress/retry (`U1`), hard/scanned PDFs (`U2`), onboarding phone taps (`U3`). | Desktop + 375px + real-phone screenshots showing upload → skills → first target/job with zero hangs. |
| **L2** | **Find the Job (`/market`)** (`#73`, `#75`, `FD3`) | (a) **Above-the-fold squeeze (`#73 (1)`):** 6 rows push the first job card to 441px/730px desktop & 547px/812px phone (target: ≤365px desktop, ≤406px phone); (b) **Internship pile (`#73 (2)`):** serves the same 60 internships regardless of skills/level; (c) **Saved tab bugs:** closed listings read `uncertain` (`#67`) and `Add a job → Save` leaves Saved count at 0 until reload (`FD3`); (d) **#75 live verification:** verify Title Filter chips + infinite scroll past 15 on live `/market`. | Desktop + 375px screenshots showing first card above target height, Saved count updating live, closed status accurate, and scroll loading past 15. |
| **L3** | **CV Builder & Tailor** (`#58`, `#62`, `T1–T3`, `FD2`, `FD5`) | (a) **Frontend visual overhaul:** align CV builder & core workspace visuals to Shivam's reference builder quality; (b) **Mentor drop-off (`FD2`):** 3/3 real users opened Mentor and stopped before clicking Weave; (c) **Role guard (`FD5`):** verify `rule=` rejections aren't blocking valid rewrites; (d) **Phone fixes queue:** mobile CV editor lacks the list-marker Fix button. | Screenshots of upgraded CV builder + 1-click Tailor → Weave → Take All → Download (`≤5` clicks, desktop + 375px). |
| **L4** | **Apply & Give a Job** (`A1`, Jobs2Web `#9`, Myro Supported) | (a) `A1` Apply opens company posting directly, never hangs; (b) **5,412 live Jobs2Web links** redirect to homepage (`myro-job-scraper#9`); (c) **Give a Job / Myro Supported (Spiderskills-style):** 0 live startup/internship openings — walk 1 real employer job/internship post + seeker apply end-to-end. | Screenshot of Apply opening a live company posting + 1 walked employer job/internship opening. |
| **L5** | **Prepare & Button Consistency** (`#67`, `#59`) | (a) **Blue active/expanded button standard across all pages:** standardize clicked & expanded disclosure buttons (starting with Prep room step cards / "See more") so every clicked/expanded button turns Myro blue, not just the top item; (b) Verify 1-click path from any job/saved card → `/preparations/[jobId]` (Gap Plan → Practice → Finlatics) with screenshots; (c) **#59 golden-list digest** preview & go-live; (d) closed-listing alert → 1-click jump to next matching role. | Desktop + 375px screenshots of Prep room flow + consistent blue active/expanded buttons + approved digest preview. |

---

## 2 · RELIABILITY & ZERO-ALERT OPS (Must Close With Live DB / Latency Proof)

No Railway failure emails, no slow-read alerts, no silent scraper/DB degradation.

| # | Area | Open Issue | Proof Needed to Close |
|---|---|---|---|
| **R1** | **Slow Reads & Micro DB** (`R3`, `R10`, `R13`, `#16`) | Six slow reads (`_compute`, `_job_demand_counts`, `fetch_company_jobs_page`, `list_internships`, `_company_has_listing`, `list_top_companies_at`) + `/jobs/feed-state` & `/companies/{c}/jobs` p50 regressions on Micro compute (stays Micro). | Fresh `route.latency` + `pg_stat_statements` read confirming p95 under budget and zero `slow_read` notices. |
| **R2** | **DB & Migration Cleanup** (`R14`, `#75 T5`) | (a) Apply post-deploy drop `database/migrations/20261213140000_retire_live_pile.sql` + `NOTIFY pgrst`; (b) `R14` Skill Floor Queue S2: once next scrape proves `skill_floor_queue`, drop the 4 unused `jobs.skill_floor_*` columns and 3 partial indexes. | Verified in `pg_proc` / `information_schema` with zero Railway errors. |
| **R3** | **Scraper & Corpus Health** (`#75 T6`, `R9`) | Daily scrapes + `skill_floor` drain settle cleanly; Workday 59% null `role_family` / 33% vector share (`T6`), Jobs2Web `#9`, and employer volume-folding in `myro-job-scraper`. | Live `job_source_runs` showing daily `complete` runs and improved Workday coverage. |

---

## 3 · DISTRIBUTION & REVENUE (Play Store + B2B Data & AI Sales)

| # | Track | Exact Action | Done When |
|---|---|---|---|
| **G1** | **Google Play Store Launch (`#61 S9`)** | `S1–S8` live on `main`. Finish D-U-N-S + new upload keystore + SHA-256 → `assetlinks.json` + `twa-manifest.json` (`?shell=android`) → signed `.aab` → internal test on 3 phones → Production. | `com.himyro.app` live & installable on Google Play Store (with Play Store listing screenshot). |
| **G2** | **B2B Data, EdTech & University Engine (`#76`)** | Run [marketing/REVENUE_AGENT.md](marketing/REVENUE_AGENT.md) once the click-click-click loop + app are ready: agent pulls live verified hiring/skill/ghost-job hooks + drafts targeted outreach notes + call sheets for (a) **Universities & Colleges** (₹25,000–₹1.5L weekly/quarterly skill-demand reports + student CV prep), (b) **EdTech / Course Partners** (Finlatics-style skill-gap integrations), and (c) **Employers / Recruiters** (Intelligence + AI Sprint). | **₹1,00,000+ collected** in paid B2B/campus/partner contracts. |
| **G3** | **Live Checkout & Free Distribution (`#56`, `#63`)** | Set prod `HUMAN_CHECK_REVIEWER_NAME` / `_EMAIL` + Razorpay `payment.captured` & `payment.failed` webhooks + prove **1 real ₹199 checkout**; submit `/mcp/open` ([MCP_DIRECTORY_SUBMISSION.md](marketing/MCP_DIRECTORY_SUBMISSION.md)); run weekly [marketing/AGENT.md](marketing/AGENT.md) distribution to Play Store + CV upload. | 1 verified live ₹199 checkout + `/mcp/open` submitted + weekly installs/signups/₹ scorecard. |

---

## PARKED (Out of Active Scope Until Above Moves)

Non-blocking items parked in [ARCHIVE.md](ARCHIVE.md): `#65` target pay C1–C3, `#73 H4c` role-family rail snapshot, `#74` 800-char JD length study, `#60 S5/S6`, `company_key` read-surface migration (0/278 names disagree today), Free PDFs page, legal counsel placeholders (Terms §07/§08 CIN & Grievance Officer check before high-volume consumer billing), and Myrology tiers above ₹299.
