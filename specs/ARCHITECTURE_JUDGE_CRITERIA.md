# The judge's number, built from criteria it can show

**Architecture spec, number assigned when Shivam says yes. Written 2026-12-18 by
Claude from a code walk and prod reads, at Shivam's ask of the same day:** "make
sure the judge score is on the basis of real criteria", and 0–5 is too small a
scale. J0–J4 built; J5–J6 wait on the split (§4). The rest is built from
[ARCHITECTURE_JUDGE_BUILD.md](ARCHITECTURE_JUDGE_BUILD.md) (Gemini, from 2026-12-18).

> **VERIFY IN CODE before building.** Paths are from `main` at `fe0fa1d1`. One
> slice = one commit, six gates green, `git add` only your own files. The
> migration is applied before the code that reads it, then
> `NOTIFY pgrst, 'reload schema';`. Never backfill: verdicts written before v6
> stay as they are and are re-read when their person returns (#55).
>
> **Status 2026-12-18 — J0 done; J1–J3 built (Shivam: "Build J1–J3").** J1:
> `services/matching/fit_bar.py` owns the scale and the lines; every reader in
> §1 asks it; Admission bars `suspicious` (JD7); the three job shapers carry the
> listing's level and years (`job_matcher.listing_fields`). J2: `fit_score` and
> `criteria` applied on prod (`20261218120000`). J3:
> `services/matching/judge_criteria.py`, switched off (`active_for` is False for
> everyone); `llm_ranker.judge_prompt` / `judge_job` are the one seam both entry
> points use. One change from §3.5, forced by the code: a v6 row also writes
> `overall_score = fit_score / 20`, through `verdict_columns` only, because the
> stored column is filtered and ordered on in SQL (`get_shown_verdict_keys`,
> `loop_reach`, the list's order). No count moved: the north star read 4 people,
> 4 applications before and after J1.
> **J4 built 2026-12-18 (Shivam: "Build J4").** `judge_criteria.arm_of` puts
> each person on v5 or v6 by a hash of their id: random across people, fixed
> for good, `SPLIT_SHARE_PERCENT = 50` (0 puts everyone back on v5, 100 is J5's
> switch). The Targeting Brief stamps the arm (`judge`) on every ranking
> profile, so the prompt, the reading and the eval key answer from one place;
> `llm_ranker.prompt_version` is what `eval_context_key` hashes, so a person on
> v6 has their list read stale and re-read as they come back (§5). Those
> re-reads are charged like any re-read after a version bump (1 coin each);
> people on v5 have none. The weekly read is `backend/scripts/judge_split.py`
> (`--user <id>` for the pilot user's own list). No free-help list is named
> (JD10), so everyone pays as today. C2 now takes the coverage panel's count
> where a job has one (`decided_by: "panel"`), and a panel landing marks a v6
> verdict `~panel-landed` so the drain re-reads it (§3.3); the re-read writes
> the key the verdict was charged under, so it is not charged twice.
> A dry run on 6 live jobs with the production prompt parsed every answer; the
> local key then hit the free model's daily limit, so no wider dry run was made.

---

## 0 · What changes, in one paragraph

Today a model reads a CV and a job and returns a number from 0 to 5, and Myro
stores that number as it came. After this spec, the model answers a few narrow
questions instead: is this the role they want, which of the job's must-haves
does a line of their CV prove, does the level fit, does it move them toward
their goal. Each answer carries the JD line and the CV line it rests on. **Code
adds the answers up into a score people read out of 10, with one decimal.** The
bar stays where it is: 7.0 out of 10 is today's 3.5 out of 5. What changes is
that every point of the number can be traced to a line on the job and a line on
the CV.

Why it matters now: the north star, the /market list, Agent Picks, the digest,
the filing gate and the daily-hunt work in progress all
stand on this one number.

---

## 1 · Evidence (prod, 2026-12-18, Myro's own accounts excluded unless named)

### How the number is made today

`services/llm_ranker.py` (`PROMPT_VERSION = "v5-jd-reflection"`) asks one model
call per job for five parts (`role_fit`, `comp_fit`, `growth_fit`,
`culture_fit`, `risk_score`) and for its own `overall_score`. `parse_eval`
stores the overall as given, clamped to 0–5
(`_clamp(obj.get("overall_score"), 0.0, 5.0, None)`). **The overall is not
computed from the parts.** Code enforces two rules on top: below 3.5 is a Skip,
and a posting that breaks a won't-take line is a Skip (`gate_verdict`).

### What the number looks like

Verdicts of the last 90 days (10,296):

| Fact | Number |
|---|---:|
| The 8 most common values (2.1, 2.8, 1.8, 3.8, 4.2, 1.2, 3.2, 2.3) | **91%** of all verdicts |
| Distinct values in the last 60 days, all accounts (6,035 verdicts) | 48 |
| At or above 3.5 | 17% |
| Correlation of each part with the overall (60 days) | role 0.95 · growth 0.93 · culture **0.90** · comp 0.74 · risk −0.83 |

The model picks from a handful of favourite numbers, and every part moves with
the overall. `culture_fit` tracks the overall at 0.90 although Myro never
collects anything about work style. The parts are filled in to match one gut
number; they are not measured on their own.

### What the parts stand on

| Part | Data behind it | Measured |
|---|---|---|
| `role_fit` | The person's target roles and titles, the JD | Real. 53% of active people have target titles |
| `growth_fit` | A career goal on file | **Null on 96.5% of verdicts** (correctly: no goal, no score) |
| `comp_fit` | Pay floor; pay on the posting | **0.0%** of verdicts have pay stated on the posting; 72.5% have no pay band at all; **1.2%** of active people have a pay floor |
| `culture_fit` | Nothing | No source exists |
| `risk_score` | The model's impression | No source beyond the JD text |

Two more wires that do not carry what they claim:

- **Seniority.** `seniority_compatibility` reads `unknown` on **86%** of
  verdicts, while **78%** of the judged jobs carry a `seniority_level`. A lost
  wire to chase in slice J1.
- **The JD the judge reads.** Every shaper that hands a job to the judge
  (`job_matcher.get_top_matches`, `candidate_pool`, `on_demand`) cuts the
  description to **800 characters**, although the job message allows 6,000. The
  v5 judge reads the first 800 characters of every JD, often the company's
  boilerplate. v6 reads `description_full` (6,000); v5 is left as it is so its
  scores do not move before the split.
- **The "Strong" word.** `MatchEval.verdict` requires `overlap_score ≥ 40`.
  **0.52%** of verdicts clear that, so "Strong" shows on **0.06%**. The
  deterministic overlap averages 1–6 out of 100 in every score band, so it
  cannot be the skill gate it was meant to be.

### The number does sort jobs

Real people, last 90 days, by score band:

| Band (0–5) | Verdicts | Saved | Tailor clicks | Yeses |
|---|---:|---:|---:|---:|
| below 2.0 | 1,667 | 0.18% | 0% | 0 |
| 2.0–2.9 | 6,776 | 0.06% | 0% | 0 |
| 3.0–3.4 | 411 | 0.24% | 0% | 0 |
| 3.5–3.9 | 793 | 0.63% | 0.50% | 0 |
| 4.0 and up | 649 | **2.16%** | 0.92% | 1 |

People save a 4.0+ job about 35 times as often as a 2.0–2.9 one. So the judge's
order carries signal, and v6 must keep it (the split in §4 checks it before the
switch). The problem is that nobody can say why a job got its number, and the
parts behind it are mostly guesses.

### The scale people already see

The card already shows 0–100. `MatchEval.match_score` is `overall_score / 5 ×
100`, and MATCH1 (Shivam, 2026-11-30) made it the one "Match" number on the card
and in the Apply window. A 3.5 job reads **70** today. The 0–5 scale lives in
the code, the docs and the decisions, not on the card.

### Who reads the bar

Every one of these hard-codes 3.5 or 4.0 on the 0–5 scale today:

| Reader | Bar |
|---|---|
| `apply_filing.QUALIFIED_SCORE` (the north star; `loop_reach._qualified_yeses`) | 3.5 |
| `matching/published_list.SHOW_FLOOR` (/market list, digest `worth_showing`) | 3.5 |
| `match_credibility.evaluate_credibility` (three places) | 3.5 |
| `schemas/jobs.py` `_VERDICT_STRONG_MIN`, `_VERDICT_WORTH_MIN` | 3.5, 3.0 |
| `matching/agent_picks.PICK_SCORE`, `REACH_SCORE` | 4.0, 3.5 |
| `llm_ranker.parse_eval` and the prompt's Skip and Apply rules | 3.5, 4.0 |
| `MatchEval.match_score` (the card's 0–100) | ÷5×100 |

Seven owners of one line. That is why the scale cannot simply be changed today.

---

## 2 · What it reuses as it is

| Need | The one owner, reused | Note |
|---|---|---|
| Who the judge reads | `llm_ranker.candidate_brief` | Same person in triage and evaluation |
| The job it reads | `llm_ranker.build_job_context`, `TITLE_ONLY_JD` | A missing description never lowers a score: that rule carries into every criterion |
| Won't-take lines and pay floor | `services/deal_breakers.py` (`read`, `broken`), `gate_verdict` | A break is still a Skip, enforced in code |
| Whether the job may be shown | `matching/admission.py` (closed, location, level) | Location stays a gate, not a criterion |
| Level | `job_eligibility.seniority_fit`, `stated_range_admits`, `person_year_span` | The level criterion is a rule first |
| Direction | `services/direction.py`, `matching/direction_fit.py` (≥2 of the direction's 12 core skills) | A deterministic check beside the model's role read |
| Proof against a JD, when a job has a coverage panel | `jd_coverage` + `jd_reflection` (the panel decides proof; `paper_facts.stamp_shortlist` hands it to the judge) | §3.3: one owner of "proved" per job |
| Which verdict may be shown | `matching/verdict_currency.py` | v6 is a `PROMPT_VERSION` bump: old verdicts show as re-reading and upgrade when their person returns |
| The one reader line | `pick_reason` + `reader_voice` | Unchanged |
| Spend | `llm_spender`, the 1-coin judgment meter (`judgment_meter.py`) | Unchanged |

---

## 3 · The design

### 3.1 · One owner of the bar: the Fit Bar

A new module, `services/matching/fit_bar.py`, is the only place that knows the
scale and the lines:

```python
QUALIFIED = 70   # worth applying to: the north star, the list, the digest, the filing gate
LEAD = 80        # lead with it: Agent Picks, the Apply recommendation

def fit(row) -> int | None:      # 0–100; reads fit_score, or overall_score × 20 for a pre-v6 row
def qualified(row) -> bool
def lead(row) -> bool
def shown(row) -> str | None:    # what a person reads: fit ÷ 10, one decimal ("7.4"), JD1
```

Every reader in the §1 table asks it. None compares a raw number again. A
verdict written before v6 reads as `overall_score × 20`, so **slice J1 changes
no list, no count and no card.** 70 is 3.5 doubled, and 80 is 4.0 doubled.

**Inside 0–100, shown out of 10 (JD1, decided).** The code keeps whole numbers
0–100, so nothing is lost to rounding. People read one decimal out of 10: the
lines are **7.0** (worth applying) and **8.0** (lead with it). One decimal is on
purpose: whole numbers out of 10 would bring back the handful-of-values problem
§1 measured.

Deletion test: remove `fit_bar` and seven owners of the line come back.

### 3.2 · The criteria

The model answers per criterion against a written anchor, and quotes its
evidence. Code checks the evidence and computes the score.

| # | Criterion | Weight | Who decides | Evidence it must carry | When it is null |
|---|---|---:|---|---|---|
| C1 | **Role**: is this the work the person is aiming at? | 40 | The model, against anchors; `direction_fit` printed beside it | The JD line that names the core work | Never. With no target on file, judged against the CV's own trajectory and marked so |
| C2 | **Must-haves**: of the job's must-have asks, how many does a line of the CV prove? | 35 | The model lists up to 6 asks (quoted) and names the CV line for each, or none; code checks each named line exists on the CV and counts | Each ask quoted from the JD; each proving line by its number on the CV | Title-only job (no asks to read) |
| C3 | **Level**: do the years and seniority fit? | 15 | Code first: `stated_range_admits` on stated years, `seniority_fit` on `seniority_level`. The model only when both are missing | The stated years or level, and the person's | Neither side known |
| C4 | **Growth**: does this move them toward their stated goal? | 10 | The model, against anchors | The goal as stored, and the JD line | No career goal (96.5% today) |

**Score = Σ (criterion × weight) ÷ Σ weights of the criteria present**, rounded
to an integer 0–100. If C1 is present but both C2 and C3 are null, the job gets
no score; the card shows the role read and no number. That is the honest
"not enough to judge".

**Anchors** (the prompt states them; tests hold the parser to the 0–100 range):

- **C1 Role.** 100: the core work is one of their target roles, at their level.
  75: same function, a different title they can credibly pitch. 50: adjacent
  work their past makes credible. 25: a pivot that leans on old skills and moves
  away from their targets (the existing "past skills qualify, they do not set
  direction" rule). 0: unrelated.
- **C2 Must-haves.** No anchor: 100 × proven ÷ asks. An ask counts as proven only
  when the named CV line exists and the model says it proves the ask. A named
  tool is a string fact (`jd_reflection.names_a_tool`), checked in code.
- **C3 Level.** 100: inside the stated range or at level. 60: one band below or
  above (`seniority_fit` adjacency). 20: further off. Over-qualification lands
  here, not in a risk score.
- **C4 Growth.** 100: a direct step to the goal. 50: neutral. 0: away from it.

**What leaves the score:**

- `culture_fit`: there is no source. Not asked, not stored on v6 rows.
- `risk_score`: over-qualification moves into C3. Stability is not something
  the JD tells you.
- `comp_fit`: **pay stays outside the score** (decision JD3). v4 decided that
  pay never makes a Skip, and Admission that pay never hides a job. Weighting it
  would hide jobs under 70 on an estimated band. The pay band and the floor show
  beside the number on the card instead.

**What stays a gate, outside the weights:**

- A won't-take break: Skip (`gate_verdict`), as now.
- Closed, location and level bars: Admission, as now.
- `legitimacy_tier = 'suspicious'`: **hidden entirely** (JD7, decided).
  Admission gains a fourth bar, `suspicious`, beside closed, location and
  level, so no surface shows the job to that person whatever its score. Today:
  74 such verdicts in 90 days, every one a company-portal job, none at or above
  the line, so nothing visible disappears on the day. Because every scraped job
  comes from the employer's own careers page, a `suspicious` flag there usually
  means a vague JD, not a scam: log each hide with its company, and if a
  verified company collects them, the flag is wrong and gets fixed in the
  prompt.

### 3.3 · One owner of "proved" per job

`jd_reflection` says nobody but the coverage panel decides proof, and MATCH1
already fixed one job showing two disagreeing numbers. C2 must not bring that
back.

- **A job with a coverage panel** (a tailored job): C2 takes the panel's verdict
  as it already reaches the judge through `paper_facts.stamp_shortlist`. The
  model does not rule proof again.
- **A job without one** (almost every judged job): C2 is the judge's first
  read, at no extra call. It shows on the card as `covers 3 of 5 must-haves`.
  The CV page keeps its own words, `N/M asks proved`, and that panel is the
  authority once it exists.
- When a panel lands for a job, the job's verdict is re-read so C2 takes the
  panel's count. No second definition survives.

### 3.4 · The verdict words

`MatchEval.verdict` reads `fit_bar`, and C2 replaces the dead overlap floor:

- **Strong:** fit ≥ 80, at least half the must-haves proven, seniority
  compatible.
- **Worth it:** fit ≥ 70.
- **Stretch:** below 70.
- No number yet: no word, as today (`checking`).

### 3.5 · Data (one migration, additive)

```sql
alter table public.user_job_matches
  add column fit_score smallint check (fit_score between 0 and 100),
  add column criteria  jsonb;   -- [{key, score, weight, evidence: {jd, cv}, decided_by: 'model'|'rule'|'panel'}]
```

- v6 rows write `fit_score` and `criteria`, and `overall_score = fit_score /
  20` (`fit_bar.mirror`), written by `verdict_columns` alone, because SQL reads
  filter and order on the stored column. They do not write `role_fit`,
  `comp_fit`, `growth_fit`, `culture_fit` or `risk_score`.
- Pre-v6 rows keep everything they have. `fit_bar.fit` reads them as
  `overall_score × 20`.
- No column is dropped here. Dropping the old part columns is a destructive
  step for Shivam, after every reader has moved (the retire-completely rule).

### 3.6 · What the person sees

- **The number: out of 10, one decimal** (JD1, decided): `7.4`. It is still the
  one "Match" MATCH1 put on the card and in the Apply window, now shown as
  `fit_bar.shown` instead of 0–100 (a 70 becomes 7.0). The digest's
  `· 82% fit` becomes `· 8.2`. Every surface reads `fit_bar.shown`; none
  divides on its own.
- **Why, on tap:** the criteria as short chips (`Target role` · `4 of 5
  must-haves` · `Level fits`), each opening the JD line and the CV line behind
  it. Design over words: no paragraph explains the formula.
- **Pay beside it:** the band and whether it clears the floor, marked when it is
  estimated.
- `pick_reason` stays the one sentence written to the reader.

### 3.7 · Cost

The prompt drops three parts and adds the asks with quotes and line numbers.
Output grows by about 300 tokens, input by line numbers on the CV, so a
judgment costs perhaps 30% more: from about ₹0.10 to ₹0.13. It is still one
coin to the person (`judgment_meter`). The split (§4) measures the real figure on the
production model.

---

## 4 · Proving it: how people use the list, paid by the people who use it

Decided 2026-12-18 (Shivam): the labels come from **how people interact with the
jobs on the app**, not from a labelling session (JD6). And **no free re-judging:
when judgments run for a person, that person's coins pay for them, and Myro
chooses who deserves free help** (JD5).

### The labels

| Signal | Where it is stored | Reads as |
|---|---|---|
| Saved | `job_applications` (`saved`) | good pick |
| Tailor click | `core_loop_events` `card_tailor`, `panel_tailor` | good pick |
| Apply click | `job_apply_intents` | strong pick |
| Yes | `job_applications.applied_at` | strongest |
| Dismissed (×) | `user_dismissed_job_cards` | not this one |
| Shown, nothing done | `job_recommendation_exposures` | weak no |

**How much there is today (real people, last 90 days):** 2,698 judged jobs were
shown; **27 were saved, by 19 people; 0 dismissals recorded** on a judged job;
1 feedback event. That is enough to keep the order honest and not enough to
place a line: at this rate one arm of a split collects about 100 positives in
roughly a year. Two things make it faster:

- **A pilot user's run.** A daily pilot on one person's own list produces
  saves, skips, tailors and Yeses every day.
  One person, so it checks the line for one profile, not for everyone.
- **The × that records almost nothing.** `user_dismissed_job_cards` holds no
  row for a judged job in 90 days. J0 below answers why. A working × is the only
  explicit "no" Myro has.

### J0 results: the v5 baseline from behaviour (2026-12-18, ₹0, read-only)

**Other people's lists.** Real people, the pilot user left out, every judged job
shown to them (`job_recommendation_exposures`) in the last 90 days, by the
score it carries now:

| Band | Shown | Saved | Tailor steps | Apply clicks | Yes | Any action |
|---|---:|---:|---:|---:|---:|---:|
| 8.0 and up (4.0+) | 94 | 6 | 0 | 5 | 1 | **6.4%** |
| 7.0–7.9 (3.5–3.9) | 151 | 3 | 3 | 2 | 0 | **2.0%** |
| Below 7.0 | 2,180 | 0 | 0 | 0 | 0 | **0%** |
| Not judged (the $0 feed) | 1,846 | 0 | 3 | 0 | 0 | 0.2% |

- **Every action on a judged job was at 7.0 or above.** Ranking agreement
  (AUC) is **0.969**, and 0.966 inside one person's own list. The lowest
  acted-on score is 3.8 (7.6).
- **It rests on 9 acted-on jobs from 6 people.** Jobs above the line are also
  the ones the list presents as good and puts first, so part of this is v5
  grading its own presentation.
- **What that means for v6.** On other people's lists, v6 cannot prove it ranks
  *better*; there is too little behaviour. It can prove it is *not worse*: the
  same "no action below 7.0" and at least v5's share above. The case for v6 is
  the evidence behind each number, and the misses below.

**One pilot user's own list** (415 judged jobs; who, in a private note):

| Fact | Number |
|---|---:|
| Saved jobs that carry a verdict | 7 (the rest of their saves were never judged) |
| Of those, scored below 3.0 (6.0) | **3** |
| Ranking agreement (AUC), saved against unsaved | **0.749** |
| Yes that carries a verdict | 1, at 4.0+ |

On the one list with heavy use, v5 under-rated 3 of the 7 jobs the person chose
to save. Those verdicts were written while the account was flagged as a test
account, so on the free fallback models, not the judge users get. The same
person's use on the real lane is the cleanest test of whether v5 under-rates
them.

**The ×.** It works in code: `Skip` renders on every new card
(`stage-actions.tsx`, `cardStage` maps `found` to `new`), posts to
`POST /jobs/feed/{job_id}/skip`, and `dismiss_dashboard_job_card` upserts the
row under the owner-only insert and update policies. Usage is the problem:
235 rows from 21 people ever, and bursty. One person skipped 16–18 cards in a
single session on 09-09, 09-12 and 11-23; four other days in 120 days have one
skip each. None since 11-23, while 17 people saw 11,886 cards and saved 45.
Only 15 skips ever fall on a judged job, because most skips land on the $0
feed's unjudged cards. So Myro has almost no explicit "no". A live click with
the QA account on prod would confirm the write end to end; it is owed, not
done.

**Free help.** Not named yet (JD10).

### The comparison: a split inside judgments people already pay for

There is no separate test run. Once v6 is built (switched off), each person who
pulls a search is put on one judge, v5 or v6, at random and for good, so one
person never sees two scales. They pay **1 coin per job judged, as today**
(`judgment_meter`). No pair is re-judged for the test, so nobody is charged for
work they did not ask for, and Myro gives no one free judging by default.

**Who gets free help** is Shivam's list, not a rule in code: for example the
pilot user's run, or golden-list members during the pilot. Their judgments
run on Myro, and the list is named in this spec when he names it.

Why not re-judge old pairs and charge the owners: it would be work they did not
press (#68: the price is on the person's action), and a silent deduction could
take someone to zero and lock their real use behind the ₹199 door.

**What v6 must show before it judges everyone:**

| Check | Read from | v6 must |
|---|---|---|
| Of jobs shown at or above 7.0, the share saved, tailored or applied | The split's two arms | At least v5's share |
| Of jobs shown below 7.0, the same share | The split's two arms | No higher than v5's (the line separates) |
| The pilot user's list: their saves and Yeses at 7.0 or above, their skips below | Their own list | Better separation than v5 on their own jobs |
| A criterion with a score and no evidence | Every v6 row | **0** |
| A cited CV line that is not on the CV | Every v6 row | **0** (code refuses it) |
| Distinct scores | v6 rows | Use most of the range, not a handful |

Judge-twice stability is measured on the pilot user's free judgments only (a small
set on Myro's spend, his call), since anyone else's would mean paying twice.

---

## 5 · Second-order checks

- **The north star.** `loop_reach` reads `fit_bar.qualified`. Old Yeses keep
  their v5 score (× 20, same line), so the count does not jump on ship day. A
  Yes judged under v6 counts on the new number.
- **The daily-hunt work.** Its milestones, next steps and pass bar read
  `fit_bar`. Nothing in that spec changes.
- **Lists on ship day.** The bump to v6 makes every stored verdict `stale`
  (Verdict Currency): still shown, marked re-reading, re-judged when the person
  returns and pulls a search or the present-only drain reaches it (ADR-0027).
  No platform-wide re-rate.
- **The digest's "new" jobs.** A re-judged card gets a fresh timestamp, and
  `DigestStore.offered` already keeps it from being sent as news again.
- **Agent Picks at 80.** Today 4.0 gave 6 of 24 people a band
  (`agent_picks.py` comment, 2026-09-16). During the split, read how many people keep a
  band at `LEAD`; the top-up rule stays.
- **Title-only jobs** (15,075 of 64,990 live, 2026-12-11). C2 is null, so the
  score is C1 and C3 (and C4). Today such a job clears the bar 5.9% of the time
  against 15.3% with text; the split reads whether v6 narrows that gap rather than
  widening it.
- **The seniority wire** (86% `unknown` against 78% of jobs carrying a level).
  C3 reads `seniority_level` directly; J1 finds why the stored compatibility
  loses it.

---

## 6 · Slices

| # | Slice | Done when |
|---|---|---|
| J0 | **Done 2026-12-18.** The v5 baseline from behaviour, ₹0: for every judged job shown in the last 90 days, the save / tailor / apply share above and below 3.5; why the × records nothing; Shivam's free-help list | §4 "J0 results". Owed: the QA click on the ×; the free-help list (JD10) |
| J1 | **Built 2026-12-18.** `fit_bar.py`; every reader in §1 moves to it; constants deleted where they stood; the `suspicious` Admission bar (JD7); the seniority wire traced | Tests: a pre-v6 row reads ×20; `qualified` at 70 equals the old 3.5 on every row; `loop_reach` prints the same north star before and after |
| J2 | **Applied 2026-12-18** (`20261218120000`). Migration (§3.5) | Applied, `NOTIFY pgrst`, spot-checked |
| J3 | **Built 2026-12-18, switched off.** Judge v6: the criteria prompt with anchors and numbered CV lines; the reading checks the evidence; the score computed in code; the panel feeding C2 where one exists is owed (§3.3); `PROMPT_VERSION = "v6-criteria"` | Tests on fixtures: every criterion carries evidence, a cited line not on the CV is refused, the weights reweigh over the criteria present |
| J4 | **Built 2026-12-18.** The split (§4): each person is assigned v5 or v6 for good (`arm_of`); both paid by the person as today; free help only for Shivam's list (none named yet); C2 takes the panel's count (§3.3) | Both arms writing; §4's table read weekly with `scripts/judge_split.py` |
| J5 | Switch for everyone, once §4 passes. `MatchEval.verdict` on `fit_bar` and C2 (§3.4). The card, the Apply window and the digest show `fit_bar.shown` (7.4 out of 10); criteria chips with their evidence on tap; pay beside the number. DECISIONS APPLY1 restated as "≥ 7.0 of 10 (the same line as 3.5 of 5)" and MATCH1 as "Match is shown out of 10" | Desktop and 375px screenshots; the north star unchanged on the day |
| J6 | Retire: v5 part fields leave the prompt, parse and schema reads; the dead overlap floor goes. The part columns are dropped later, only on Shivam's yes | No reader of `culture_fit`, `risk_score` or `comp_fit` left in code |

**Order and the JD8 gate.** Shivam chose to wait for the eval before building
(JD8). J0 needs no code and runs first. The split in §4 needs v6 judging real
people, which needs J1–J3 built, so after J0 the next step is his yes to build
J1–J3 switched off (decision JD9). J1 does not ship alone.

---

## 7 · What this is not

- **Not a new ranker.** Triage, the pool and the order of judging are untouched.
- **Not a re-rate of the platform.** v6 reaches each person when they return.
- **Not a change to the bar.** 7.0 of 10 is 3.5 of 5.
- **Not a second "proved".** The coverage panel stays the authority on proof
  for a job that has one.
- **Not pay as a filter.** Pay shows beside the number and never lowers it.

---

## 8 · Decisions

**Decided by Shivam, 2026-12-18:**

1. **JD1 · Scale: out of 10.** Shown with one decimal (`7.4`); kept 0–100
   inside the code (§3.1). The card changes from 70 to 7.0 at J5.
2. **JD2 · Weights: role 40, must-haves 35, level 15, growth 10**, reweighed
   over the criteria present.
3. **JD3 · Pay beside the score, not in it.**
4. **JD4 · Lines: 7.0 (worth applying) and 8.0 (lead with it)**, exactly today's
   3.5 and 4.0, so no count moves on the day.
5. **JD5 · No free money.** In his words: if judgments run for users, the
   equivalent coins are deducted; Myro decides who deserves free help. So no
   separate paid test run: the comparison happens inside judgments people pull
   and pay for (§4).
6. **JD6 · Labels from how people use the job list**, not a labelling session
   (§4).
7. **JD7 · A suspicious posting is hidden entirely** (a fourth Admission bar,
   §3.2).
8. **JD8 · Wait for the eval before building.** J0 first; see JD9.

**Open:**

9. **JD9 · Build J1–J3 switched off, so the split can run?** The behaviour eval
   can only compare v5 and v6 once v6 judges real people. J0 says v5's order is
   sound on others' lists (AUC 0.969, on 9 actions) and weak on the pilot user's
   (0.749). *Recommended:* yes. The split's bar is "not worse" for others and
   "better on the pilot user's list", with evidence on every v6 number.
10. **JD10 · Who gets free judging during the split?** *Proposed:* the pilot
    user's run only. Golden-list members during the hunt pilot are the other
    candidate.
11. **JD11 · The ×.** J0: it works in code and is barely used (bursts from one
    person; none on judged jobs in 90 days). *Recommended:* run the owed QA
    click first. If it writes, leave the control alone and take the explicit
    "no" from the pilot's daily use instead of redesigning the card on this
    little evidence.
