# One home: Jobs and Collections become one page with two rails

**Architecture spec #73. Written 2026-12-02, decided 2026-12-03 in a grill, from a design
session with Shivam (three mockups, 2026-12-02) and a code walk.**

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`. One chunk = one
> commit on `main`, six gates green, `git add` only your own files. Load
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

**Also from the 2026-12-02 front-end review:**

- **One search box.** "Run Myro Search · Free" banner, the "Myro Search" button,
  Collections' "Search again" and "Paste a job" / "Add a job" become one search
  box plus one Add a job button. The "47,505 new roles" count becomes a line under
  the box.
- **Three text colours.** Primary, secondary, accent. Amber means warning only;
  today it also marks missing skills and the verdict ring.
- **Company logos** on every card, a grey letter as the fallback (today a
  coloured letter tile, `feed-card.tsx` `logoStyle`). No logo or company-domain
  column exists in the database (checked 2026-12-02); the source is Q2.
- **Icon-only controls get a word** (the eye-slash that opens hidden jobs).
- **Skills read as people say them:** "Python", not "Python (Programming
  Language)". Skill demand shows the skills the person's target roles ask for, not
  the city's top skills (a GTM person was shown Python, SQL, Software Development).
- **The haze between cards** (shadows plus the light field) goes from this page;
  Q3 decides the light field.
- **New code on this page uses tokens and classes, not inline `style={{}}`.**
  1,368 inline style objects today are why spacing and radius drift (`SkillChip`
  radius 10 against tokens 4/6/8).

**H0 before H4 — find which number is wrong.** The live card showed 84 "Worth
it" beside "0 of 8 skills", and "Automotive Manufacturing" as a skill to close
for a private-equity Engagement Manager role. Either the skill count misses the
CV's skills or the gap list is wrong; root cause first (CLAUDE.md), then the
display rule. Cross-check with #60, which owns whether a skill tag should exist.

**H0 answer (2026-12-04).** The 84 is right: it is the judge's 4.2 of 5, read
from the whole post and the whole CV. "0 of 8" is wrong because the job's tags
are wrong. On Zinnov's "Engagement Manager - Services & PE" the tagger found 38
skills, Private Equity and Due Diligence among them, and kept the 12 with the
longest names (`skill_extraction.py`, per-zone sort on name length), so
"Transformation (Genetics)" and "International (SEO Software)" (bare-word
collisions) and "Automotive Manufacturing" (commas erased, so "Automotive,
Manufacturing" reads as one name) won. The fix is #60's, not this page's, with
Shivam's design: an allowed set of Lightcast areas per job from its industry and
its function, generic skills only when the title and requirements name them,
and forward only (old tags leave as their listings close). This page still owes
the display rule in H4: one verdict per card.

**Rejected, so nobody rebuilds it:** the list-plus-detail split (LinkedIn's job
search layout). Shivam, 2026-12-02: "did not like this at all"; the continuous
feed with both rails replaces it. **Claude Design:** not used; every piece already
exists in code, so this is built here.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **H1** | The page: three columns, both rails moved in, ribbon tabs reading the existing stage data. Old routes redirect. | `/market` and `/collections` both land here; `check:reach` green. **On `main` 2026-12-04:** `?tab=saved\|tailored\|applied`, desktop `/collections` forwards to the tab that holds the job (`home-tabs.ts`); the phone keeps its Collections surface and tab until H5 |
| **H2** | One card for all four tabs, button by stage. | Each tab's main button is right; Desk reachable under Reach. **On `main` 2026-12-05:** `StageActions` + `stage-move.ts` (Tailor CV → Apply → Prep for interview, by the job's own stage, so a tailored job in the feed also offers Apply); the feed card carries the Why · Skills · Reach · JD rail (skills counted from the feed row, as the face counts them; "why" from the matches row); the Desk sits under Reach, the strip above the list is gone. The phone's cards keep their own until H5 |
| **H3** | Filters row, including Companies you follow (needs #72 M0 for content). | Filter narrows to followed companies; rail chip applies it. **On `main` 2026-12-05:** one always-open search box + Add a job; the new-roles count is a line under it with the one Run Myro Search; filters row = lanes · Filters · Companies you follow (`?following=1`, matched on followed names, absent until you follow one) · Hidden (now worded). A followed company tapped in the rail sets the filter and the box in one URL write and opens Picked for you from any tab. The phone keeps its controls until H5 |
| **H4** | Card content fixes and the mono/caps sweep with its drift counter. | Counter at 0, gate fails when one is reintroduced. **H4a on `main` 2026-12-07** (card content): one verdict per card (warning, else ring, else count; no tick at zero); skills you have first; picks hold no flagged posting and one job per company, the rest just past the divider (`top-picks.ts`, both skins); plain skill names (`skill-name.ts`); amber for warnings only (verdict and missing skills in the three text colours); grey letter logo with the logo slot; no card shadows on One Home; skill-demand bars a share of the widest row. **H4b on `main` 2026-12-07:** One Home's files are one font and sentence case (`oneHomeMonospace` and `oneHomeSpacedCaps` held at 0; `monospaceFont` and `spacedCaps` ratchet the rest down; Myrology exempt, the printed CV counted until decided on its own); the light dawn field removed product-wide with `LightFieldDriver` and `antipodal-sun`, light shadows fixed; ANTI_SLOP 31 → removed, one slot free |
| **H4c** | Skill demand for the person's target roles, not the city's top skills. | The rail shows what the target families ask for, with employer counts. Needs a role-family dimension in the demand snapshot (`skill_demand_snapshot` keeps only each city's top 12), so it is a backend read path: `/read-path-perf` first |
| **H5** | 375px: left rail becomes a one-line strip (score + next move) above the feed, right rail drops below it. | Walked at 375 on a real phone (Shivam) and in the browser. **On `main` 2026-12-09, walked at 375 in the browser:** the phone gets One Home (same card, ribbon, filters); the strip is score + the first next move; the market rail sits below the feed; bottom nav Jobs · CV · Preparation; `/collections` forwards on every screen; the score left the phone's top bar. Retired: the swipe Jobs surface, the phone Collections surface, `MobileFeed`, the phone skeletons, `ScoreChip`, `heroFor`/`verdictMove`, the snackbar. **Real-phone walk owed (Shivam)** |

## 4 · Questions, closed in the 2026-12-03 grill

- **Q1 · The URL. Closed 2026-12-03 (Claude, technical):** `/market` stays the
  page (most links point there); `/collections?…` redirects to its tabs.
- **Q2 · Where logos come from. Closed 2026-12-03:** the scraper saves each
  company's logo once, when it reads the career page, into Supabase (a
  scraper-repo change). Free, and nothing outside Myro is called when a card is
  viewed. A grey letter until a company has one.
- **Q3 · The light field. Closed 2026-12-03:** it goes, across the product.
  Shivam: LinkedIn, Naukri and Indeed don't do it, and it looks "very sad or very
  stupid". Flat `--tm-bg`. Built in H4; the same commit moves ANTI_SLOP item 31
  from LOCKED to removed and frees its budget slot. **The dark starfield stays**
  (Shivam, same day): only the light dawn field (`design-tokens.css`, "Dawn
  field") goes. Myrology's drifting field stays too (its own product line).
