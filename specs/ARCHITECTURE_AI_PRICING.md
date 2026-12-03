# AI pricing: every action that runs AI on OpenRouter has a coin price

**Architecture spec #68. Written 2026-12-02 by Claude from prod reads and
a code walk; every question closed with Shivam in the 2026-12-02/03 grill.**

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`. One chunk = one
> commit on `main`, six gates green, `git add` only your own files.

---

## 1 · Why, measured 2026-12-02

Real users only (`user_profiles.is_test_account` excluded).

| Fact | Value |
|---|---:|
| Coins granted ever (`coin_ledger` action `welcome`, 3,000 each) | 1,043 grants, 3,129,000 coins |
| Coins spent ever, all actions | **103,130** (3.3% of what was granted) |
| Spends by action | `cv_upload` 480 × 200 · `cv_upload_text` 29 × 200 · `cv_weave` 25 × 50 · `analyse_job` 5 × 10 · `prep_brief` 1 × 30 |
| Most judgments one person got in a day, before the stop at 40 (to 2026-10-19) | **594** (one CV upload, 200 coins; 2,800 coins left today) |
| Same, after the stop at 40 (2026-10-20 on) | max **235**, median **39** per person-day |

The 594 were not 594 presses. One upload started the drain (`feed_warm.py`),
which judged the person's pile on its own. ADR-0027 stopped that at 40. What is
left is a pricing gap: most AI on the platform costs the person nothing, so the
coins never meet the cost, and the ₹199 pack (500 coins, ENG2/ENG5) has nothing
to refuel.

## 2 · Decided (Shivam, 2026-12-02)

1. **Every action that runs AI on OpenRouter has a coin price.** Floor **50**,
   normal ceiling **100**, above 100 only for a named larger action (CV upload,
   200).
2. **The price is on the person's action, not on each AI call inside it.** One
   press = one price, however many model calls it fans into. Memory distillation
   and persona synthesis are part of the action that started them.
   **One exception, metered: every job judged costs 1 coin, taken silently in the
   backend** (Shivam, 2026-12-02: "just like how Claude works … keeps the
   tokenization in the backend running"). That covers every judgment however it
   starts: the drain after an upload, re-reads after a CV change, opening an
   unscored job, Read more, Myro Search. No price on screen for it. Since
   2026-10-20 only **14.6%** of judged jobs pass the bar, so a full first list of
   40 is about **270 judgments = ~270 coins**; the median person had 59 judged.
   Shivam first set 10 per job, then 1 once the first-list cost (~2,700 of the
   3,000 welcome) was on the table.
3. **From the day it ships. No backfill, no clawback.** A price change never puts
   anyone's balance below what it was (CLAUDE.md absolute rule; Shivam agreed
   "from today onward" 2026-12-02). At 100 per judgment, the person in §1 would
   have owed 59,400 coins against 2,800.
4. **Out of scope:** Myrology (its own product line and revenue), and anything a
   rupee payment already covers (Human Check, the LinkedIn rewrite inside ₹599).
5. **Visitors have no coins.** Public AI doors (`/public/*`) get one free try per
   visitor per door, then sign-up. Verify what limit exists today first (P5).
6. **At zero balance**, a priced press opens the fuel door: the ₹199 Apply Pack
   (1,500 tokens since 2026-12-03, ENG7; was 500). At these prices that is 15–30
   actions, about ₹7–13 each.

## 3 · Price list: today and proposed

**Proposed column confirmed by Shivam 2026-12-02** (grill, question 1).

First pass from a code walk: 37 modules call an AI provider. **P0 completed it
(2026-12-03): 71 of 327 routes could reach AI, and every one is a row in
`xp_policy.AI_PRICES`**. Eight of them had no caller and were deleted the same
day (below), leaving 63 of 318 with today's charge, the chunk that prices it, the
action it is part of, or why it is exempt. The rows below marked *P0* were found
by that walk.

| Action | Route | Today | Proposed |
|---|---|---:|---:|
| **Every job judged**, however started (drain, re-read, open, Read more, Myro Search) | `feed_warm.warm_feed_shortlist`, `on_demand.open_job_eval`, Match Run | 0 | **1 per job, silent** |
| CV upload | `cv_workflow` (`/cv/upload`, text upload) | 200 | 200 (the first list's judgments are metered on top, ~270) |
| Myro Search (Match Run) | `preflight.py` | 100 | **metered only** (1 per job judged; the flat 100 goes, so nobody pays twice) |
| Read more (the next list) | `POST /jobs/feed/read-more` | 0 | **metered only** (1 per job judged) |
| CV weave | `/cv/weave` | 50, only when it reworks experience | **100** |
| Restructure CV | `/cv/versions` restructure | 20, on keep | **50**, on keep |
| Reach pack | `/jobs/{id}/reach` | 50 | 50 |
| Prep brief | `/jobs/{id}/prep` | 30 | **50** |
| Analyse one job | `/jobs/analyse/{id}/stream` | 10 | **50** |
| Rewrite a bullet (variants and stream included) | `/cv/rewrite-bullet*` | 0 | **50** |
| Gap plan | `/cv/{job_id}/gap-plan` | 0 | **50** |
| Evidence step for one job (answers included) | `/cv/jd-coverage`, `/answer` | 0 | **50** |
| Project rewrite | `/cv/reservoir/project` | 0 | **50** |
| Filing answers | `/jobs/{id}/filing/answers` | 0 | **50** |
| Open a job with no score (brain on open) | `POST /jobs/{id}/brain` | 0 | metered: 1, silent, judged on open as today |
| Add a job (extract from URL, file, text) | `/jobs/import/extract-*` | +20 reward | Q2 |
| Mentor chat | `POST /mentor/converse` (`get_interactive_provider`) | 0 | **50 per 10 messages**: message 1 of a conversation is charged, then every 11th (Shivam, 2026-12-02) |
| Skill edit · fit batch · practice quiz | `/cv/skill-edit`, `/jobs/fit-batch` (`job_matcher.overlap`), `/upskilling/sets` | 0 | exempt. *P0:* the edit itself runs no AI, but skill edit, CV save, revision restore, bullet apply and a passed practice set each queue a skill re-tag (`cv_parser`) that does; part of the edit, free |
| *P0* Add career material (dump, or answer a story's question) | `/cv/reservoir/ingest`, `/cv/reservoir/stories/{id}/answer` | 0 | **50** (rule 1) |
| *P0* Refresh the persona | `POST /memory/persona/refresh` | 0 | **50** (rule 1) |
| *P0* Weave interview and answers | `/cv/weave/interview`, `/cv/weave/answer` | 0 | part of the weave |
| *P0* Myro Search "say what you want" | `/preflight/proposals` (`mentor.converse`) | part of Match Run | from P4, when the flat 100 goes: counts as a Mentor message |
| *P0* Memory upkeep, forward pass on a read | `/career-profile`, `/memory`, `/home/bootstrap`, `/cv/structured`, `/cv/reservoir/profile` and others | 0 | exempt: Myro's own upkeep, or finishing work the person started |
| *P0* No screen, extension or MCP called it | `/jobs/intent-chat`, `/cv/merge-bullet`, `/cv/versions/{id}/polish`, `/jobs/{id}/deepen/*`, `/cv/intake-draft`, `/cv/intake-place-metric` | — | **deleted 2026-12-03** (Shivam): each was superseded by a live feature (Myro Search, the repetition card + Rewrite/Restructure, Restructure, gap plan/analyse/prep room, Add + career material + the Tailor interview, Rewrite's metric) |
| Visitor: score CV, fit preview, rewrite, restructure, job search | `/public/*` | none | one free per door |

## 4 · Chunks

| # | What | Done when |
|---|---|---|
| **P0** | **Audit and guard.** One table, `xp_policy.AI_PRICES`, names every action that may reach an OpenRouter provider, with its price or an exempt reason. A test walks the routers and fails on any route that reaches `llm_provider` or `embeddings` without an entry. Break it on purpose once: a zero you have not tried to break is not a guard. | The test fails on an unpriced route and passes on `main`. **Built 2026-12-03:** `test_ai_prices.py` walks the source from each endpoint (`tests/ai_reach_support.py`: references through imports, classes, dispatch tables and Background Jobs enqueued by name); broken twice on purpose (a row removed, a new unpriced route), red both times |
| **P1** | **Prices move into the table.** The scattered constants (`CV_WEAVE_XP_COST`, `ANALYSE_XP_COST` in `routers/jobs/analyse.py`, …) are read from `AI_PRICES`; the §3 numbers apply. | One place to change a price. **Built 2026-12-03:** every charged route reads `xp_policy.price(action)`; the seven constants and their floors are gone (every charge floors at 0). Weave 100, restructure 50, prep 50, analyse 50; upload 200 and Myro Search 100 unchanged until P4. The welcome gift was never in Python: two DB triggers each held 3000, so `public.welcome_coins()` (1,000) is now its one number (migration `20261203130000`) and the dead Python grant went. The frontend's display copy (`lib/xp-policy.ts`) is held to the backend by `test_ai_prices.py`; the ₹199 pack now reads "enough for 5 tailored CVs", computed from the weave price |
| **P2** | **Charge the newly priced actions** with the existing pattern: `assert_can_spend_xp` before, debit on success, refund on failure (`cv_workflow` is the model). | Each priced route writes one `coin_ledger` row per press. **Five built 2026-12-03** through `xp_service.assert_can_press` / `charge_press`: Rewrite (3 routes; a question back or a refused rewrite is free), project to a job (charged before the write, refunded if it fails), filing answers (only when the writer drafted one), Mentor (message 1 then every 11th, only when the model answered: the fallback reply is free), persona refresh (only when a canvas is written). **Left:** career material and story answers queue their AI (needs a per-press charge and a refund from the worker); gap plan and the evidence step run on their own when a job's CV page opens, the tailor flow's free first door, so pricing them per press would charge for opening a job: Shivam's call |
| **P3** | **Silent buttons, visible balance** (Q5): no price on buttons (the weave's price line goes too); the balance in the account menu; a coin history page reading `coin_ledger` newest first, one line per deduction in plain words ("Judged 34 jobs", "Tailored CV for Zinnov"). Judgment rows roll up per day. Buttons keep the four beats of a click (ANTI_SLOP). At zero: Q6. | Walked at 375 and desktop; reach-checked |
| **P4** | **The judgment meter.** Every written verdict debits 1 coin (`spend_xp`, floor 0) at the one place verdicts are written, so the drain, re-reads, open-a-job, Read more and Myro Search all pass through it. Read more's and Match Run's flat charges go (`MATCH_RUN_COST` deleted). At 0 the drain pauses (Q6). Ledger rows roll up per person per day (`judged_jobs`), not one row per job. | A drain tick of 34 verdicts moves the balance by 34; at 0 the drain writes nothing more |
| **P5** | **Visitors:** one free try per public AI door, then sign-up. | Second try from the same visitor gets the sign-up door |

**Measure after two weeks:** coins spent per week, priced presses per person,
uploads per signup (does 200 still convert?), ₹199 fuel-door orders.

## 5 · Questions, closed in the 2026-12-02/03 grill

- **Q1 · Opening a job with no score. Closed 2026-12-02:** 1 coin, silent, the
  judgment runs on open as today (the per-job meter, §2.2).
- **Q4 · Re-reads after a CV change. Closed 2026-12-02:** 1 coin per job re-read
  (the per-job meter).
- **Q5 · Silent everywhere? Closed 2026-12-03:** no price on any button. The
  balance is always visible in the account menu, and a coin history page lists
  every deduction (like Claude's usage page). This **reverses the 2026-11-17 rule**
  that a paid weave starts only after a button showing its price. Today the
  balance (`GET /xp`) shows only inside the not-enough-coins popup and no history
  page exists, so both are new work (P3).
- **Q6 · At zero coins. Closed 2026-12-03:** background judging pauses at 0 and
  the list keeps every job already judged. Any priced press, or the end of the
  list, shows "Out of coins" with the ₹199 pack (500 coins). Nothing goes
  negative: judgments use `spend_xp` with a 0 floor, never `spend_xp_to_floor`.
- **Q2 · Add a job. Closed 2026-12-03:** reading the pasted job stays free and
  the +20 reward stays (#57 front door; a job added is a job the person wants).
  Judging its fit costs 1 coin like every judged job.
- **Q3 · Welcome gift. Closed 2026-12-03:** new signups get **1,000** (was
  3,000; `xp_policy.WELCOME_XP`), about one full pass: upload 200, first list
  ~270, three tailors 300, a few rewrites and a prep brief ~300. Then the ₹199
  pack. Existing balances are untouched (no clawback); the change applies to
  signups from the day it ships. Lands in P1.
