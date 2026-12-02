# One home: Jobs and Collections become one page with two rails

**Architecture spec #73. DRAFT 2026-12-02, written by Claude from a design
session with Shivam (three mockups, 2026-12-02) and a code walk.**

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`. One chunk = one
> commit on `Develop`, six gates green, `git add` only your own files. Load
> `/frontend-design` and read [ANTI_SLOP.md](ANTI_SLOP.md) first. 375px must work.

---

## 1 · Why

The same job lives on two pages with two different cards: `/market` (Skip ·
Save · Tailor CV · Share, the 84 ring, "0/8 skills") and `/collections` (Why you
fit · Skills · Reach · JD, then Tailor CV · Apply). Each page has its own rail and
its own ribbon (Jobs · Internships on one, Myro found · Saved · Tailored · Applied
on the other). The person's path is jobs → CV → preparation, and the two pages
split its first step in half.

Measured against LinkedIn Jobs and iimjobs on 2026-12-02 (live DOM read): both
use one font, no monospace, no letter-spaced capitals, two or three text colours.
Myro's `/market` uses monospace in 413 places across 97 files and five spaced
all-caps labels above the fold, against its own rule "mono only on numerals".

## 2 · Decided (Shivam, 2026-12-02)

1. **One page, three columns, the LinkedIn shape.** Left rail = **you**: greeting,
   Myro Score, target roles and core skills, Your next moves
   (`MissionHeroRail`, `compact-moves.tsx`). Right rail = **the market**: Where
   these jobs come from and Add to Chrome, skill demand, followed companies
   (`PeekSurfaces`, `skill-demand-panel.tsx`). **Both rails are kept**: they are
   the product of many iterations. Rails stay narrow (about 225px left, 300px
   right at desktop) so the feed keeps its width.
2. **One ribbon that follows the person's progress:** Picked for you · Saved ·
   Tailored · Applied. The card's main button follows the tab: Tailor CV (Picked,
   Saved) → Apply (Tailored) → Prep for interview (Applied).
3. **Picked for you keeps the open feed.** Picks first, the "More roles in
   {city}" divider, then the browse feed and Read more, exactly as
   `jobs-tab.tsx` does today. No count on the tab; the feed does not stop at 12.
4. **Filters:** search, Jobs · Internships · Myro Supported (`FEED_LANES`), role,
   work mode, hide "check details", hidden jobs, Add a job, and **Companies you
   follow**. That last one is a view filter over the list, which works because
   #72 M0 puts followed-company jobs into the list. Tapping a company in the right
   rail applies it.
5. **One card everywhere:** the Collections card (Why you fit · Skills · Reach ·
   JD). Desk ("Log people you found") lives under Reach.
6. **The nav is Jobs · CV · Preparation** (+ Explore, bell, avatar). Collections
   leaves the nav; its stages are the ribbon. The NEXT pill and the score in the
   top bar go: the left rail carries both.
7. **No dead links.** `/market` and `/collections` (with any query) land on the
   right tab of the new page; `check:reach` holds it.

**Card content, from the same review (land with this spec):**

- One verdict per card. A fit number never sits beside "0 of 8 skills" or a
  "check details" warning; a flagged job is not in Picked for you. No tick at zero.
  Skills the person has come first, then what is missing.
- No monospace or spaced capitals outside numerals (add a `check:ui-drift`
  counter so it stays at zero). Sentence case for labels.
- At most one job per company in the top picks.
- Skill-demand bars encode the number or go (`SpreadBar` caps at 14 ticks, so
  every row above 14 employers draws the same bar).

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **H1** | The page: three columns, both rails moved in, ribbon tabs reading the existing stage data. Old routes redirect. | `/market` and `/collections` both land here; `check:reach` green |
| **H2** | One card for all four tabs, button by stage. | Each tab's main button is right; Desk reachable under Reach |
| **H3** | Filters row, including Companies you follow (needs #72 M0 for content). | Filter narrows to followed companies; rail chip applies it |
| **H4** | Card content fixes and the mono/caps sweep with its drift counter. | Counter at 0, gate fails when one is reintroduced |
| **H5** | 375px: left rail becomes a one-line strip (score + next move) above the feed, right rail drops below it. | Walked at 375 on a real phone (Shivam) and in the browser |

## 4 · Open question for Shivam

- **Q1 · The URL.** Recommended: keep `/market` as the page (most links point
  there) and redirect `/collections?…` to its tabs.
