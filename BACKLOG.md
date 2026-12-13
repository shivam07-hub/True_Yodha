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
| **L2** | **Find the Job (`/market`)** (`#73`, `#75`, `FD3`) | Verified live 2026-12-13 (desktop + 375px screenshots): `/market` first card at **301px** desktop (was 425px, target ≤365px) & ≤395px mobile (was 549px, target ≤406px); `Saved` 375px 2×2 buttons zero overlap/clip; `VirtualFeed` container height fixed so market rail never bleeds behind Saved/Note; `FD3` cache invalidation live; `#75` Title Filter & infinite scroll verified live; right rail shows `67,873 Live tracked openings`. Phone summary row now wraps (`intern/home-fold`): `Run Myro Search` sat off screen at 375px (ended at 486px); now on its own line, first card **386px** at 375×812 with the tip showing (was 364px), 462px with one filter chip; desktop unchanged at 301px. Only remaining item: Internship pile personalization (`#73 (2)`). | Internship pile personalized by skills/direction + screenshot. |
| **L3** | **CV Builder & Tailor** (`#58`, `#62`, `T1–T3`, `FD2`, `FD5`) | Verified live 2026-12-13 (desktop + 375px screenshots): Education Story bullets end-to-end (`Grade / CGPA / %` + `＋ Add achievement / activity` live in `/cv?edit=1`, parser, PDF/DOCX/compose), Summary & Skills optional (not blocking), compact single-row CV command header, mobile `/cv` zero bottom-nav occlusion, and `FD2` Mentor 1-click active primary Weave CTA. Remaining: `FD5` role-guard audit + mobile fixes queue parity. | `FD5` audit + 1 walked Mentor Tailor → Weave → Download screenshot. |
| **L4** | **Apply & Give a Job** (`A1`, Jobs2Web `#9`, Myro Supported) | Verified `/recruiters` ("Give a Job" / Myro Supported) renders cleanly live 2026-12-13. Still open: (a) `A1` live Apply screenshot; (b) **5,412 live Jobs2Web links** (`myro-job-scraper#9`, scraper repo); (c) walk 1 real employer job/internship post + seeker apply end-to-end. | Screenshot of Apply opening a live company posting + 1 walked employer job/internship opening. |
| **L5** | **Prepare & Button Consistency** (`#67`, `#59`) | Verified live 2026-12-13 (desktop screenshot): standardized clicked & expanded buttons to Myro blue globally (`<Button>` `aria-expanded`/`aria-pressed`, `/preparations` Steps 1–3 all solid Myro blue when expanded, `/market` active `Jobs` + `Why you fit` + `Note` solid Myro blue). Still open: **#59 golden-list digest** preview & go-live + 1-click Gap Plan → Practice → Finlatics mobile walk. | Approved digest preview + mobile Prep walk screenshot. |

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
| **G1** | **Google Play Store Launch (`#61 S9`)** | `S1–S8` live, `/.well-known/assetlinks.json` HTTP 200 verified live, `android-twa/twa-manifest.json` updated to `startUrl: "/market?shell=android"` (2026-12-13). Left for Shivam: confirm D-U-N-S + upload keystore → `npx @bubblewrap/cli build` on Android SDK machine → signed `.aab` → internal test on 3 phones → Production. | `com.himyro.app` live & installable on Google Play Store (with Play Store listing screenshot). |
| **G2** | **B2B Data, EdTech & University Engine (`#76`)** | 10-message live-data outreach pack + 15-min call sheet generated 2026-12-13 in `~/Myro-local/revenue/2026-12-13_launch_pack.md` (covering **Universities ₹25k–₹1.5L**, **EdTech partners like Finlatics**, **Employers / Give a Job**, and **B2B Hiring Intelligence**). Shivam sends & closes calls; run [marketing/REVENUE_AGENT.md](marketing/REVENUE_AGENT.md) daily. | **₹1,00,000+ collected** in paid B2B/campus/partner contracts. |
| **G3** | **Live Checkout & Free Distribution (`#56`, `#63`)** | Set prod `HUMAN_CHECK_REVIEWER_NAME` / `_EMAIL` + Razorpay `payment.captured` & `payment.failed` webhooks + prove **1 real ₹199 checkout**; submit `/mcp/open` ([MCP_DIRECTORY_SUBMISSION.md](marketing/MCP_DIRECTORY_SUBMISSION.md)); run weekly [marketing/AGENT.md](marketing/AGENT.md) distribution to Play Store + CV upload. | 1 verified live ₹199 checkout + `/mcp/open` submitted + weekly installs/signups/₹ scorecard. |

---

## PARKED (Out of Active Scope Until Above Moves)

Non-blocking items parked in [ARCHIVE.md](ARCHIVE.md): `#65` target pay C1–C3, `#73 H4c` role-family rail snapshot, `#74` 800-char JD length study, `#60 S5/S6`, `company_key` read-surface migration (0/278 names disagree today), Free PDFs page, legal counsel placeholders (Terms §07/§08 CIN & Grievance Officer check before high-volume consumer billing), and Myrology tiers above ₹299.
