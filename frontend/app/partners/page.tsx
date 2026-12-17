import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Calendar, Download, Mail } from "lucide-react"
import { PublicTopNav } from "@/components/public/top-nav"
import { PublicFooter } from "@/components/public/public-footer"
import "./partners.css"

const BASE = "https://www.himyro.com"
const PARTNERS_CALENDLY_URL = "https://calendly.com/himyro/myro-discovery"
const PARTNERS_EMAIL = "hello@himyro.com"
const NEXT_BRIEF_MAILTO =
  "mailto:hello@himyro.com?subject=Send%20me%20the%20Next%20%26%202027%20Myro%20Hiring%20Brief&body=Hi%20Myro%20team%2C%0A%0APlease%20add%20me%20to%20the%20next%20edition%20and%202027%20Myro%20Hiring%20Briefs.%0A%0AOrganization%3A%20%0ASector%20or%20Campus%20Focus%3A%20"

export const metadata: Metadata = {
  title: "Partners & Year-End Hiring Briefs | Myro",
  description:
    "Download our complimentary December 2026 Year-End India MNC Hiring Briefs and public Myro introduction deck, request the 2027 editions, or book a 30-minute walkthrough.",
  alternates: { canonical: `${BASE}/partners` },
  robots: { index: true, follow: true },
  openGraph: {
    title: "Myro Partners — Verified India Hiring Intelligence & Year-End Briefs",
    description:
      "Real openings read directly from 273 employer portals, complimentary December 2026 Year-End Briefs, and direct founder walkthroughs.",
    type: "website",
    url: `${BASE}/partners`,
  },
}

const DOWNLOADS = [
  {
    tag: "9 Slides · Public Deck",
    title: "Myro Public Introduction Deck (Year-End 2026)",
    description:
      "Why applications go silent on ghost-heavy job boards, what 66,027 verified ATS openings show across 14 sectors, and how Myro helps candidates, campuses, EdTechs, and B2B teams.",
    href: "/downloads/myro-intro-deck.pdf",
    cta: "Download Intro Deck (PDF)",
  },
  {
    tag: "Year-End Brief · 3 Pages",
    title: "India Campus & EdTech Year-End Hiring Brief (Dec 2026)",
    description:
      "Live hiring volume across 14 sectors, city-by-city verified skills (Bengaluru, Mumbai, Hyderabad, Pune, Chennai, Delhi NCR), and a 30-day 2027 placement readiness blueprint.",
    href: "/downloads/myro-campus-hiring-brief-2026-12.pdf",
    cta: "Download Campus Year-End Brief",
  },
  {
    tag: "Year-End Brief · 3 Pages",
    title: "India MNC & B2B Year-End Hiring Brief (Dec 2026)",
    description:
      "Top 15 active employers with 7-day hiring inflow, sector ghost-job rates across external boards, and verified hiring-intent signals heading into 2027.",
    href: "/downloads/myro-b2b-hiring-brief-2026-12.pdf",
    cta: "Download B2B Year-End Brief",
  },
] as const

const STEPS = [
  {
    tag: "01 · Year-End Brief (Free)",
    title: "Start with verified market proof",
    description:
      "Download the complimentary December 2026 Year-End Brief for your audience or verify our live Hiring Panel, Ghost Job Index, and MCP endpoint with zero sign-up.",
  },
  {
    tag: "02 · Stay on the 2027 Brief List",
    title: "Get every next edition in your inbox",
    description:
      "Click once to request our Q1 2027 and upcoming sector editions so your placement cell, curriculum team, or hiring pipeline tracks real shifts every quarter.",
  },
  {
    tag: "03 · 30-Min Founder Walkthrough",
    title: "Pull live data for your exact market",
    description:
      "Book a 30-minute call with founder Shivam Pathak. Share your target roles, student batch, or competitor watchlist and we bring live ATS numbers to the call.",
  },
] as const

const TRACKS = [
  {
    tag: "₹25,000 – ₹1,50,000 / quarter",
    title: "Universities & Colleges",
    summary: "Built for placement cells, MBA and engineering deans, and career centres.",
    points: [
      "Weekly or quarterly India skill-demand briefs ahead of placement drives",
      "Batch-wide CV scoring, honest tailoring, and verified MNC openings for students",
      "Zero ghost-job waste: every tracked opening links directly to employer portals",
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
    title: "B2B Hiring, RPO & Growth Teams",
    summary: "Built for staffing agencies, employers, and B2B GTM teams.",
    points: [
      "Weekly verified hiring-intent drops across 273 MNCs plus Ghost Index checks",
      "2-week custom sprint wiring live ATS triggers into your GTM or recruiting workflow",
      "Direct role distribution through Myro Supported openings",
    ],
  },
] as const

const LIVE_PROOF = [
  { label: "Ghost Job Index", href: "/ghost-index" },
  { label: "Live 14-Sector Hiring Panel", href: "/hiring" },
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
          <p className="partners-kicker">Welcome Hub · Year-End 2026 Hiring Briefs</p>
          <h1 id="partners-heading" className="partners-h1">
            Real MNC job openings across India, verified directly at employer portals.
          </h1>
          <p className="partners-lead">
            One in three closed MNC listings stays advertised on external job boards for over six weeks. Myro reads 273 employer hiring systems directly so candidates, universities, EdTech platforms, and B2B teams act on real openings and live skill demand.
          </p>

          <div className="partners-cta-row">
            <a
              href={NEXT_BRIEF_MAILTO}
              className="partners-btn-primary"
            >
              <Mail size={16} aria-hidden="true" />
              Get the Next &amp; 2027 Briefs
              <ArrowRight size={15} aria-hidden="true" />
            </a>
            <a
              href={PARTNERS_CALENDLY_URL}
              target="_blank"
              rel="noreferrer"
              className="partners-btn-secondary"
            >
              <Calendar size={16} aria-hidden="true" />
              Book 30-min Discovery Call
            </a>
          </div>

          <div className="partners-stats" aria-label="Live Myro hiring database metrics">
            <div className="partners-stat">
              <div className="partners-stat-num">33.1%</div>
              <div className="partners-stat-lbl">Closed MNC jobs still advertised externally (avg 42.5d)</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">66,027</div>
              <div className="partners-stat-lbl">Live verified MNC openings tracked directly on ATS</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">273</div>
              <div className="partners-stat-lbl">Named employers verified across 14 sectors</div>
            </div>
            <div className="partners-stat">
              <div className="partners-stat-num">+9,101</div>
              <div className="partners-stat-lbl">New verified openings added in past 7 days</div>
            </div>
          </div>
          <p className="partners-source">
            Source: Myro Ghost Job Index &amp; Company Demand Pulse (16–17 Dec 2026). All B2B and institutional products use aggregate public employer listings only.
          </p>
        </section>

        <section className="partners-section" aria-labelledby="downloads-heading">
          <p className="partners-kicker">01 · Complimentary Year-End Welcome Kit</p>
          <h2 id="downloads-heading" className="partners-h2">
            Public intro deck and December 2026 Year-End Briefs
          </h2>
          <p className="partners-section-sub">
            Direct PDF downloads with zero forms. Forward them to your placement committee, curriculum lead, or hiring head ahead of 2027 planning.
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
          <p className="partners-kicker">02 · How Every Conversation Starts</p>
          <h2 id="how-heading" className="partners-h2">
            Verified data first, 2027 briefs next, custom walkthrough when ready
          </h2>
          <p className="partners-section-sub">
            Test our public numbers on your own schedule, opt in for upcoming 2027 editions, or book 30 minutes to see live demand for your exact roles.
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
          <p className="partners-kicker">03 · Where Myro Helps</p>
          <h2 id="tracks-heading" className="partners-h2">
            Three ways organizations work with Myro
          </h2>
          <p className="partners-section-sub">
            Every engagement uses live ATS hiring data verified directly from company portals.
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

        <section className="partners-bottom-cta" aria-label="Request 2027 briefs or book a call">
          <div>
            <p className="partners-kicker" style={{ marginBottom: 6 }}>
              Next Edition &amp; 2027 Briefs · Direct Founder Call
            </p>
            <h2 className="partners-h2" style={{ marginBottom: 6 }}>
              Want the Q1 2027 brief or a custom cut for your sector?
            </h2>
            <p className="partners-section-sub" style={{ marginBottom: 0 }}>
              Request the next brief in one click via {PARTNERS_EMAIL} or book 30 minutes directly on Calendly.
            </p>
          </div>
          <div className="partners-cta-row">
            <a href={NEXT_BRIEF_MAILTO} className="partners-btn-primary">
              <Mail size={16} aria-hidden="true" />
              Send Me Next &amp; 2027 Briefs
            </a>
            <a
              href={PARTNERS_CALENDLY_URL}
              target="_blank"
              rel="noreferrer"
              className="partners-btn-secondary"
            >
              <Calendar size={16} aria-hidden="true" />
              Book on Calendly
            </a>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}
