# AI pricing: every action that runs AI on OpenRouter has a coin price

**Architecture spec #68. DRAFT 2026-12-02, written by Claude from prod reads and
a code walk. Numbers in §3 wait on Shivam's confirmation.**

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`. One chunk = one
> commit on `Develop`, six gates green, `git add` only your own files.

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
   press = one price, however many model calls it fans into. Background work the
   person did not ask for (the drain after an upload, re-reads after a CV change,
   memory distillation, persona synthesis) is part of the action that started it.
3. **From the day it ships. No backfill, no clawback.** A price change never puts
   anyone's balance below what it was (CLAUDE.md absolute rule; Shivam agreed
   "from today onward" 2026-12-02). At 100 per judgment, the person in §1 would
   have owed 59,400 coins against 2,800.
4. **Out of scope:** Myrology (its own product line and revenue), and anything a
   rupee payment already covers (Human Check, the LinkedIn rewrite inside ₹599).
5. **Visitors have no coins.** Public AI doors (`/public/*`) get one free try per
   visitor per door, then sign-up. Verify what limit exists today first (P5).
6. **At zero balance**, a priced press opens the fuel door: the ₹199 Apply Pack
   (500 coins). At these prices 500 coins is 5–10 actions, about ₹20–40 each.

## 3 · Price list: today and proposed

First pass from a code walk: 37 modules call an AI provider. P0 completes it.
"Verify" = the route reaches an AI module but the walk did not confirm the call
runs on every press.

| Action | Route | Today | Proposed |
|---|---|---:|---:|
| CV upload, includes the first list of up to 40 | `cv_workflow` (`/cv/upload`, text upload) | 200 | 200 |
| Myro Search (Match Run) | `preflight.py` | 100 | 100 |
| Read more (the next list) | `POST /jobs/feed/read-more` | 0 | **100** |
| CV weave | `/cv/weave` | 50, only when it reworks experience | **100** |
| Restructure CV | `/cv/versions` restructure | 20, on keep | **50**, on keep |
| Reach pack | `/jobs/{id}/reach` | 50 | 50 |
| Prep brief | `/jobs/{id}/prep` | 30 | **50** |
| Analyse one job | `/jobs/analyse/{id}/stream` | 10 | **50** |
| Rewrite a bullet (variants and stream included) | `/cv/rewrite-bullet*` | 0 | **50** |
| Gap plan | `/cv/{job_id}/gap-plan` | 0 | **50** |
| Evidence step for one job (answers included) | `/cv/jd-coverage`, `/answer` | 0 | **50** |
| Intake draft | `/cv/intake-draft` | 0 | **50** |
| Project rewrite | `/cv/reservoir/project` | 0 | **50** |
| Filing answers | `/jobs/{id}/filing/answers` | 0 | **50** |
| Open a job with no score (brain on open) | `POST /jobs/{id}/brain` | 0 | Q1 |
| Add a job (extract from URL, file, text) | `/jobs/import/extract-*` | +20 reward | Q2 |
| Skill edit · fit batch · practice · Mentor chat | `skill_edit.py`, `analyse.py`, `upskilling.py`, `mentor.py` | 0 | verify, then price or exempt |
| Visitor: score CV, fit preview, rewrite, restructure, job search | `/public/*` | none | one free per door |

## 4 · Chunks

| # | What | Done when |
|---|---|---|
| **P0** | **Audit and guard.** One table, `xp_policy.AI_PRICES`, names every action that may reach an OpenRouter provider, with its price or an exempt reason. A test walks the routers and fails on any route that reaches `llm_provider` or `embeddings` without an entry. Break it on purpose once: a zero you have not tried to break is not a guard. | The test fails on an unpriced route and passes on `Develop` |
| **P1** | **Prices move into the table.** The scattered constants (`CV_WEAVE_XP_COST`, `ANALYSE_XP_COST` in `routers/jobs/analyse.py`, …) are read from `AI_PRICES`; the §3 numbers apply. | One place to change a price |
| **P2** | **Charge the newly priced actions** with the existing pattern: `assert_can_spend_xp` before, debit on success, refund on failure (`cv_workflow` is the model). | Each priced route writes one `coin_ledger` row per press |
| **P3** | **Every priced button shows its price before the press** (the Mentor weave rule, 2026-11-17) and keeps the four beats of a click (ANTI_SLOP). At zero: the ₹199 door. | Walked at 375 and desktop |
| **P4** | **Read more costs 100.** The first list stays inside the upload. | A Read more writes one ledger row; the first list writes none |
| **P5** | **Visitors:** one free try per public AI door, then sign-up. | Second try from the same visitor gets the sign-up door |

**Measure after two weeks:** coins spent per week, priced presses per person,
uploads per signup (does 200 still convert?), ₹199 fuel-door orders.

## 5 · Open questions for Shivam

- **Q1 · Opening a job with no score.** In the open feed, jobs past the picks have
  no verdict until read. 50 per open makes scrolling expensive. Recommended: free
  up to 10 a day, then 50.
- **Q2 · Add a job.** Recommended: extraction stays free and the +20 reward stays.
  It is a front door (#57), and a job added is a job the person wants.
- **Q3 · Welcome gift.** 3,000 coins is 30–60 priced actions. Keep it?
- **Q4 · A CV change re-reads the 40 on the list** (Verdict Currency). Recommended:
  part of the CV save, not priced; measure how often it fires.
