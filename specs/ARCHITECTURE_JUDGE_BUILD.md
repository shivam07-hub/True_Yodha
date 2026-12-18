# The judge, finished: one seam, one re-read mark, then the switch

**Build spec for Gemini (code). Architecture by Claude, 2026-12-18.** This takes
[ARCHITECTURE_JUDGE_CRITERIA.md](ARCHITECTURE_JUDGE_CRITERIA.md) from J4 to the
end. Read that spec's §3 (the design) and §4 (the split) first. This file says
how to build what is left, in five slices.

> **VERIFY IN CODE before building.** Paths are from `e17a3203`. If a slice is
> already built, say so and stop. One slice = one commit on `main`, the six
> gates in CLAUDE.md green, `git add` only your own files (never `-A` or `.`).
> **BACKLOG:** the judge has no BACKLOG row today (the board is capped at five).
> Each slice's commit updates this file's status line and the J-row in
> ARCHITECTURE_JUDGE_CRITERIA §6 instead. If Shivam adds a BACKLOG row, that row
> moves in the same commit too.

## Gates: what may start when

| Slice | May start |
|---|---|
| B1, B2, B3 (refactors) | **Approved by Shivam 2026-12-18:** start once S1–S3 of [ARCHITECTURE_CV_SCREENS.md](ARCHITECTURE_CV_SCREENS.md) are on `main`. They change no number anyone sees. Build in order: B1, then B2, then B3. |
| B4 (J5, the switch) | **Only after** the split passes the table in ARCHITECTURE_JUDGE_CRITERIA §4 (read with `backend/scripts/judge_split.py`, weekly) **and** Shivam says switch. Not before, whatever the calendar says. |
| B5 (J6, retire v5) | Only after B4 has been live for 7 days with no stored v5 verdict left on anyone's shown list. Dropping the database columns is Shivam's yes alone (destructive). |

## House rules that bite here

- **The split is live (50% of people on v6).** A refactor that changes any eval
  key, by even one byte, marks every list stale and re-charges people a coin per
  re-read. B1–B3 must leave every key byte-identical. The golden values below
  are the test.
- **Never backfill.** No slice re-judges stored verdicts in bulk. A person's
  list is re-read only when they come back (Verdict Currency, ADR-0027).
- **Coins do not move.** 1 coin per written verdict (`judgment_meter`), deduped
  by `(user_id, job_id, eval_context_hash)`. No slice adds a charge, a refund
  or a free path.
- **The lines do not move.** 7.0 and 8.0 out of 10 (`fit_bar.QUALIFIED = 70`,
  `fit_bar.LEAD = 80`), exactly the old 3.5 and 4.0. Only `fit_bar` holds them.
- **The north star does not move on any slice's day.** Run
  `backend/scripts/loop_reach.py` before and after; the NORTH STAR line must
  print the same people and applications.
- **Tests through the interface.** No source greps, no SQL text checks
  (ADR-0028). Backend tests that touch Supabase use `tests/supabase_fake.py`.
  Tests run on v5 by default (`tests/conftest.py` `judge_split_on_v5`); a test
  that needs v6 sets `judge: "v6"` on its profile or opens the split itself.
- **Delete on the way past.** A slice that leaves a function unreachable
  removes it in the same commit.
- **Public repo.** No user ids, names, emails or private figures in code,
  tests or this file.

## 0 · What exists (verified 2026-12-18 at `e17a3203`)

| Piece | Where |
|---|---|
| The scale and the lines | `backend/app/services/matching/fit_bar.py`: `QUALIFIED`, `LEAD`, `WORTH_IT`, `BULLSEYE`, `fit`, `shown`, `stored`, `mirror`, `qualified`, `lead`, `at_least` |
| Judge v6 (criteria, scored in code) | `backend/app/services/matching/judge_criteria.py`: `PROMPT_VERSION = "v6-criteria"`, `arm_of`, `SPLIT_SHARE_PERCENT = 50`, `active_for`, `build_system_prompt`, `job_message`, `reading`, `evaluate_job`, `panel_landed`, `PANEL_LANDED_MARK` |
| Judge v5 and the seam | `backend/app/services/llm_ranker.py`: `PROMPT_VERSION = "v5-jd-reflection"`, `build_system_prompt`, `evaluate_job`, `parse_eval`, and the seam `prompt_version`, `judge_prompt`, `judge_job`, `evaluate_all`; persistence `verdict_columns` and the batch persister |
| Helpers v6 borrows from v5's module | `llm_ranker.candidate_brief`, `career_goal_of`, `extract_json`, `shared_fields`, `TITLE_ONLY_JD`. v6 imports `llm_ranker` at the top; `llm_ranker` imports `judge_criteria` inside functions to dodge the cycle |
| Who is on which judge | `backend/app/services/matching/targeting.py`: `TargetingBrief.ranking_profile()` stamps `judge` from `judge_criteria.arm_of(user_id)` |
| The re-read key | `backend/app/services/onboarding_service.py`: `eval_context_key(profile)` (hashes `llm_ranker.prompt_version(profile)`, baseline, title, seniority, location, `known_facts`) and `context_key(profile)`. Imported by 10 app files and 15 test files |
| Verdict Currency | `backend/app/services/matching/verdict_currency.py`: `for_profile`, `VerdictCurrency.of`, `READ_WITHOUT_TEXT_MARK = "~"`, `read_without_text` |
| Re-read marks, written in three places | the database trigger `private.reread_verdicts_when_text_lands` (`~text-landed`, migration `20261211120000`); that migration's one-off `~title-only`; `JobsRepository.mark_verdict_reread_owed` called by `judge_criteria.panel_landed` (`~panel-landed`). Read by `JobsRepository.get_verdicts_read_without_text`, `feed_warm`, `list_reread` |
| The number people see | `backend/app/schemas/jobs.py` `MatchEval.match_score` (0–100, `fit_bar.fit`) and `MatchEval.verdict` (Strong still needs `overlap_score >= 40`, a floor that fires on almost nothing) |
| The digest's number | `backend/app/services/golden_digest.py` line ~232: `" · {fit}% fit"` |
| Frontend readers of the number | `frontend/lib/jobs/match-verdict.ts` (`matchFitScore`), `frontend/lib/jobs/card-view.ts`, `frontend/components/collections/collection-rows.tsx`, `frontend/components/mission-control/mission-hero-rail.tsx`, `frontend/lib/api.ts` types. Grep `match_score` for the rest |
| v6's columns on the API | **Not there yet.** `user_job_matches.fit_score` and `.criteria` exist (migration `20261218120000`) but no repository select, `MatchEval` field or `api.ts` type carries them |
| v5's part columns still read | `role_fit`, `comp_fit`, `growth_fit`, `culture_fit`, `risk_score` in `repositories/jobs.py`, `schemas/jobs.py`, `services/job_projection.py`, `llm_ranker.py`, `matching/on_demand.py`, `matching/judge_criteria.py`, `frontend/lib/api.ts` |

**Golden keys** (computed on `e17a3203`; B1–B3 must reproduce them exactly).
Profile: `{"baseline_version_id": 7, "target_role_titles": ["Pre-Sales Manager"],
"target_seniority": "senior", "preferred_locations": ["Bengaluru"],
"known_facts": ["aspiration: lead pre-sales"]}`

| Key | Value |
|---|---|
| eval key, `judge: "v5"` | `fd85437a24e41b216b39203577cdb9de053a0eaa33f4200a05c6571da0b7a18a` |
| eval key, `judge: "v6"` | `7db36771e71da560c82e81762f37324d63a17bc0e34ac7050c95df1ae06b1a82` |
| direction key | `262eff419320ada5c6870282e8d84a6d8828705f72e3ca782396458404a9feff` |

## B1 · The re-read keys live with Verdict Currency

**Why.** The key that decides whether a stored verdict is still the answer is
the judge's business, but it lives in `onboarding_service`, which imports
`llm_ranker` inside a function to avoid a cycle. Verdict Currency already owns
the answer "is this verdict current"; it should own the key that answers it.

1. Move `eval_context_key`, `context_key`, `eval_matches_context` and their
   private helpers (`_key_title`, `_key_location`) from
   `backend/app/services/onboarding_service.py` into
   `backend/app/services/matching/verdict_currency.py`, as `eval_key(profile)`,
   `direction_key(profile)` and `eval_matches(row, key)`. Keep the docstrings;
   they carry the reasons.
2. Update every importer (10 app files, 15 test files; grep
   `eval_context_key\|context_key(\|eval_matches_context`). No re-export shim
   left in `onboarding_service`.
3. Keep the rule in `verdict_currency`'s docstring: readers never compare the
   two hash columns themselves. The keys are exported for the **writers** (the
   persisters and the meter), which must stamp rows with them.
4. **Tests:** a new test in `tests/test_verdict_currency.py` asserts the three
   golden values above. `tests/test_context_keys.py` moves its imports and
   otherwise passes unchanged.

**Done when:** the golden test passes; no `onboarding_service` symbol named
`*context_key*` remains; the six gates are green; `loop_reach.py` prints the
same north star.

## B2 · One writer for "re-read owed", with named reasons

**Why.** "This verdict is owed a re-read" is written as text appended to a hash
column in three places (a trigger, a migration, a repository method). The
constant is still called `READ_WITHOUT_TEXT_MARK` although it now also covers
panels. A fourth reason would be a fourth copy.

1. In `verdict_currency.py`: rename `READ_WITHOUT_TEXT_MARK` to `REREAD_MARK`
   (value stays `"~"`) and `read_without_text` to `reread_owed`. Add
   `RereadReason = Literal["title-only", "text-landed", "panel-landed"]` and
   `owe_reread(repo, user_id, job_id, reason)`, which calls the repository to
   append `f"~{reason}"`. It is the only Python writer of a mark.
2. `judge_criteria.panel_landed` calls `verdict_currency.owe_reread(...,
   "panel-landed")`; delete `PANEL_LANDED_MARK`.
3. Rename `JobsRepository.get_verdicts_read_without_text` to
   `get_verdicts_reread_owed`; update `feed_warm` and `list_reread`. The
   repository's `mark_verdict_reread_owed` keeps its behaviour (append once, skip
   a row already marked, skip when there is no verdict).
4. **The trigger stays in SQL** (it fires on a `jobs` update no Python sees).
   Add one line to `owe_reread`'s docstring naming the trigger as the second
   writer and the reason it writes (`text-landed`). No migration in this slice.
5. **Tests:** `owe_reread` through the shared fake (mark appended once; already
   marked left alone; no verdict, no write); `reread_owed` true for each reason
   string; the existing `test_judge_criteria` panel tests pass with the new
   names.

**Done when:** `grep -rn "READ_WITHOUT_TEXT\|read_without_text\|PANEL_LANDED_MARK"
backend/app` is empty; the gates are green; no stored hash changes (this slice
writes no rows on deploy).

## B3 · One Judge seam with two adapters

**Why.** Which judge a person is on is checked three times in `llm_ranker`
(`prompt_version`, `judge_prompt`, `judge_job`). v6 reaches into `llm_ranker`
for five helpers and `llm_ranker` reaches back into v6 inside functions. With
two real adapters, this is a real seam, and B5 should be "delete one adapter".

1. New module `backend/app/services/matching/judge.py`:
   - `class Judge(Protocol)`: `version: str`;
     `system_prompt(profile) -> str`;
     `async judge(job, system_prompt, provider, profile) -> ModelOutcome`.
   - `judge_for(profile) -> Judge`: v6 when `profile["judge"] == "v6"`, else v5.
     This is the only place the arm is read.
   - `evaluate_all(...)` and `judge_one(...)` move here from `llm_ranker`
     (same signatures, same behaviour, same `gate_verdict` call).
2. New module `backend/app/services/matching/judge_brief.py` holds what both
   judges put in front of the model: `candidate_brief`, `career_goal_of`,
   `extract_json`, `shared_fields`, `TITLE_ONLY_JD`. Moved, not copied.
   `judge_criteria` imports this, never `llm_ranker`.
3. Adapters: `llm_ranker` exposes a `V5` object (its `build_system_prompt`,
   `evaluate_job`, `PROMPT_VERSION`); `judge_criteria` exposes `V6`. Delete
   `llm_ranker.prompt_version`, `judge_prompt`, `judge_job`, and
   `judge_criteria.active_for`.
4. `verdict_currency.eval_key` hashes `judge.judge_for(profile).version`.
   Callers move: `ranking.rank_one`, `feed_warm`, and the tests that monkeypatch
   `llm_ranker.evaluate_all` (`test_feed_warm`, `test_ranking_facade`,
   `test_judgment_meter`, `test_llm_ranker`, `test_provisional_match`,
   `test_workflow_seams`, `test_judge_criteria`) now patch
   `judge.evaluate_all`.
5. `llm_ranker` keeps v5's prompt and parse and the persistence
   (`verdict_columns`, the batch persister). Nothing in it imports
   `judge_criteria`.
6. **Tests (through `judge_for`, one contract run against both adapters):**
   a well-formed answer gives an `ok` outcome with `overall_score` set; an
   empty answer is `malformed`; a provider failure is `unavailable`; `version`
   equals the module's `PROMPT_VERSION`. Plus: the golden keys from §0 still
   hold; a v6 profile through `evaluate_all` writes `fit_score` and `criteria`
   via `verdict_columns`.

**Done when:** no lazy import between `llm_ranker` and `judge_criteria` in
either direction; the arm is read only in `judge.judge_for`; the golden keys
hold; the gates are green; the north star is unchanged.

## B4 · J5: everyone on v6, the number out of 10

**Gate:** the split passes ARCHITECTURE_JUDGE_CRITERIA §4 **and** Shivam says
switch. Claude reads the split and writes the go/no-go; Gemini does not judge it.

1. `judge_criteria.SPLIT_SHARE_PERCENT = 100`. Every v5 person's list now reads
   stale and is re-read as they return (1 coin each, as on any version bump).
   That cost is accepted in the criteria spec §5; do not add a free path.
2. **Carry v6 to the API:** add `fit_score` and `criteria` to the
   `user_job_matches` selects in `repositories/jobs.py` that feed `MatchEval`,
   to `MatchEval` in `schemas/jobs.py`, and to `frontend/lib/api.ts`.
   `MatchEval.match_score` stays 0–100 inside the code (the sort and every
   reader keep working).
3. **The verdict words** (`MatchEval.verdict`, criteria spec §3.4): Strong =
   fit ≥ `fit_bar.LEAD`, at least half the must-haves proven (from `criteria`),
   level not incompatible. Worth it = fit ≥ `fit_bar.QUALIFIED`. Stretch below.
   Delete `_VERDICT_STRONG_OVERLAP_FLOOR`. A pre-v6 row (no `criteria`) keeps
   today's rule until it is re-read.
4. **Display out of 10, one decimal**, through one function: add
   `fitShown(score)` in `frontend/lib/jobs/match-verdict.ts` mirroring
   `fit_bar.shown` (`(score / 10).toFixed(1)`). The job card, the Apply window
   and Collections render it; none divides on its own. Backend: the digest line
   becomes `" · {fit_bar.shown(...)}"` (no "% fit").
5. **Why, on tap:** criteria chips on the card's detail (`Target role` ·
   `4 of 5 must-haves` · `Level fits`), each opening its evidence (the JD line,
   the CV line). Labels three words or fewer; no paragraph explaining the
   formula. Pay stays beside the number, never in it.
6. **DECISIONS.md:** restate APPLY1's bar as "≥ 7.0 of 10 (the same line as 3.5
   of 5)" and MATCH1 as "Match is shown out of 10".
7. **Tests:** `MatchEval` on a v6 row gives the new verdict words at 69/70/79/80;
   a pre-v6 row gives today's words; `fitShown(74) === "7.4"`; the digest line
   reads `· 7.4`; frontend card test renders `7.4` and the chips.

**Done when:** desktop and 375px screenshots of the card, the Apply window and
the digest show `7.4`-style numbers and the chips (QA account); `loop_reach.py`
prints the same north star as the day before; the gates are green.

## B5 · J6: retire v5

**Gate:** B4 live for 7 days and no stored v5 verdict left on anyone's shown
list (Claude checks this in the database and says go).

1. Delete the v5 adapter: `llm_ranker.build_system_prompt`, `evaluate_job`,
   `parse_eval`, `PROMPT_VERSION`, and `judge_criteria.arm_of` /
   `SPLIT_SHARE_PERCENT` (everyone is on v6; `judge.judge_for` returns v6). The
   conftest fixture `judge_split_on_v5` goes with them. `TargetingBrief` stops
   stamping `judge`.
2. Stop reading the five part columns (`role_fit`, `comp_fit`, `growth_fit`,
   `culture_fit`, `risk_score`) in every file listed in §0, frontend types
   included. v6 stops writing them as `None`.
3. **Do not drop the columns.** Write the drop as a separate migration file for
   Shivam to approve; it is destructive.
4. **Watch the keys:** removing the arm changes what the eval key hashes. Keep
   the v6 key byte-identical (hash the same `"v6-criteria"` string in the same
   position) or every list reads stale a second time. The golden `judge: "v6"`
   value in §0 is the test.

**Done when:** no reader of the five columns is left in code; the golden v6 key
holds; the gates are green; the north star is unchanged.

## What this is not

- Not a new ranker: triage, the pile and the order of judging are untouched.
- Not a re-rate of the platform: every list moves when its person returns.
- Not a change to the lines, the coin price or who pays.
