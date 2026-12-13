const production = process.env.NODE_ENV === "production"
const development = process.env.NODE_ENV === "development"
const LIVE_API = "https://api.himyro.com"

/**
 * Practice and the Score map retired into the Preparation rooms
 * (ARCHITECTURE_ONE_PREP.md P7). Every old practice URL lands on the matching
 * room and step: a skill on step 2 of its job's room (the shell falls back to
 * the target-role room when the job is not a room) or of the target-role room;
 * a job alone on its room's step 2. /forge and /diary were already aliases of
 * /practice, so they take the same rules in one hop. Most specific first.
 */
const PRACTICE_SOURCES = ["/practice", "/forge", "/diary"]
const query = (key, name) => ({ type: "query", key, value: `(?<${name}>.+)` })
const retiredPractice = PRACTICE_SOURCES.flatMap((source) => [
  {
    source,
    has: [query("skill", "skill"), query("jobId", "job")],
    destination: "/preparations/:job?step=2&skill=:skill",
    permanent: true,
  },
  {
    source,
    has: [query("skill", "skill")],
    destination: "/preparations/role?step=2&skill=:skill",
    permanent: true,
  },
  {
    source,
    has: [query("jobId", "job")],
    destination: "/preparations/:job?step=2",
    permanent: true,
  },
  {
    // A job's gap run (`?gap=`) is that job room's step 2 now.
    source,
    has: [query("gap", "job")],
    destination: "/preparations/:job?step=2",
    permanent: true,
  },
  { source, destination: "/preparations/role", permanent: true },
])
// The Score map: a skill's own page is that skill's step-2 row; the map is
// the target-role room's step 1, which the score now heads.
const retiredScoreMap = [
  {
    source: "/skills",
    has: [query("skill", "skill")],
    destination: "/preparations/role?step=2&skill=:skill",
    permanent: true,
  },
  { source: "/skills", destination: "/preparations/role?step=1", permanent: true },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,

  // `next dev` writes to its own folder. Sharing `.next` let `npm run build`
  // (gate 6) overwrite a running dev server's chunks: "Cannot find module
  // './8948.js'", 404 CSS, a fully unstyled page (2026-12-10).
  distDir: development ? ".next-dev" : ".next",

  // Local dev without a backend: the live API refuses a localhost origin
  // (CORS), so the browser calls /api-proxy on its own origin and this dev
  // server forwards it. Turned on by NEXT_PUBLIC_API_URL=
  // http://localhost:3000/api-proxy in .env.development.local; production
  // builds never forward. The proxy's 30 s default would cut calls the client
  // allows 60 s (lib/api.ts), so it matches them.
  async rewrites() {
    if (!development) return []
    return [{ source: "/api-proxy/:path*", destination: `${LIVE_API}/:path*` }]
  },
  experimental: { proxyTimeout: 60_000 },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // SAMEORIGIN in `next dev` so /dev/phone can iframe real routes at
          // 375px. Production stays DENY. Middleware CSP matches this split.
          {
            key: "X-Frame-Options",
            value: production ? "DENY" : "SAMEORIGIN",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: production
              ? "default-src 'none'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
              : "default-src 'none'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
          },
        ],
      },
    ]
  },

  // Tracker → CV merge (grill 2026-06-02). /tracker is gone; its surface is now
  // the "CV & Applications" workspace at /cv. Redirect preserves bookmarks + the
  // diary deep-link shim + any future emailed stale-recovery link, mapping old
  // query state onto the new lens/filter scheme. Most-specific rule first;
  // permanent:false because the semantics moved, not the content disappeared.
  async redirects() {
    return [
      {
        // The ₹199/month engagement retired into the Apply Pack (ENG2/ENG3,
        // #56 S3). LinkedIn Services still links here with ?from= or
        // ?utm_source=linkedin_services; the query rides along, and `from`
        // is turned into the utm the attribution reads.
        source: "/job-switch-plan",
        has: [{ type: "query", key: "from", value: "linkedin_services" }],
        destination: "/apply-pack?utm_source=linkedin_services",
        permanent: false,
      },
      {
        source: "/job-switch-plan",
        destination: "/apply-pack",
        permanent: false,
      },
      {
        // The ₹999 AI Workflow Audit retired into the ₹599 pack (ENG5,
        // ARCHITECTURE_PAYMENTS.md §10.4): its call is that pack's search call.
        source: "/preparations/audit",
        destination: "/filing",
        permanent: false,
      },
      {
        // Old Verdicts tab → the Closed filter. (By-stage/By-company lens was
        // dropped in the lens-collapse pass, so ?stage maps to the default view.)
        source: "/tracker",
        has: [{ type: "query", key: "tab", value: "verdicts" }],
        destination: "/cv?filter=closed",
        permanent: false,
      },
      {
        source: "/tracker",
        destination: "/cv",
        permanent: false,
      },
      ...retiredPractice,
      ...retiredScoreMap,
      {
        // /about was a redirect-only alias used as the "home" target + indexed in
        // the sitemap at priority 1. The alias is gone (logo/links now point at /
        // directly); this 301 preserves inbound/bookmarked /about links and passes
        // equity to the real homepage. permanent:true — the URL is retired for good.
        source: "/about",
        destination: "/",
        permanent: true,
      },
      // Retired URLs. These used to be page-level redirect() calls. With
      // middleware on the matcher, that returns HTTP 200 plus a NEXT_REDIRECT
      // flight: the homepage title, no canonical, and a body Google can store
      // as a duplicate. next.config redirects run before middleware, so the
      // status is a real 308 (same path /about and /forge already take).
      // Most-specific /home rule first so a ?jobId= deep link still opens
      // that collection; every other /home link lands on Jobs.
      {
        source: "/home",
        has: [{ type: "query", key: "jobId", value: "(?<jobId>.+)" }],
        destination: "/collections?jobId=:jobId",
        permanent: true,
      },
      {
        source: "/home",
        destination: "/market",
        permanent: true,
      },
      {
        source: "/welcome",
        destination: "/",
        permanent: true,
      },
      {
        source: "/dashboard",
        destination: "/preparations/role",
        permanent: true,
      },
      {
        source: "/myro",
        destination: "/market",
        permanent: true,
      },
      {
        source: "/xp",
        destination: "/tokens",
        permanent: true,
      },
      // The recruiter door became the post form (2026-11-07). The referral and
      // workspace previews showed invented candidates with no product behind
      // them; they are parked in ARCHIVE until a real referrer exists.
      {
        source: "/internships/post",
        destination: "/recruiters",
        permanent: true,
      },
      {
        source: "/recruiters/workspace",
        destination: "/recruiters",
        permanent: true,
      },
      {
        source: "/referrals/:path*",
        destination: "/",
        permanent: false,
      },
      {
        // Account deletion merged into Terms §14 (#61 S8); Play's web deletion
        // URL and any bookmarked /account/delete links land directly on it.
        source: "/account/delete",
        destination: "/terms#delete-account",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
