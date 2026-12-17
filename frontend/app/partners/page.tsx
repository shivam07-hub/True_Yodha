import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Calendar, Download, Mail } from "lucide-react"
import { PublicTopNav } from "@/components/public/top-nav"
import { PublicFooter } from "@/components/public/public-footer"
import "./partners.css"

const BASE = "https://www.himyro.com"
const PARTNERS_CALENDLY_URL = "https://calendly.com/himyro/myro-discovery"
const PARTNERS_EMAIL = "hello@himyro.com"

export const metadata: Metadata = {
  title: "Partners, Welcome Briefs & Forward-Deployed Engineers | Myro",
  description:
    "Download complimentary India MNC hiring intelligence briefs and the public Myro introduction deck, then book a 30-minute discovery call to deploy a Myro Forward-Deployed Engineer.",
  alternates: { canonical: `${BASE}/partners` },
  robots: { index: true, follow: true },
  openGraph: {
    title: "Myro Partners — Live India Hiring Intelligence & Forward-Deployed Engineers",
    description:
      "Complimentary India MNC hiring briefs, public intro deck, and founder-led discovery calls for universities, EdTech platforms, and B2B teams.",
    type: "website",
    url: `${BASE}/partners`,
  },
}

const DOWNLOADS = [
  {
    tag: "9 Slides · Public Deck",
    title: "Myro Public Introduction Deck",
    description:
      "Overview of our live ATS hiring database, the product loop, our Forward-Deployed Engineer delivery model, and commercial pilot tracks.",
    href: "/downloads/myro-intro-deck.pdf",
    cta: "Download Intro Deck (PDF)",
  },
  {
    tag: "Welcome Gift · 3 Pages",
    title: "India Campus & EdTech Hiring Brief (Dec 2026)",
    description:
      "Live hiring volume across 14 sectors, city-by-city verified skills (Bengaluru, Mumbai, Hyderabad, Pune, Chennai, Delhi NCR), and a 30-day batch readiness blueprint.",
    href: "/downloads/myro-campus-hiring-brief-2026-12.pdf",
    cta: "Download Campus Brief (PDF)",
  },
  {
    tag: "Welcome Gift · 3 Pages",
    title: "India MNC & B2B Hiring Intelligence Brief (Dec 2026)",
    description:
      "Top 15 active employers with 7-day hiring inflow, sector ghost-job rates across external boards, and how B2B teams deploy hiring-intent signals.",
    href: "/downloads/myro-b2b-hiring-brief-2026-12.pdf",
    cta: "Download B2B Brief (PDF)",
  },
] as const

const STEPS = [
  {
    tag: "01 · Welcome Gift (Free)",
    title: "Start with live sector data",
    description:
      "Download the complimentary brief for your audience or open our public Hiring Panel, Ghost Job Index, and live MCP endpoint with zero sign-up.",
  },
  {
    tag: "02 · 30-Min Discovery Call",
    title: "Scope what moves your metric",
    description:
      "Walk live MNC hiring signals on screen with founder Shivam Pathak. Tell us your target roles, student batch, or competitor list before we meet.",
  },
  {
    tag: "03 · Embedded FDE Execution",
    title: "Deploy a Myro Forward-Deployed Engineer",
    description:
      "We recruit, train, and embed a dedicated Forward-Deployed Engineer on your project to ship weekly hiring briefs, batch CV readiness, or custom AI workflows.",
  },
] as const

const TRACKS = [
  {
    tag: "₹25,000 – ₹1,50,000 / quarter",
    title: "Universities & Colleges",
    summary: "Built for placement cells, MBA and engineering deans, and career centres.",
    points: [
      "Weekly or quarterly India skill-demand reports ahead of placement drives",
      "Batch-wide CV scoring, tailoring, and verified MNC openings for students",
      "Optional embedded Forward-Deployed Engineer for placement season execution",
    ],
  },
  {
    tag: "₹25,000 – ₹75,000 / mo or Rev-Share",
    title: "EdTech & Course Platforms",
    summary: "Built for cohort programs and upskilling platforms seeking live job demand.",
    points: [
      "Native skill-gap placement directly inside Myro Prep Rooms",
      "Verified MNC role feeds mapped to your curriculum tracks",
      "Partner SSO onboarding and cohort job-readiness visibility",
    ],
  },
  {
    tag: "₹25,000 – ₹1,00,000 (Data / Sprint)",
    title: "B2B Hiring & AI Teams",
    summary: "Built for staffing and RPO agencies, B2B GTM teams, and operating founders.",
    points: [
      "Weekly verified hiring-intent drops across 273 MNCs plus Ghost Index checks",
      "2-week founder-led plus FDE sprint building custom AI outbound or screening workflows",
      "Direct role distribution through Myro Supported openings",
    ],
  },
] as const

const LIVE_PROOF = [
  { label: "Live 14-Sector Hiring Panel", href: "/hiring" },
  { label: "Ghost Job Index", href: "/ghost-index" },
  { label: "27 Research Datasets (CSV)", href: "/newsletter" },
  { label: "Live MCP Server (/mcp/open)", href: "/ai" },
  { label: "College Pilot Form", href: "/institutions" },
  { label: "Post a Role / Internship", href: "/recruiters" },
] as const

export default function PartnersWelcomePage() {
  return (
    <div className="partners-page">
      <PublicTopNav />

      <main className="partners-main">
        <section className="partners-hero" aria-labelledby="partners-heading">
          <p className="partners-kicker">Welcome Hub · Universities · EdTech · B2B Teams</p>
          <h1 id="partners-heading" className="partners-h1">
            Live India MNC hiring intelligence, paired with Forward-Deployed Engineers.
          </h1>
          <p className="partners-lead">
            Every partnership starts with real data before any pitch. Download our public introduction deck and complimentary December 2026 hiring briefs below, then book a 30-minute discovery call to scope a dedicated Myro Forward-Deployed Engineer for your team.
          </p>

          <div className="partners-cta-row">
            <a
              href={PARTNERS_CALENDLY_URL}
              target="_blank"
              rel="noreferrer"
              className="partners-btn-primary"
            >
              <Calendar size={16} aria-hidden="true" />
              Book 30-min Discovery Call
              <ArrowRight size={15} aria-hidden="true" />
            </a>
            <a href={`mailto:${PARTNERS_EMAIL}`} className="partners-btn-secondary">
              <Mail size={16} aria-hidden="true" />
              Email {PARTNERS_EMAIL}
            </a>
          </div>

          <div className="partners-stats" aria-label="Live Myro hiring database metrics">
            <div className="partners-stat">
              <div className="partners-stat-num">66,027</div>
              <div className="partners-stat-lbl">Live verified MNC openings tracked</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">273</div>
              <div className="partners-stat-lbl">Named employers across 14 sectors</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">+9,101</div>
              <div className="partners-stat-lbl">New verified openings added (7d)</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">33.1%</div>
              <div className="partners-stat-lbl">Closed MNC jobs still advertised externally</div>
            </div>
          </div>
          <p className="partners-source">
            Source: Myro live ATS snapshots (16–17 Dec 2026). All B2B and institutional products use aggregate public employer listings only.
          </p>
        </section>

        <section className="partners-section" aria-labelledby="downloads-heading">
          <p className="partners-kicker">01 · Complimentary Welcome Kit</p>
          <h2 id="downloads-heading" className="partners-h2">
            Public deck and December 2026 welcome briefs
          </h2>
          <p className="partners-section-sub">
            Direct PDF downloads with zero gates. Forward them to your placement committee, curriculum lead, or hiring head ahead of our call.
          </p>
          <div className="partners-grid-3">
            {DOWNLOADS.map((item) => (
              <article key={item.href} className="partners-card">
                <div>
                  <span className="partners-card-tag">{item.tag}</span>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="partners-download-link"
                >
                  <Download size={15} aria-hidden="true" />
                  {item.cta}
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="partners-section" aria-labelledby="how-heading">
          <p className="partners-kicker">02 · Forward-Deployed Engineer Model</p>
          <h2 id="how-heading" className="partners-h2">
            Value first, discovery second, embedded execution third
          </h2>
          <p className="partners-section-sub">
            Software dashboards sit unused when teams lack engineering bandwidth. After we scope your exact requirements on the discovery call, Myro recruits, trains, and deploys a dedicated Forward-Deployed Engineer onto your project.
          </p>
          <div className="partners-grid-3">
            {STEPS.map((step) => (
              <article key={step.tag} className="partners-card">
                <div>
                  <span className="partners-card-tag">{step.tag}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="partners-section" aria-labelledby="tracks-heading">
          <p className="partners-kicker">03 · Commercial Tracks</p>
          <h2 id="tracks-heading" className="partners-h2">
            Three ways organizations work with Myro
          </h2>
          <p className="partners-section-sub">
            Final deliverables and FDE staffing are scoped directly on the 30-minute discovery call.
          </p>
          <div className="partners-grid-3">
            {TRACKS.map((track) => (
              <article key={track.title} className="partners-card">
                <div>
                  <span className="partners-card-tag">{track.tag}</span>
                  <h3>{track.title}</h3>
                  <p>{track.summary}</p>
                  <ul className="partners-list">
                    {track.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="partners-section" aria-labelledby="proof-heading">
          <p className="partners-kicker">04 · Verify Our Data Live</p>
          <h2 id="proof-heading" className="partners-h2">
            Explore public Myro surfaces before we meet
          </h2>
          <div className="partners-proof-strip">
            {LIVE_PROOF.map((item) => (
              <Link key={item.href} href={item.href} className="partners-proof-chip">
                {item.label}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>

        <section className="partners-bottom-cta" aria-label="Book a discovery call">
          <div>
            <p className="partners-kicker" style={{ marginBottom: 6 }}>
              Direct Founder Call · Google Meet · 30 Min
            </p>
            <h2 className="partners-h2" style={{ marginBottom: 6 }}>
              Want a custom hiring cut for your sector or campus?
            </h2>
            <p className="partners-section-sub" style={{ marginBottom: 0 }}>
              Book directly on Calendly or email {PARTNERS_EMAIL} with your target roles or company list.
            </p>
          </div>
          <div className="partners-cta-row">
            <a
              href={PARTNERS_CALENDLY_URL}
              target="_blank"
              rel="noreferrer"
              className="partners-btn-primary"
            >
              <Calendar size={16} aria-hidden="true" />
              Book on Calendly
            </a>
            <a href={`mailto:${PARTNERS_EMAIL}`} className="partners-btn-secondary">
              <Mail size={16} aria-hidden="true" />
              {PARTNERS_EMAIL}
            </a>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}
