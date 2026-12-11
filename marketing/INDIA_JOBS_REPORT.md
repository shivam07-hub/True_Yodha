# The Myro India Jobs Report — the golden thread
### Set 2026-12-07 by Shivam. Every newsletter series is a chapter of this report.

> This is the golden thread that ties all the other threads: which job is in
> demand, which skill is in demand, what should we learn. Let's build our own
> version of the Future of Jobs Report. — Shivam, 2026-12-07

The benchmark is the World Economic Forum's
[Future of Jobs Report 2027](https://www.weforum.org/publications/the-future-of-jobs-report-2027#key-findings).
It surveys more than 1,500 employers in 55 economies (24 million workers) on
what they expect between 2027 and 2032, and reports it in five chapters with
numbered key findings, the same metrics every edition, and economy and industry
profiles. That architecture is the level we hold ourselves to.

Our report reads the other side of the same question. WEF asks employers what
they expect. We read what India's MNCs post, on their own career pages, every
month, and count it the same way each time. The future of jobs in India shows
up in those postings before it shows up anywhere else. We still report and never
forecast ([NEWSLETTER_STANDARD.md](NEWSLETTER_STANDARD.md)): the forecast is
WEF's, the measurement is ours.

## Five chapters, mirroring WEF's

| # | WEF chapter | Our chapter | Headline measure (fixed definitions below) | The series that goes deep | The door in Myro |
|---|---|---|---|---|---|
| 1 | Macrotrends | What moves hiring | Unique roles by industry group, month on month; share of roles that name an AI skill, by industry | Hiring Heatmap (industry cuts), Boom / Layoff Watch | The jobs list |
| 2 | Jobs outlook | Which jobs are growing | Role families ranked by change in unique roles (base of 50 or more); who posts them, by employer type | Hiring Heatmap, Target Company Heatmap | Jobs that fit you |
| 3 | Skills outlook | Which skills are rising | Share of roles naming each skill: rising, steady, fading, in points; the skill change rate per role family | Skill of the Week | Gap read, Prep room |
| 4 | Job transitions | The career ladder | Roles open at each minimum year; the entry share (0–2 years); the skills that change between rungs; degree asks | Career Trajectory | Roles at your years, the tailored CV |
| 5 | Workforce strategies | How employers hire | Ghost and repost rates; share of roles with no stated minimum; how long roles stay open | Target Company Heatmap (employer cuts) | Apply on the company's page |
| P | Economy and industry profiles | City, industry and company profiles | One page per city, industry or employer on the same measures | Hiring Heatmap (city maps) | City and company filters |

Each chapter has a door in the product, so every reader who learns the market's
picture is one click from their own: the roles open at their years, the skills
their CV lacks, the CV tailored to each role.

## The 27 issues already written, by chapter

The thread was there before it had a name.

| Chapter | Issues |
|---|---|
| 1. What moves hiring | 9 banks out-hire big tech · 11 services supermajority · 16 two industries hire 5× harder |
| 2. Which jobs are growing | 1 AI hiring · 2 hiring map · 3 fintech · 4 semiconductors · 8 Siemens · 24 branch banking · 25 risk and compliance |
| 3. Which skills are rising | 12 loop engineering · 14 agentic AI · 15 your city picks your skills |
| 4. The career ladder | 13 DevOps to loop engineering · 17 fresher roles · 26 technology risk · 27 engineers, 0–5 years |
| 5. How employers hire | 22 ghost job index · 23 apply on their page |
| Profiles | 5, 6, 7 NCR · 10 Bengaluru · 18, 19, 20, 21 city and industry maps |

## Fixed definitions (one definition or none)

A number compared month to month must be counted the same way both months. If a
definition changes, the edition says so and the series restarts from that month.

- **Population.** Live postings in India (`is_active`, `listing_confidence =
  'active'`, `location_country = 'India'`), on 240+ MNC career pages.
- **Unique role.** One employer's normalised title at one stated minimum. A role
  posted in five cities counts once in national figures and once in each city's.
- **Experience.** `min_years_experience`, in bands 0–2, 3–5, 6–8, 9+. Where a
  posting offers degree routes (a bachelor's and four years, or a PhD and two),
  the bachelor's-route minimum counts.
- **A skill is named** when the posting's own text names it, after every
  sentence an employer repeats across a quarter or more of its postings is
  removed (employers with 10 or more postings). Patterns live with the
  snapshot's analysis script; never count `main_skills` raw.
- **AI skill.** GenAI / LLMs or machine learning, by the same patterns.
- **Consulting and IT services.** `industry_group` consulting and professional
  services: Deloitte, Accenture, EY, Wipro, Infosys, Cognizant, KPMG and the rest.
- **Change.** Points for shares, per cent for counts, against the previous
  month's frozen snapshot. The skill change rate is the share of a role family's
  20 most-named skills that moved two points or more in three months.

## The monthly snapshot, forward only

- After the first published scrape of each month, freeze one lean snapshot of
  every band, with posting text for skills, to `~/Myro-local/marketing/data/YYYY-MM/`.
  Offline and gitignored, like the unload archive.
- Every issue that month reads that snapshot. No post queries Supabase.
- **December 2026 is the baseline.** Engineering comes from the 1 December
  snapshot (`~/Myro-local/marketing/data/eng-0-5/`). The other bands come from the first
  full snapshot. Earlier months are never rebuilt from the archive: month-on-month
  findings start in January 2027 and year-on-year in December 2027.

## The cadence

| Rhythm | What | Shape |
|---|---|---|
| Weekly | A series issue | One chapter, one reader, in depth. Tagged with its chapter. |
| Monthly | The report's edition | Numbered key findings, one or two per chapter, each linking to the issue that went deep. The same shape every month, so a reader compares months at a glance. |
| Yearly | The India Jobs Report 2027 | Twelve snapshots, every chapter, profiles. First full edition December 2027. |

## Say and post

Each monthly edition sets at least one of WEF's employer expectations against
what India's MNCs post. Name both populations every time: WEF's figure is what
employers worldwide say they expect, ours is what MNCs in India posted on a
date. The gap is the finding; it never makes WEF wrong. Paraphrase WEF and cite
the report by name and year.

The baseline pairs, already measured:

| WEF, Future of Jobs Report 2027 (1,500+ employers, worldwide) | Myro, MNC career pages in India |
|---|---|
| 49% call early-career talent increasingly important | 9.1% of engineering roles that state a minimum take 0–2 years (1 Dec 2026) |
| 82% expect AI literacy to be used more by 2032 | GenAI is named in 13.9% of 0–2 year engineering roles and 15.7% at 3–5 (1 Dec 2026) |
| 23% still see a degree as a relevant way to assess skills | 58.2% of technology-risk roles ask for an engineering degree (Issue 026, Nov 2026) |
| 40% of workers' core skills are expected to change in five years | The skill change rate: first reading January 2027 |

## What every issue carries

1. **Its chapter**, named in the issue and in slide 1's footer: "Myro India Jobs
   Report".
2. **The month's snapshot and its date**, counted by the definitions above.
3. **One finding the monthly edition can carry** as a numbered key finding.
4. **The bridge to the reader's own picture**: the report shows the market, Myro
   shows you. Upload your CV and see the roles open at your years, what they ask
   that your CV lacks, and the CV tailored to each.

## Why this is the thread

- **Repeat.** The same chapters every month give a reader a reason to come back,
  which is step 3 of the loop.
- **Front door.** Every chapter ends at a door in the product (the table above).
- **Search.** "Future of jobs in India" and "jobs report India" are the queries;
  each edition carries `dataset` schema like the issues do.

## Owed

| What | Before |
|---|---|
| The all-band snapshot script, from `~/Myro-local/marketing/data/eng-0-5/snapshot.py` | The MBA graduates issue |
| The monthly edition's template: MDX shape and carousel spec | The December baseline edition |
