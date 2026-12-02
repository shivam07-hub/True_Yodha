# MYRO — Infrastructure

> Servers, domains, environments, DNS, CORS, deploy order.
> Read before touching anything that deploys or any env var.
> Cockpit: [CLAUDE.md](CLAUDE.md)

---

## TOPOLOGY

**Infrastructure (TOPOLOGY — canonical, verified 2026-06-03):**

**Env split policy: Supabase = 1 env (shared) · Railway = 2 (dev + prod) · frontend = 1 (Railway `myro-web-prod`, `main`; Vercel retired 2026-12-02).** Only the DB is single — deliberate: <10k users, want all real user data in one place. Do NOT split Supabase until scale justifies it.

Railway project = **`clever-embrace`** (`a15c0013-…`), ONE Railway environment object `production` (`f6a22e25-…`). The two "environments" (dev/prod) are the two **backend services**, sharing ONE worker + ONE Redis:

| Railway service | Role | Branch | Public URL | Start cmd |
|---|---|---|---|---|
| **`mirror-backend-dev`** (`149a7bdc`) | **DEV API** — no hosted frontend calls it since Vercel left; CORS allows `localhost:3000` only | `Develop` | `truemirror.up.railway.app` | `uvicorn app.main:app …` |
| **`mirror-backend-prod`** (`6f9d873b`) | **PROD API** — the live backend | `main` | **`https://api.himyro.com`** (custom domain, LE cert) + `mirror-backend-prod-production.up.railway.app` | `uvicorn app.main:app --host 0.0.0.0 --port 8000` |
| **`myro-web-prod`** (`a6ecf80e`) | **FRONTEND** — Next.js, since 2026-12-02. Root `/frontend`; build `npm run validate:env && npx next build` (the `prebuild` newsletter steps need `../scripts`, outside the root, so CI runs them instead); healthcheck `/privacy`; 1 GB / 1 vCPU cap | `main` | **`https://www.himyro.com`** + `himyro.com` (awaiting DNS) + `myro-web-prod-production.up.railway.app` | `npm run start` |
| **`True_Yodha`** (`1b3dca5a`) | **WORKER** — durable RQ runner (ADR-0008), 2/2 replicas, NOT an API. **Shared by both dev+prod.** | `Develop` | internal | `python -m app.workers.jobs_compute_worker` |
| **`Redis`** (`7f3503cf`) | RQ queue + global provider budget (ADR-0008), has `redis-volume`. **Shared by both dev+prod.** | — | `redis.railway.internal:6379` | — |
| **`job-listing-verifier`** (`62b216d5`) | **CRON** — one bounded listing-verification sweep every 15 min (`*/15 * * * *`), 1 replica, restart `NEVER`. Writes the shared DB, so it serves dev and prod alike. Tuned by `JOB_VERIFY_CONCURRENCY` / `JOB_VERIFY_LIMIT`. | `Develop` | none | `python -m app.workers.job_listing_verifier` |

All services = repo `shivam07-hub/True_Yodha`, root `/backend`, builder RAILPACK — except `job-listing-verifier`, which builds `/backend/Dockerfile` (read from Railway 2026-10-19), and `myro-web-prod`, root `/frontend`. Job ingestion is not here: it is the separate Railway project `myro-job-scraper`, service `daily-poll`.

- **Healthcheck needs `PORT=8000`.** The app binds a fixed 8000 (`backend/Dockerfile` CMD) and both API domains target 8000, but Railway's healthcheck probes the port it injects. Both API services (`mirror-backend-dev` since 2026-09-28, `mirror-backend-prod` since 2026-11-27) run `healthcheckPath=/health/ready` with `PORT=8000`, so a new container takes traffic only after it answers `ready`; without the variable every deploy fails "service unavailable" while the app is up (2026-09-28, 14h). Set the variable before the path on any service.

- **Frontend = Railway `myro-web-prod` since 2026-12-02.** Vercel's free plan paused the old project `truemirror` on 2026-12-01 at its 4 CPU-hour cap (402 `DEPLOYMENT_DISABLED`), so the site moved. Variables: `NEXT_PUBLIC_API_URL=https://api.himyro.com`, `NEXT_PUBLIC_SITE_URL=https://www.himyro.com`, Supabase URL + anon key, `NEXT_PUBLIC_RAZORPAY_KEY_ID` (the prod backend's live key), `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `MYRO_MCP_OPEN_KEY` (partner `myro-mcp`, `market.read`, minted 2026-12-02; the Vercel-era key is revoked). `NEXT_PUBLIC_*` is baked at build time, so a change needs a redeploy. No preview frontend.
- **Request chain (prod):** `www.himyro.com` (`myro-web-prod`) → `api.himyro.com` (mirror-backend-prod, `main`) → Supabase + Redis; heavy LLM jobs → Redis → `True_Yodha` worker.
- **Shared-infra couplings (known, accepted at this scale):** (a) dev + prod jobs share ONE Redis queue + ONE `llm:budget:slots` bucket — a dev test upload competes with prod traffic. (b) Worker tracks `Develop` while prod API tracks `main` → prod jobs are processed by slightly-ahead worker code. Full per-env isolation (separate Redis + `api-dev.himyro.com`) is documented but NOT built — see `docs/runbooks/railway-dev-main-env-split.md`.
- **Worker deploys drain for 60s** (`RAILWAY_DEPLOYMENT_DRAINING_SECONDS=60` on `True_Yodha`, set 2026-10-03): RQ gets SIGTERM and finishes its current job before SIGKILL. Without it a Develop push killed in-flight jobs (`work_lane:story_ingest:AbandonedJobError`, 2026-09-29). A job longer than 60s still dies on deploy, so a long job must survive its own kill — the skill-floor drain does, through its lease.
- **Supabase: `gipvxuugajkugntwkeiz` — ONE DB, shared by both dev+prod backends + worker.** A dev-env test upload writes to prod Supabase. Single by design (see policy above).
- **#16 DB capacity — Pro done, compute stays Micro (Shivam, 2026-10-14).** Pro
  lifted the Free size quota that restricted the project 2026-10-06 22:53 →
  10-09 13:35 UTC. Small compute was declined for cost, so the database keeps
  224MB `shared_buffers` and 60 `max_connections`. **Do not resize.** The ~300ms
  per-call floor, and any read that clears 2s only because of this size, stay
  until a query gets cheaper. The 2026-08-13 measurement still describes this
  class: one warm feed met the 500ms backend target (477ms p95); 10 simultaneous
  Market arrivals (20 reads) measured 2,161ms p95. Re-measure with
  `backend/scripts/run_read_load_probe.py --scenario market_arrival`. Record:
  BACKLOG #16, ARCHIVE 2026-10-02, `ARCHITECTURE_READ_PATH.md` §19.
- **Release tier = `MYRO_ENV` (`sandbox` | `dev` | `prod`), set per Railway service.** It is the environment boundary; `RAILWAY_ENVIRONMENT` reads `production` on ALL five services (dev+prod deliberately share one Railway environment object) so it can never be the tier. Service-name inference survives as fallback only, and resolves anything unlabelled to `prod` (fail-safe). `backend/app/config.py: release_tier`.
- **CORS is a real exact allowlist (since `9116777f`), NOT a wildcard** — `ALLOWED_ORIGINS` is live config, `allow_credentials=False`, `install_cors` refuses `*`. **Prod = exact origins only.** **Dev additionally matches `PREVIEW_ORIGIN_REGEX`** (`^https://truemirror-[a-z0-9-]+\.vercel\.app$`) because Vercel mints a NEW origin per preview deployment — an exact list goes stale on every push to Develop, which is what silently broke the dev app for days until 2026-07-27. Production ignores the regex *structurally* (`Settings.cors_origin_regex` returns `""` when tier is prod), so it cannot leak by config mistake. Attach a new stable domain (e.g. `dev.himyro.com`) → add it to that tier's `ALLOWED_ORIGINS`.
- **Every deployed tier validates its own config at boot** (`validate_runtime_configuration`): Supabase present + at least one origin/pattern a browser can match. Sandbox exempt. Boot logs `boot tier=… origins=… preview_regex=…` on `uvicorn.error` — check that line first when an env "looks online but does nothing". **Contract smoke:** `python -m scripts.smoke_env_contract` (backend/) asks from outside whether each tier's frontend can reach its own backend + that foreign origins are still refused; CI runs it on push to Develop/main and daily.
- **DNS:** himyro.com on **GoDaddy**. `api` = CNAME → `rm336p0v.up.railway.app`; `_railway-verify.api` = TXT `railway-verify=<token>` (**single** prefix — a doubled `railway-verify=railway-verify=…` blocks cert issuance; cost real time 2026-06-03). Railway custom-domain cert needs BOTH records verified or it serves wildcard `*.up.railway.app` → TLS name mismatch → curl 000. `www` = CNAME → `veapkzds.up.railway.app` + `_railway-verify.www` TXT (2026-12-02). Bare `himyro.com` = GoDaddy forwarding to `https://www.himyro.com`, which **drops the path and has no HTTPS** (checked 2026-12-02), so prod `APP_BASE_URL` is `https://www.himyro.com`. GoDaddy has no CNAME flattening, which Railway needs for a root domain; the bare domain is fixed by moving DNS to Cloudflare.
- **Railway mgmt = MCP** (`mcp__railway__*`). Pass **snake_case `service_id`** or reads default to the linked service. `remove_service` confirm-boolean is broken via MCP → final service deletion needs a dashboard click.
- **Cutover runbook:** fix DNS → wait cert green (`curl api.himyro.com/health` = 200, not 000) → THEN flip the frontend's Railway variables + redeploy → verify → only then touch the old service. Flipping the frontend before the cert is live = outage.
- **LLM chain:** no single chain — each call picks a lane in `backend/app/services/llm_provider.py` (`get_*_provider`), and each lane is an ordered fallback: OpenRouter tiers → Groq `openai/gpt-oss-120b` → Gemini `gemini-2.0-flash-lite` where the lane allows it. Background work leads with free tiers; anything a person waits on is paid-first; judgment lanes are strong-only and leave out the cheap tiers and Gemini. Groq retired `llama-3.3-70b-versatile`; the fallback moved to `gpt-oss-120b` in `b22c0f4b` (2026-10-14). Models are listed in code, not here.

---

## RAZORPAY — Apply Pack and Settlement (ENG2/ENG3)

Plain orders only; the monthly subscription and `RAZORPAY_ENGAGEMENT_PLAN_ID` /
`ENGAGEMENT_SALES_ENABLED` are gone (#56 S5, 2026-11-23).

- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` on **both** Railway backends (test-mode
  pair on dev). Missing = every product reads `not_configured` in
  `/api/catalogue` and no buy button renders. `myro-web-prod`'s `NEXT_PUBLIC_RAZORPAY_KEY_ID`
  matches the prod backend's key.
- `RAZORPAY_WEBHOOK_SECRET`, with the dashboard webhook firing
  `payment.captured` and `payment.failed` to `/api/razorpay/webhook`.
- `HUMAN_CHECK_REVIEWER_NAME`, `HUMAN_CHECK_REVIEWER_EMAIL` — the name is on every
  delivered check (claim answers 503 without it); the email gets the
  `/admin/checks?id=` link when a check is queued.
- `JOB_SWITCH_ADMIN_TOKEN` — the one admin token (`X-Myro-Admin-Token`) for the
  reviewer desk and every admin route. Named for history; allowed through CORS.

---

## GOOGLE ONE TAP (FedCM) — code shipped, **config applied 2026-09-05**

**Done, and where it lives:** Google Cloud project **`myro-495307` ("Myro")**,
OAuth client **"Myro Web (One Tap)"** — a SECOND web client, created so the
live-login credential ("HiMyro Web") was never edited. Its ID is in Supabase →
Auth → Providers → Google → **Client IDs** (comma-separated, appended after the
existing one), and on Railway `myro-web-prod` as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`. Authorized JS origins: `https://himyro.com`,
`https://www.himyro.com`, `http://localhost:3000`, `http://127.0.0.1:3000`
(the loopback pair is for local dev — `127.0.0.1` has its own localStorage, so
it is the one origin where a signed-in developer can still see the prompt).
The consent screen is **In production / External**, so no test-user gate.

**Still owed:** production runs `main`, which does not have the One Tap code —
the variable does nothing on himyro.com until `Develop` is merged. And
the prompt has never rendered for a real Google account: Google warns settings
take "5 minutes to a few hours" to take effect, and a fresh client is silent
until then.

⚠️ **`Skip nonce checks` is ON in the Supabase Google provider.** It accepts an
ID token bearing any nonce. The One Tap code sends a real hashed/raw nonce pair
and does not need it — but it was on before this work and nothing here changed
it, because other clients (iOS) may rely on it.

### The original four steps, for reference

The account-chooser prompt (the dark popup listing Google accounts, the thing
Vercel shows) is built and **inert**: with no `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
the script never loads, the CSP is never widened, and the three auth surfaces
— `/login`, `/signup` and the sign-in modal the public pages open — render
exactly as they do today. Four steps turn it on, and only Shivam can do the
first three.

1. **Google Cloud console → Credentials**, in the SAME project as the Google
   provider Supabase already uses (its client ID is on the Supabase provider
   page — the project it belongs to is the right one). Either add origins to
   that existing **Web application** client, or create a new one
   (**Create credentials → OAuth client ID → Web application**). The consent
   screen must already be configured and **published** — while it is in Testing
   only listed test users ever see the prompt. Authorized JavaScript origins
   (no wildcards allowed):
   `https://himyro.com`, `https://www.himyro.com`, `http://localhost:3000`, plus
   any stable preview domain worth prompting on. No redirect URI is needed —
   One Tap returns the ID token in-page.
2. **Supabase → Authentication → Providers → Google → "Authorized Client IDs"**
   must list that web client ID. The One Tap path is `signInWithIdToken`, which
   validates the token's `aud` against this list — the existing OAuth redirect
   flow does not use it, so it is easy to miss.
3. **Railway `myro-web-prod` → variable `NEXT_PUBLIC_GOOGLE_CLIENT_ID`**, then redeploy.
   `NEXT_PUBLIC_*` is baked at BUILD time — setting the variable without a
   redeploy changes nothing.
4. Nothing else. The CSP widens from the same variable
   (`middleware.ts` → `buildContentSecurityPolicy({ googleOneTap })`), adding
   only the four path-scoped `accounts.google.com/gsi/*` sources.

**Verify:** open `/login` in a Chrome that is signed into Google, in a normal
(not incognito) window. The prompt appears top-right; choosing an account lands
you signed-in via `/auth/callback` — the same finisher the redirect flow uses.

**Do not read absence of the prompt as a broken build.** Google applies an
exponential cooldown after a visitor dismisses One Tap (silenced for hours
after three dismissals), it never shows to a browser with no Google session,
and the code deliberately skips it for anyone already signed in and inside
in-app webviews, where FedCM does not run.

---
