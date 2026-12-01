# Newsletter queue

Set 2026-10-15. Push the first row. When it ships, delete that row in the same
commit. Issues 1–26 are already in `frontend/content/newsletter/issues`. The next
new number is 31.

`Myro Newsletter/` is gitignored. The paths below are on this machine.

| Order | Issue | Piece | Source | Before it ships |
|---|---|---|---|---|
| 0 | **27** | Your third year more than doubles the engineering jobs open to you (engineers, 0–5 years). | `Myro Newsletter/data/eng-0-5/` (frozen 1 Dec 2026); carousel `scripts/newsletter-carousel-specs/issue-027.json` | Carousel and posts go out 1 Dec (Shivam). Issue page still to draft from the same figures. The MBA-graduates piece follows, same method on the business band. |
| 1 | **30** | A year after India's privacy rules, 10 of 292 technology-risk roles name the law. | Same snapshot as 26 (`Myro Newsletter/data/issue-026/laws27.py`) | Kept in draft (Shivam, 2026-11-17). Heading agreed; the chart is not. Before drafting, also count roles that describe India's law without naming it (Data Protection Board, Indian data protection law). |
| 2 | **28** | Where to apply inside the banks | `Myro Newsletter/scaffolds/2026-06-banks-out-hiring-tech-boom.mdx` | The file still says issue 13. Issue 13 is already live. The pillar is already issue 9. Spoke only. No provenance section: the source line sits under the chart ([NEWSLETTER_SAMPLES.md](NEWSLETTER_SAMPLES.md)). Heading signed 2026-11-15 on link counts: "Four in five bank openings are at Axis Bank or Kotak Mahindra Bank" (32,265 of 40,024, cut 14 Nov). Do not draft until the chart says whether a number is a link or a unique role. The unique-role fold is the scraper item in [BACKLOG.md](../BACKLOG.md). LinkedIn and Instagram ship in the same pass, when the issue is done. |
| 3 | **29** | Finance as India's 2026 job engine | `Myro Newsletter/scaffolds/2026-06-finance-india-job-engine.mdx` | The file still says issue 14. Issue 14 is already live. Rewrite the heading as a positive sentence before drafting. |

Rows 28 and 29 rest on the June claim that BFSI out-hires tech. Re-read it on live data
before drafting: issue 25 found risk and compliance is 58.3% consulting and 33.2% BFSI.

Nothing else is queued. When an issue ships, its posts go into `/admin/growth`
([MARKETING_SCHEDULE.md](MARKETING_SCHEDULE.md)).
