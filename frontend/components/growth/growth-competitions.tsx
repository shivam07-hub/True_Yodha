import { Badge } from "@/components/ui/badge"

export interface CompetitorEntry {
  id: string
  loggedDate: string
  name: string
  url: string
  stage: string
  corePromise: string
  visualAndUxHook: string
  moatGapVsMyro: string
  queuedMyroMove: string
  teardownBeats: readonly string[]
}

export interface ShowcaseConcept {
  id: "A" | "B" | "C"
  title: string
  surface: string
  summary: string
  assetFile: string
}

export const SHOWCASE_BUNDLE_DIR =
  "~/Myro-local/marketing/competitors/2026-12-15_seekwise_showcase/"

export const SHOWCASE_CONCEPTS: readonly ShowcaseConcept[] = [
  {
    id: "A",
    title: "Concept A · Precision dark console story stage (Aarav's Bridge)",
    surface: "Dark console island + Newsreader display + 2D skill-bond canvas",
    summary:
      "5-beat interactive chapter pairing a live MNC skill-closeness network with 120ms semantic CV bullet surgery (Myro Score 14.0 → 32.4) and reachable MNC portal count.",
    assetFile: "concept_a_dark_console.jpg",
  },
  {
    id: "B",
    title: "Concept B · Two lenses, never averaged (Myrology × Live MNC data)",
    surface: "Web-only split observatory (auto-hidden on Android TWA ?shell=android)",
    summary:
      "Pairs Vedic & KP 10th-house career-theme gravitation directly beside live verified MNC opening counts across 271 employers and a 4-step action bridge.",
    assetFile: "concept_b_two_lenses_myrology_mnc.jpg",
  },
  {
    id: "C",
    title: "Concept C · Daylight cool-paper editorial & live A4 CV sheet",
    surface: "Daylight cool paper + sticky 4-step story rail + floating A4 CV diff",
    summary:
      "Keeps the light cool-paper surface while animating Grammarly-style red/green inline JD word diffs on a real A4 resume sheet tethered to live Deloitte, KPMG & Siemens demand.",
    assetFile: "concept_c_daylight_editorial_cv.jpg",
  },
]

export const COMPETITOR_ENTRIES: readonly CompetitorEntry[] = [
  {
    id: "seekwise",
    loggedDate: "2026-12-15",
    name: "SeekWise (Novi + WiseGuides)",
    url: "https://www.seekwise.si/#story",
    stage: "Pre-launch waitlist (#join only · India)",
    corePromise:
      "AI career and education decision assistant (Novi) paired with human expert validation (WiseGuides) and an adaptive milestone plan.",
    visualAndUxHook:
      "11-chapter viewport-locked dark theatre ('Jake's Story') powered by zero-dependency HTML5 2D canvas particle scenes, 120ms staggered messy-speech to signal-chip parsing (Ch. 6), inline SVG stroke-dashoffset adaptive timeline (Ch. 10), Newsreader italic serif display contrast, and a 5-step 3D perspective carousel.",
    moatGapVsMyro:
      "Packaging leads product today: zero live jobs, zero live CV parser/tailor, and zero verified student outcomes on page. Myro already runs 64,990+ live verified MNC jobs across 271 career portals, anonymous CV gap scoring, red/green inline CV Tailor, 4-step Prep Room, Shivam's 24h ₹199 Human Check, verified alumni outcomes (LandingOutcomes), and Myrology (Two Lenses · Never Averaged).",
    queuedMyroMove:
      "Spec #66 L10–L12 (queued right after active Branding & Outreach exercise): ship persona-led interactive CV surgery story stage, web-only Two-Lens Myrology × Live MNC career compass bridge, and Newsreader editorial display scale.",
    teardownBeats: [
      "Persona hook (Ch. 1–5): mirrors one 24-year-old B.Tech IT switcher ('Jake') circling across search, AI tools, networks, and forums before pitching features.",
      "Signature interaction (Ch. 6): dims and strikes through anxious filler words at 120ms staggers while highlighting Goal, Background, and Situation into structured chips.",
      "Zero-library motion stack: Next.js App Router + self-hosted Newsreader & Figtree + 4 vanilla 2D canvas stages + SVG stroke-dashoffset spline + prefers-reduced-motion support.",
      "Category-of-one counter: Myro pairs real ATS-verified MNC demand AND Myrology's broader life-theme chart lens — two truths SeekWise cannot replicate.",
    ],
  },
]

export function GrowthCompetitions() {
  return (
    <section className="gc-tab-panel" aria-label="Competitor intelligence tracker">
      <div className="gc-hint">
        Tracked competitors, visual/UX teardowns, and queued Myro counter-moves.
        Canonical doc: <strong>marketing/COMPETITORS.md</strong> · Offline Nano
        Banana renders &amp; clickable HTML prototype:{" "}
        <strong>{SHOWCASE_BUNDLE_DIR}</strong>
      </div>

      <div className="gc-comp-list">
        {COMPETITOR_ENTRIES.map((entry) => (
          <article className="gc-card gc-comp-card" key={entry.id}>
            <div className="gc-comp-head">
              <div>
                <h2>{entry.name}</h2>
                <div className="gc-slug">
                  Logged {entry.loggedDate} ·{" "}
                  <a href={entry.url} target="_blank" rel="noreferrer">
                    {entry.url} ↗
                  </a>
                </div>
              </div>
              <Badge variant="outline">{entry.stage}</Badge>
            </div>

            <dl className="gc-comp-grid">
              <div>
                <dt>Core pitch</dt>
                <dd>{entry.corePromise}</dd>
              </div>
              <div>
                <dt>Visual &amp; storytelling mechanics</dt>
                <dd>{entry.visualAndUxHook}</dd>
              </div>
              <div>
                <dt>Real asset vs. Myro</dt>
                <dd>{entry.moatGapVsMyro}</dd>
              </div>
              <div>
                <dt>Queued Myro counter-move (post-outreach backlog)</dt>
                <dd>{entry.queuedMyroMove}</dd>
              </div>
            </dl>

            <details className="gc-prepared gc-comp-details">
              <summary>Read beat-by-beat teardown &amp; 3 saved UI showcase options</summary>
              <div className="gc-comp-detail-body">
                <ul className="gc-comp-beats">
                  {entry.teardownBeats.map((beat) => (
                    <li key={beat}>{beat}</li>
                  ))}
                </ul>

                <div className="gc-issue-grid">
                  {SHOWCASE_CONCEPTS.map((concept) => (
                    <div className="gc-issue-card" key={concept.id}>
                      <h3>{concept.title}</h3>
                      <div className="gc-slug">{concept.surface}</div>
                      <p>{concept.summary}</p>
                      <div className="gc-slug">Render: {concept.assetFile}</div>
                    </div>
                  ))}
                </div>
              </div>
            </details>
          </article>
        ))}
      </div>
    </section>
  )
}
