# Newsletter queue

Set 2026-10-15. Push the first row. When it ships, delete that row in the same
commit. Issues 1–27 are already in `frontend/content/newsletter/issues`. The next
new number is 33.

Every row is a chapter of the Myro India Jobs Report
([INDIA_JOBS_REPORT.md](INDIA_JOBS_REPORT.md)). `Myro Newsletter/` is gitignored.
The paths below are on this machine.

| Order | Issue | Chapter | Piece | Source | Before it ships |
|---|---|---|---|---|---|
| 1 | **31** | 4. The career ladder | What MBA graduates with 0–5 years should do: who hires them, where, and the skills they name. Issue 027's method on the business band (22,890 openings in the 1 Dec scrape). | The first all-band snapshot (owed, [INDIA_JOBS_REPORT.md](INDIA_JOBS_REPORT.md)) | Shivam named it as the next article, 2026-12-01. Angle, chart and heading agreed before drafting. |
| 2 | **32** | All five | The India Jobs Report, December 2026: the baseline edition. Numbered key findings by chapter, with WEF's say-and-post pairs. | The December snapshots | The edition's template. Shape agreed with Shivam first. |
| 3 | **30** | 3. Which skills are rising | A year after India's privacy rules, 10 of 292 technology-risk roles name the law. | Same snapshot as 26 (`Myro Newsletter/data/issue-026/laws27.py`) | Kept in draft (Shivam, 2026-11-17). Heading agreed; the chart is not. Before drafting, also count roles that describe India's law without naming it (Data Protection Board, Indian data protection law). |
| 4 | **28** | 2. Which jobs are growing | Where to apply inside the banks | `Myro Newsletter/scaffolds/2026-06-banks-out-hiring-tech-boom.mdx` | The file still says issue 13. Issue 13 is already live. The pillar is already issue 9. Spoke only. No provenance section: the source line sits under the chart ([NEWSLETTER_SAMPLES.md](NEWSLETTER_SAMPLES.md)). Heading signed 2026-11-15 on link counts: "Four in five bank openings are at Axis Bank or Kotak Mahindra Bank" (32,265 of 40,024, cut 14 Nov). Do not draft until the chart says whether a number is a link or a unique role. The unique-role fold is the scraper item in [BACKLOG.md](../BACKLOG.md). LinkedIn and Instagram ship in the same pass, when the issue is done. |
| 5 | **29** | 1. What moves hiring | Finance as India's 2026 job engine | `Myro Newsletter/scaffolds/2026-06-finance-india-job-engine.mdx` | The file still says issue 14. Issue 14 is already live. Rewrite the heading as a positive sentence before drafting. |

Rows 28 and 29 rest on the June claim that BFSI out-hires tech. Re-read it on live data
before drafting: issue 25 found risk and compliance is 58.3% consulting and 33.2% BFSI.

Nothing else is queued. When an issue ships, its posts go into `/admin/growth`
([MARKETING_SCHEDULE.md](MARKETING_SCHEDULE.md)).
