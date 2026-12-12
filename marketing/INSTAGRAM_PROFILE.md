# Instagram — @myrojobs

Set 2026-10-23, corrected 2026-11-02: the account is
[@myrojobs](https://www.instagram.com/myrojobs/). @himyro is a different, empty
private account. Shivam approves; the Marketing agent posts ([AGENT.md](AGENT.md)). The weekly slots
are in [MARKETING_SCHEDULE.md](MARKETING_SCHEDULE.md); caption rules are in
[BRAND.md](BRAND.md).

## The profile

Seen 2026-11-02 on the public page: public, the Myro ring as the photo, 53
followers. Three fields still describe an older Myro.

| Field | Today | Change to |
|---|---|---|
| Name | **Myro Career Intelligence** (changed 2026-11-22 in Accounts Center, Shivam asked; matches the LinkedIn page. Instagram allows two name changes in 14 days) | The earlier proposal `Myro · CV for the job you want` is dropped |
| Bio | An AI-based Career Intelligence Service that tracks jobs from top MNC websites for you | The block below (130 of 150 characters) |
| Links | Three: himyro.com/newsletter with no UTM, titled "Offical web page of Himyro"; myrojobs.com, which redirects to himyro.com; the LinkedIn page | One, fixed: `https://www.himyro.com/?utm_source=instagram&utm_medium=social&utm_campaign=ig-bio`, titled `Upload your CV`. It never changes once set. Set 2026-11-02 to the newsletter; moved to the upload on 2026-11-22 (Shivam), in the app |

```
Pick the job you want. Myro tailors your CV to it.
You apply on the company's own page.
Weekly: what India's MNC openings ask for.
```

## LinkedIn company page

Agreed 2026-11-02. The name changed on 2026-11-22 from HiMyro Career Intelligence
to **Myro Career Intelligence** (Shivam asked; Claude in Chrome saved it; the URL
`himyro-career-intelligence` stays). The tagline below is still Shivam's to change:
today's reads "An AI-based Career Intelligence Service that tracks jobs for you and
helps you upgrade your resume." 

| Field | Change to |
|---|---|
| Tagline | Pick the job you want. Myro tailors your CV to it. You apply on the company's own page. |
| Industry | Software Development |
| Type | Privately Held |
| Cover image | `frontend/public/brand/linkedin-cover.png` (2256×382, twice LinkedIn's 1128×191). The text starts 40% in, clear of the logo. |

About:

```
Myro is a CV-building machine for applying to the jobs you want.

Upload your CV and pick a job: paste it, save it with the Chrome extension, or choose from the list Myro reads from 260+ MNC career pages. Myro tailors your CV to that one job. You download it and apply on the company's own page, yourself. Then you prepare until the call comes.

Every week we publish what India's MNC openings ask for, read from the employers' own career pages.
```

## Posted so far

Newest first. The top seven are marked done in the Distribution Tracker with their
live links and captions as posted.

| Date | Post |
|---|---|
| 26 Nov | [Branch banking post](https://www.instagram.com/myrojobs/p/DgMOQ6ckas1/), issue 024 reworked as a six-slide story with no dates, posted by Claude in Chrome as @myrojobs (switched from pathak__07 and back), Original crop, one caption, hashtags as the first comment. Same day on the LinkedIn company page: [the same six as a document](https://www.linkedin.com/feed/update/urn:li:ugcPost:7531571199383019520/), with the upload link in the first comment. Tracker rows carry variant `branch-post` on issue 024's campaign |
| 22 Nov, 05:00 | [Issue 026 carousel, reposted](https://www.instagram.com/myrojobs/p/DgBaSReEtrV/) with the hook cover, five bands and two type sizes, posted by Claude in Chrome as @myrojobs, hashtags as the first comment, not shared to Facebook. Same morning on the LinkedIn company page: [issue 026 as a document](https://www.linkedin.com/feed/update/urn:li:ugcPost:7530051124012449792/), the first one LinkedIn offers to boost, with the link in the first comment |
| 21 Nov | [Issue 026 carousel](https://www.instagram.com/myrojobs/p/DgAw1OqIwA-/), first version, no hook on the cover. To be archived in the app (instagram.com offers only Delete) |
| 18 Nov, 02:15 | [Issue 024 carousel](https://www.instagram.com/myrojobs/p/Df20WH9EkmA/), posted by Claude in Chrome, one caption, not shared to Facebook. Same night on the LinkedIn company page: [issue 024](https://www.linkedin.com/feed/update/urn:li:activity:7528558060508762112/), with the link in the first comment |
| 3 Nov | [Issue 025 carousel](https://www.instagram.com/myrojobs/p/DfSXQmFo_NL/), from the laptop in Chrome, one caption |
| 23 Oct | [Loop reel](https://www.instagram.com/myrojobs/reel/De2Grhax5BJ/) |
| 25 Sep | [Issue 022 carousel](https://www.instagram.com/myrojobs/p/DdtOUlPI5Bn/) |
| 17 Sep | [Issue 020 carousel](https://www.instagram.com/myrojobs/p/DdYjws7kf86/) |
| 1 Sep and earlier | Nine more back to 20 Jul in the logged-out view, which stops at 12 posts; not matched to issues |

## Posting

Every post goes out from the laptop in Chrome (Shivam, 2026-12-12). At instagram.com:
Create → Post → add the slides in order → set the crop to 4:5 (it opens at 1:1,
which cuts the slide's top and bottom) → keep Original → paste
`caption-laptop.txt` from the slide folder → Share. Share to Facebook is on by
default for this account. Then add the hashtags as the first comment. Issue 25
went out this way on 2026-11-03.

The tracker also has a Publish to Instagram panel. It has never run and needs a Meta
token nobody is getting, so it is unused ([AGENT.md](AGENT.md)). The notes on it and
on connecting the account stay below until Shivam decides to retire it. Open the post's
row in [/admin/growth](https://www.himyro.com/admin/growth) to use it: pick every PNG in
the slide folder, check the caption and first comment, press Publish, then confirm.

Bio links change only in the Instagram app. instagram.com's Edit profile says so
and shows the field read-only (checked 2026-11-03). That is why the bio holds one
fixed link, to the CV upload on the home page: every post's last slide sends
people there.

Instagram's publishing API takes one caption per carousel, so the panel folds the
per-slide captions into one, in slide order (issue 25: 1,650 of 2,200 characters).
The last slide names himyro.com, so nothing depends on the caption. Multiple
Captions stays an app-only option.

The panel appears once the backend holds the account's token. A second press
cannot post twice: the row is claimed before anything is sent, and the media id
Instagram returns is saved before the post is marked live.

### Connecting @myrojobs to the panel (unused; every 60 days if it ever is)

On the laptop, signed in to the Facebook account that can manage @myrojobs:

1. [developers.facebook.com/apps](https://developers.facebook.com/apps) → Create
   App → use case Other → type Business → name it, e.g. "Myro publisher".
2. In the app, find Instagram and press Set up. Open API setup with
   Instagram business login.
3. Add @myrojobs (it must be a professional account, and public), then sign in to
   Instagram when asked.
4. Press **Generate token** next to @myrojobs and copy the token. It lasts 60 days.
   The app needs `instagram_business_basic`, `instagram_business_content_publish`
   and, for the first comment, `instagram_business_manage_comments`.
5. Paste it into your browser, after the
   question mark: `https://graph.instagram.com/v26.0/me?fields=user_id,username&access_token=`.
   The `user_id` it shows is the account id.
6. In Railway, on the prod backend service, set `INSTAGRAM_ACCESS_TOKEN` and
   `INSTAGRAM_USER_ID`. himyro.com's tracker talks to prod, which builds from
   `main`, so the panel appears there after the next `main` merge.

Meta's page says App Review is needed for "live data". If Publish fails with a
permissions error, that is the step left, and the row will say so.

## Where an issue's copy lives

Issue N's copy is in `scripts/newsletter-carousel-specs/issue-0NN-distribution.md`:
the `## LinkedIn` section, and the Instagram caption in `caption-laptop.txt`
beside its slides in `~/Myro-local/marketing/carousels/issue-0NN/`. On LinkedIn the
slides go up as one document, `issue-0NN-linkedin.pdf` from the same folder, and
the link goes in the first comment, with `utm_campaign=issue-0NN`. Hashtags go in
Instagram's first comment. What is queued and posted is in the tracker, not here.
A launch video's copy sits beside it in `~/Myro-local/launch-videos/brag-output*/`,
as `linkedin.txt` and `instagram.txt`.

## Before each post

- **Reels:** someone listens to the soundtrack first (MARKETING_SCHEDULE gate).
- **Carousel length:** these run 7 and 8 slides; the storyline sets the count
  (NEWSLETTER_STANDARD.md). Instagram takes up to 20.
