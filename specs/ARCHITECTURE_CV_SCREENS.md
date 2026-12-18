# CV screens: a home for leadership, outcome vs size, and the nine checks

**Build spec for Gemini (code). Architecture by Claude, 2026-12-18.** Backlog
#48, #51, #54, all specified in [PRD_CV_GOLD_STANDARD.md](PRD_CV_GOLD_STANDARD.md)
and parked as Tier B until now. Read that PRD first; this file decides how to
build it, in four slices.

> **VERIFY IN CODE before building.** Paths below are from `1dbb6d78`. If a slice
> is already built, say so and stop. One slice = one commit on `main`, the six
> gates in CLAUDE.md green, `git add` only your own files (never `-A`), and the
> same commit updates the L3 row in BACKLOG.md.

## House rules that bite here

- **No model call in any check.** Every screen and the classifier are pure
  functions. A check that needs a model does not belong in this spec.
- **A false flag costs more than a missed one.** When unsure, do not flag.
- **Never backfill.** Existing CVs are not rewritten; a finding appears when the
  person next opens their CV, and they act on it.
- **Tests through the interface:** given this CV, these findings, with these
  messages. No source greps. Backend tests that touch Supabase use
  `tests/supabase_fake.py`.
- **UI items close only with desktop + 375px screenshots.** Copy: three words or
  fewer for labels, written to the reader (see `marketing/BRAND.md`).
- **Delete on the way past:** if a slice makes code unreachable, remove it in the
  same commit.

## 0 · What exists (verified 2026-12-18)

| Piece | Where |
|---|---|
| Writing checks, incl. "Unquantified impact" (a digit test) | `frontend/components/cv/builder/content-checks.ts` (`isUnquantified`, category `unquantified`, weight 3), explainers in `content-check-explainers.ts`, severity in `cv-severity.ts` |
| Closed six-section list | `backend/app/services/cv_section_order.py` `SECTION_KEYS`; `frontend/lib/cv/section-order.ts` `SECTION_KEYS` |
| CV parser schema (no leadership/achievements key) | `backend/app/services/cv_parser.py`, the two JSON schemas in its prompts (~line 329 and ~750) |
| Honesty primitives to reuse, not copy | `backend/app/services/cv_rewrite.py`: `plain_text`, `_numbers_in`, `_entities_in`; `backend/app/services/cv_claims.py` for claims a person settled |

**Live evidence for #48:** a real master CV's Summary held "Operations Head of a
national fest… state-level basketball; Armed Forces Scholarship". The parser had
no other key for it, so the first section that accepts prose took it, and
tailored versions then dropped it.

## S1 · #48 — Achievements & leadership get their own section (Built 2026-12-18)

1. Add `achievements` to both `SECTION_KEYS`, after `education`. Shape on
   `cv_structured`: `achievements: list[str]` (one line each). An optional
   `section_titles: {key: str}` lets a person rename any section ("Leadership");
   default heading "Achievements".
2. Parser: add `achievements` to both prompt schemas — positions of
   responsibility, leadership, awards, scholarships, sports, competitions — and
   narrow `summary` to "a profile paragraph about the person's work, else null".
3. Grep every reader of `SECTION_KEYS` and of `cv_structured` sections (compose,
   `render_deterministic`, PDF/DOCX, the sheet, editors desktop and phone, section
   reorder, the weave's carry-through). Each must render, keep and reorder
   `achievements`. The #47 rule holds: no rewrite may drop a section it does not
   understand.
4. **Forward pass for existing CVs:** a writing-check finding, category
   `misplaced-section`, when the Summary has two or more sentences matching
   leadership/award patterns (positions held, captain, head, scholarship,
   state-level, rank, winner). One tap moves those sentences to Achievements on
   that CV. Nothing moves without the tap.
5. Tests: parse fixture with a leadership block lands in `achievements`; compose
   and PDF carry it; reorder accepts it; the finding fires on the evidence above
   and not on a normal profile summary.

## S2 · #51 — "says how big, not what changed" (Built 2026-12-18)

1. New pure module `frontend/lib/cv/outcome-classifier.ts`:
   `classify(line) → "outcome" | "scope" | "none"`.
   - **outcome:** a change verb with a figure (cut, reduced, grew, increased,
     saved, lifted, doubled, won, signed, achieved), a percentage change, a
     currency or count delta, a "from X to Y" pair, an adoption or target hit
     ("100% achieved").
   - **scope:** a figure attached to a countable thing with no change — team or
     client counts ("SPOC for 50+ clients"), framework levels ("five-level"),
     events, participants, years, a bare year ("2030 point of view"), an
     inventory total.
   - **none:** no figure (the existing `unquantified` finding keeps that case).
   - Anything the rules cannot place is **outcome** (generous).
2. New finding category `scope-only`, message "This says how big it was, not
   what changed." with its own weight (2) and explainer. Do not widen
   `isUnquantified`: the two failures need two different sentences.
3. Fixture table, weighted to lines that must NOT be flagged:
   - scope: "Built a five-level maturity framework for EV charging platforms." ·
     "Single point of contact for 50+ enterprise clients." · "Ran 70+ events for
     30,000+ visitors." · "Authored the 2030 robotics point of view."
   - outcome: "Cut client costs ~20% with expense KPIs." · "Took revenue from
     ₹10L to ₹2Cr in a year." · "Personal target of €500K, 100% achieved." ·
     "Signed $2M+ in multi-year contracts." · "Cut bounce rate 15% in two weeks."
   - none: "Presented the roadmap to the CEO."

## S3 · #54 — the nine screens, plus one (Built 2026-12-18)

Pure functions in `frontend/lib/cv/screens.ts` returning findings in the same
shape as `runContentChecks`, so the rail renders them with no second path. JD
screens run only on a job's CV, never on the master.

| # | Screen | Fires when | JD? |
|---|---|---|---|
| 1 | Location | the job's city is neither the CV's location nor a stated "open to" city | yes |
| 2 | Header title | the title under the name matches no role on the CV | no |
| 3 | Overlap | two roles overlap by more than 3 months and neither is marked concurrent | no |
| 4 | Restated figure | the same figure appears in 2+ lines of different roles or 3+ lines overall | no |
| 5 | Contradicted figure | a figure differs from the same line in the person's previous CV version | no |
| 6 | Duplicate win | two lines under different roles share most of their content words | no |
| 7 | Course as cert | a "certification" names a course, MOOC or platform course | no |
| 8 | Stale period | "in N months/weeks" inside a role longer than N + 6 months | no |
| 9 | Unanswered ask | a JD must-have term appears nowhere on the CV (reuse the coverage panel's gaps, do not recompute) | yes |
| 10 | Years claimed | a summary or title claims more years ("6+ years") than the roles' dates add up to | no |

Screen 10 is new: a real CV said "6+ years" while its dates summed to five, and
recruiters in India compute total years from the dates.

Screen 5 needs the previous version's text; read it from the versions list the
CV page already loads. If none is loaded, skip the screen and say so.

## After S3

Gemini's next build is B1–B3 of [ARCHITECTURE_JUDGE_BUILD.md](ARCHITECTURE_JUDGE_BUILD.md)
(approved by Shivam 2026-12-18), in that order.

## S4 · later, not in this spec's slices

- The separate **Quality** number beside Match (PRD "two scores"). Build it once
  S2 and S3 are live and their findings have been seen on real CVs.
- Tailor with Mentor on phones (BACKLOG L3, intern).

## Done when

Each slice: its tests green, the six gates green, desktop and 375px screenshots of
the rail showing the new findings on the QA account, the L3 row updated.
