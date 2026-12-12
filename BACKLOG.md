# MYRO — Active Launchboard (Hard Cap: ≤ 5 Rows)

> **Rule (Shivam, 2026-12-13):** Keep this file minimal — **at most 5 active rows**,
> **zero orphan owners**, **feature freeze on new consumer architecture** until real
> revenue lands. Anything outside Play Store launch, B2B revenue, live checkout, or
> P0 outages goes to [ARCHIVE.md](ARCHIVE.md).
> Operated by: [Revenue & Backlog Operator](marketing/REVENUE_AGENT.md) · Cockpit: [CLAUDE.md](CLAUDE.md).
> Pre-reset backlog (705 lines, 2026-12-13): `git show d68423b8:BACKLOG.md`.

---

## LIVE BASELINE (verified 2026-12-13)

- **Asset already live:** 64,990 live verified MNC jobs · 271 companies · `/ghost-index` · `/hiring` · `/mcp/open` · `GET /partner/v1/roles` · Partner SSO · One Home + Fusion Pile (#75) · Android TWA `S1–S8`.
- **Revenue & reach today:** 1,160 real users (58 in last 30d) · **₹198 verified revenue ever** (2 payments) · **0** B2B contracts · **0** Play Store installs.

---

## ACTIVE TRACKS (4 / 5 MAX)

| # | Track | Goal & Exact Next Action | Done When |
|---|---|---|---|
| **1** | **B2B Data & AI Sales Engine (#76)** | Run [marketing/REVENUE_AGENT.md](marketing/REVENUE_AGENT.md) daily: agent pulls live verified India hiring / skill-demand / Ghost Index data hooks and prepares 10 targeted B2B outreach notes + call sheets; Shivam sends and closes 15-min calls on Offer A (₹25k–₹75k/mo Hiring & Skill Intelligence), Offer B (₹50k–₹1.5L/qtr Campus/Cohort Partner License), or Offer C (₹40k–₹1L 2-week AI & Hiring-Data Sprint). | **₹1,00,000+ collected** in paid B2B pilots/retainers. |
| **2** | **Google Play Store Launch (#61 S9)** | `S1–S8` are live on `main` (`specs/ARCHITECTURE_APK.md`). Complete S9: verify Play Console company account (D-U-N-S), generate new upload keystore + SHA-256 → update `assetlinks.json` + `android-twa/twa-manifest.json` (`?shell=android`) → build signed `.aab` → internal test on 3 real Android phones → promote to Production. | `com.himyro.app` is **live and installable on Google Play Store**. |
| **3** | **Distribution & Live Checkout Flip (#56 · #63)** | (a) Set prod `HUMAN_CHECK_REVIEWER_NAME` / `_EMAIL` and Razorpay `payment.captured` + `payment.failed` webhooks, then prove **1 real ₹199 checkout** end-to-end; (b) submit `/mcp/open` using [marketing/MCP_DIRECTORY_SUBMISSION.md](marketing/MCP_DIRECTORY_SUBMISSION.md); (c) point weekly [marketing/AGENT.md](marketing/AGENT.md) posts directly to Play Store + CV upload. | 1 verified live ₹199 checkout + `/mcp/open` submitted + weekly attributed installs/signups reported. |
| **4** | **Platform Hygiene (Maintenance Only)** | P0 fixes only — **no new consumer features**. Apply post-deploy drop `database/migrations/20261213140000_retire_live_pile.sql` + `NOTIFY pgrst, 'reload schema'`; keep daily scraper & Micro DB healthy. | Zero P0 outages, `live_pile` dropped, daily live job corpus stays ≥50k. |
