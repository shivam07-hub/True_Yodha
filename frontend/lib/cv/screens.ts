/**
 * S3 (#54) — Ten deterministic CV quality screens (the nine screens, plus Years Claimed).
 *
 * Pure functions, zero model calls. Returns findings in the exact `ContentFinding`
 * shape of `runContentChecks` so `useCvDiagnosis` feeds them through the single
 * rail pipeline (`buildFixes` → `buildIssues` → `WorkstationRail` / `MobileFixQueue`)
 * with no second code path.
 *
 * JD screens (#1 Location and #9 Unanswered ask) run ONLY when `opts.job` is
 * supplied (a job's CV), never on the master CV.
 * Screen #5 (Contradicted figure) reads the previous version's text from the
 * versions list already loaded on the CV page; when none is loaded, it skips
 * and records why in `skippedScreens`.
 */
import type { CVStructured, CVVersion } from "@/lib/api"
import { isBlank, itemId, renderDeterministic } from "@/lib/cv-compose"
import { hasCvContent } from "@/lib/cv/durable-answer"
import { hiddenLineTexts } from "@/lib/cv/hidden-lines"
import type { ContentBulletRef, ContentFinding } from "@/components/cv/builder/content-checks"

export interface CoverageGapLike {
  requirement: string
  status: string
  source?: string
  story_pointer?: string
}

export interface CvScreensJobContext {
  /** Job's city or location string (e.g. "Bengaluru", "Mumbai, India"). */
  jobCity?: string | null
  /** Work mode ("remote", "hybrid", "onsite"). Remote postings skip the city screen. */
  locationMode?: string | null
  /** Pre-filtered missing JD asks, if the caller already extracted them. */
  unansweredAsks?: readonly string[]
  /** Raw coverage panel rows (reused directly — never recomputed). */
  coverageRows?: readonly CoverageGapLike[]
}

export interface CvScreensOptions {
  hiddenIids?: ReadonlySet<string>
  /** Previous CV version's text. When absent/empty, Screen 5 skips and says so. */
  previousVersionText?: string | null
  /** Present ONLY on a job's CV, NEVER on the master CV. */
  job?: CvScreensJobContext | null
  /** Clock anchor for open-ended ("Present") roles in date math. */
  now?: Date
}

export interface SkippedScreen {
  screen: "contradicted-figure"
  reason: string
}

export interface CvScreensResult {
  findings: ContentFinding[]
  skippedScreens: SkippedScreen[]
}

// ── Shared vocabularies & precompiled patterns ───────────────────────────────

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "a", "an", "to",
  "of", "in", "on", "at", "by", "as", "is", "are", "was", "were", "be", "or",
  "our", "your", "their", "its", "across", "using", "via", "through", "over",
  "under", "per", "within", "both", "all",
])

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  eighteen: 18, twenty: 20, "twenty-four": 24, "twenty four": 24,
}

// ── Version helper for Screen 5 ──────────────────────────────────────────────

function textOfVersion(v: CVVersion): string {
  if (hasCvContent(v.cv_structured)) {
    return renderDeterministic(v.cv_structured, new Set(v.hidden_items ?? []))
  }
  return (v.body_text ?? "").trim()
}

/** Pick the immediately preceding CV version's text from the already-loaded
 *  versions list, or `null` when no earlier version exists. */
export function previousVersionTextFor(
  versions: readonly CVVersion[] | null | undefined,
  activeVersionId?: number | null,
  jobId?: string | null,
): string | null {
  if (!versions || versions.length < 2) return null
  const scoped = jobId
    ? versions.filter(v => v.job_id === jobId || v.kind === "baseline_upload")
    : versions.filter(v => v.kind === "baseline_upload")
  if (scoped.length < 2) return null

  const sorted = [...scoped].sort(
    (a, b) => (b.user_version_number - a.user_version_number) || (b.id - a.id),
  )

  if (activeVersionId != null) {
    const active = sorted.find(v => v.id === activeVersionId)
    if (active?.parent_version_id != null) {
      const parent = versions.find(v => v.id === active.parent_version_id)
      if (parent) {
        const text = textOfVersion(parent)
        if (text) return text
      }
    }
    const idx = sorted.findIndex(v => v.id === activeVersionId)
    if (idx >= 0 && idx + 1 < sorted.length) {
      const text = textOfVersion(sorted[idx + 1]!)
      return text || null
    }
  }

  const fallback = sorted[1]
  return fallback ? (textOfVersion(fallback) || null) : null
}

// ── Date range parsing (Screens 3, 8, 10) ────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
}

const OPEN_END_RE = /\b(?:present|current|now|ongoing|till\s+date|todate|today)\b/i
const RANGE_SPLIT_RE = /\s*(?:–|—|-|\bto\b)\s*/i
const NUMERIC_MY_RE = /\b(0?[1-9]|1[0-2])\s*[/.-]\s*((?:19|20)\d{2})\b/
const NUMERIC_YM_RE = /\b((?:19|20)\d{2})\s*[/.-]\s*(0?[1-9]|1[0-2])\b/
const WORD_MONTH_YEAR_RE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[a-z.,']*\s*['’]?(19\d{2}|20\d{2}|\d{2})\b/i
const YEAR_WORD_MONTH_RE =
  /\b(19\d{2}|20\d{2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i
const BARE_YEAR_RE = /\b(19[7-9]\d|20[0-4]\d)\b/

interface DateEndpoint {
  year: number
  /** 1..12 when stated, null when only a bare year was written. */
  month: number | null
}

interface ParsedRoleSpan {
  /** Earliest plausible start month index (year * 12 + month). */
  minStart: number
  /** Latest plausible start month index (conservative for overlap/stale). */
  maxStart: number
  /** Earliest plausible end month index (conservative for overlap/stale). */
  minEnd: number
  /** Latest plausible end month index (generous for total years claimed). */
  maxEnd: number
  isOpen: boolean
}

function normalizeTwoDigitYear(raw: string): number {
  if (raw.length === 4) return Number(raw)
  const n = Number(raw)
  return n >= 70 ? 1900 + n : 2000 + n
}

function parseEndpoint(part: string): DateEndpoint | null {
  const s = part.trim()
  if (!s) return null

  const my = s.match(NUMERIC_MY_RE)
  if (my) return { year: Number(my[2]), month: Number(my[1]) }

  const ym = s.match(NUMERIC_YM_RE)
  if (ym) return { year: Number(ym[1]), month: Number(ym[2]) }

  const wmy = s.match(WORD_MONTH_YEAR_RE)
  if (wmy) {
    const month = MONTHS[wmy[1]!.toLowerCase().slice(0, 3)] ?? null
    return { year: normalizeTwoDigitYear(wmy[2]!), month }
  }

  const ywm = s.match(YEAR_WORD_MONTH_RE)
  if (ywm) {
    const month = MONTHS[ywm[2]!.toLowerCase().slice(0, 3)] ?? null
    return { year: Number(ywm[1]!), month }
  }

  const by = s.match(BARE_YEAR_RE)
  if (by) return { year: Number(by[1]!), month: null }

  return null
}

function monthIndex(year: number, month: number): number {
  return year * 12 + (month - 1)
}

export function parseRoleDateSpan(dates: string | null | undefined, now: Date): ParsedRoleSpan | null {
  const raw = (dates ?? "").trim()
  if (!raw) return null

  const nowIdx = monthIndex(now.getUTCFullYear(), now.getUTCMonth() + 1)
  // Normalise numeric separators like "07/2025 - 06/2026" before splitting on hyphen
  const parts = raw.split(RANGE_SPLIT_RE).map(p => p.trim()).filter(Boolean)
  if (parts.length === 0) return null

  const startEp = parseEndpoint(parts[0]!)
  if (!startEp) return null

  const minStart = monthIndex(startEp.year, startEp.month ?? 1)
  const maxStart = monthIndex(startEp.year, startEp.month ?? 12)

  if (parts.length === 1) {
    if (OPEN_END_RE.test(raw)) {
      return { minStart, maxStart, minEnd: Math.max(maxStart, nowIdx), maxEnd: Math.max(minStart, nowIdx), isOpen: true }
    }
    const minEnd = monthIndex(startEp.year, startEp.month ?? 1)
    const maxEnd = monthIndex(startEp.year, startEp.month ?? 12)
    return { minStart, maxStart, minEnd, maxEnd, isOpen: false }
  }

  const tail = parts.slice(1).join(" ")
  if (OPEN_END_RE.test(tail)) {
    return {
      minStart,
      maxStart,
      minEnd: Math.max(maxStart, nowIdx),
      maxEnd: Math.max(minStart, nowIdx),
      isOpen: true,
    }
  }

  const endEp = parseEndpoint(tail)
  if (!endEp) return null

  const minEnd = monthIndex(endEp.year, endEp.month ?? 1)
  const maxEnd = monthIndex(endEp.year, endEp.month ?? 12)
  if (maxEnd < minStart) return null
  return { minStart, maxStart, minEnd, maxEnd, isOpen: false }
}

// ── Screen 1: Location (JD-only) ─────────────────────────────────────────────

const CITY_ALIASES: Record<string, string> = {
  bangalore: "bengaluru",
  bengaluru: "bengaluru",
  bombay: "mumbai",
  mumbai: "mumbai",
  "navi mumbai": "mumbai",
  thane: "mumbai",
  gurgaon: "gurugram",
  gurugram: "gurugram",
  "new delhi": "delhi",
  "delhi ncr": "delhi",
  ncr: "delhi",
  delhi: "delhi",
  noida: "noida",
  madras: "chennai",
  chennai: "chennai",
  calcutta: "kolkata",
  kolkata: "kolkata",
  poona: "pune",
  pune: "pune",
  secunderabad: "hyderabad",
  hyderabad: "hyderabad",
  trivandrum: "thiruvananthapuram",
  cochin: "kochi",
  baroda: "vadodara",
  mysore: "mysuru",
  mangalore: "mangaluru",
  vizag: "visakhapatnam",
  sf: "san francisco",
  nyc: "new york",
}

const NON_CITY_REGIONS = new Set([
  "india", "karnataka", "maharashtra", "telangana", "tamil nadu", "haryana",
  "uttar pradesh", "west bengal", "gujarat", "kerala", "rajasthan", "punjab",
  "andhra pradesh", "madhya pradesh", "odisha", "bihar", "assam", "goa",
  "usa", "us", "united states", "uk", "united kingdom", "apac", "emea",
  "global", "worldwide", "anywhere", "remote", "hybrid", "onsite", "on site",
  "in office", "work from home", "wfh", "pan india",
])

const REMOTE_JOB_RE = /\b(?:remote|anywhere|work\s+from\s+home|wfh|pan[- ]india)\b/i
const OPEN_ANYWHERE_RE =
  /\b(?:open\s+to\s+relocat(?:e|ing|ion)(?!\s+to\b)|willing\s+to\s+relocate(?!\s+to\b)|anywhere\s+in\s+india|pan[- ]india)\b/i
const OPEN_TO_CITIES_RE =
  /\b(?:open\s+to(?:\s+relocat(?:e|ing|ion)\s+to)?|willing\s+to\s+relocate\s+to|relocating\s+to)[:\s]+([^.;|\n]+)/gi

function canonicalCity(raw: string): string | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned || NON_CITY_REGIONS.has(cleaned)) return null
  return CITY_ALIASES[cleaned] ?? cleaned
}

function extractCities(raw: string | null | undefined): { cities: string[]; display: Map<string, string> } {
  const cities: string[] = []
  const display = new Map<string, string>()
  if (!raw?.trim()) return { cities, display }
  for (const part of raw.split(/[,/|·•;&]+|\band\b|\bor\b/i)) {
    const trimmed = part.replace(/\b(?:remote|hybrid|onsite|on-site|in-office|hq|office)\b/gi, "").trim()
    const canon = canonicalCity(trimmed)
    if (canon && !display.has(canon)) {
      cities.push(canon)
      display.set(canon, trimmed)
    }
  }
  return { cities, display }
}

function screenLocation(cv: CVStructured, job: CvScreensJobContext): ContentFinding[] {
  if (job.locationMode?.toLowerCase() === "remote") return []
  const rawJobCity = (job.jobCity ?? "").trim()
  if (!rawJobCity || REMOTE_JOB_RE.test(rawJobCity)) return []

  const jobParsed = extractCities(rawJobCity)
  if (jobParsed.cities.length === 0) return []

  const openProse = [cv.contact?.location ?? "", cv.summary ?? ""].join(" . ")
  if (OPEN_ANYWHERE_RE.test(openProse)) return []

  const cvCities = new Set<string>(extractCities(cv.contact?.location).cities)
  OPEN_TO_CITIES_RE.lastIndex = 0
  for (const m of openProse.matchAll(OPEN_TO_CITIES_RE)) {
    for (const c of extractCities(m[1]).cities) cvCities.add(c)
  }

  // NCR adjacency: Delhi / Gurugram / Noida commute as one metro market in India
  const ncr = new Set(["delhi", "gurugram", "noida"])
  if ([...cvCities].some(c => ncr.has(c))) {
    for (const c of ncr) cvCities.add(c)
  }

  if (jobParsed.cities.some(c => cvCities.has(c))) return []

  const shownJobCity = jobParsed.display.get(jobParsed.cities[0]!) ?? rawJobCity
  const cvLoc = (cv.contact?.location ?? "").trim()
  const detail = cvLoc
    ? `Job is in ${shownJobCity}; CV header lists ${cvLoc}`
    : `Job is in ${shownJobCity}, which your CV header does not list`

  return [{
    id: "location-mismatch:contact:-1:1",
    section: "contact",
    itemIndex: -1,
    bulletIndex: 1,
    kind: "Fix",
    category: "location-mismatch",
    offenders: cvLoc ? [cvLoc] : [],
    detail,
  }]
}

// ── Screen 2: Header title ───────────────────────────────────────────────────

const STUDENT_OR_SEEKER_TITLE_RE =
  /\b(?:student|undergraduate|graduate|fresher|aspiring|seeking|candidate|fellow|scholar)\b/i

const ROLE_SYNONYMS: Record<string, readonly string[]> = {
  sde: ["software", "development", "engineer"],
  swe: ["software", "engineer"],
  pm: ["product", "manager"],
  apm: ["product", "manager"],
  tpm: ["technical", "program", "product", "manager"],
  bdm: ["business", "development", "manager"],
  sdr: ["sales", "development", "representative"],
  bdr: ["business", "development", "representative"],
  ae: ["account", "executive"],
  qa: ["quality", "assurance", "engineer"],
  sdet: ["software", "test", "engineer"],
  ml: ["machine", "learning"],
  ai: ["artificial", "intelligence"],
  ux: ["user", "experience", "designer"],
  ui: ["user", "interface", "designer"],
  gtm: ["go", "market"],
  devops: ["devops", "infrastructure", "software", "engineer"],
  sre: ["site", "reliability", "software", "engineer"],
  backend: ["backend", "software"],
  frontend: ["frontend", "software"],
  fullstack: ["fullstack", "software"],
}

const GENERIC_ROLE_NOUNS = new Set([
  "manager", "engineer", "analyst", "consultant", "designer",
  "specialist", "executive", "officer", "coordinator", "architect", "developer",
])

const LEVEL_MODIFIERS = new Set([
  "senior", "sr", "junior", "jr", "lead", "principal", "staff", "associate",
  "assistant", "intern", "trainee", "entry", "mid", "level", "i", "ii", "iii",
  "iv", "1", "2", "3", "4",
])

const EXEC_RANKS = new Set([
  "vp", "president", "director", "chief", "cto", "cpo", "ceo", "cfo", "cmo", "coo", "partner",
])

function roleTokens(raw: string): { core: Set<string>; execRanks: Set<string> } {
  const core = new Set<string>()
  const execRanks = new Set<string>()
  const words = raw.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean)

  if (words.includes("vice") && words.includes("president")) execRanks.add("vp")

  for (const w of words) {
    if (EXEC_RANKS.has(w)) {
      execRanks.add(w === "president" && words.includes("vice") ? "vp" : w)
    }
    if (STOP_WORDS.has(w) || LEVEL_MODIFIERS.has(w)) continue
    const expanded = ROLE_SYNONYMS[w]
    if (expanded) {
      for (const tok of expanded) core.add(tok)
    } else if (w.length > 1) {
      core.add(w.replace(/s$/, ""))
    }
  }
  return { core, execRanks }
}

function visibleRoles(cv: CVStructured, hidden: ReadonlySet<string>): { index: number; exp: CVStructured["experience"][number] }[] {
  const out: { index: number; exp: CVStructured["experience"][number] }[] = []
  cv.experience.forEach((exp, index) => {
    if (!exp.role?.trim() && !exp.company?.trim() && exp.bullets.length === 0) return
    const nonBlank = exp.bullets.filter(b => !isBlank(b))
    if (nonBlank.length > 0 && nonBlank.every((_, bi) => hidden.has(itemId("exp_bullet", index * 100 + bi, exp.bullets[bi] ?? "")))) {
      return
    }
    out.push({ index, exp })
  })
  return out
}

function screenHeaderTitle(cv: CVStructured, hidden: ReadonlySet<string>): ContentFinding[] {
  const rawTitle = (cv.contact?.title ?? "").trim()
  if (!rawTitle || STUDENT_OR_SEEKER_TITLE_RE.test(rawTitle)) return []
  const roles = visibleRoles(cv, hidden)
  if (roles.length === 0) return []

  // Primary claim sits in the first headline segment before `|` / `·` / `—`
  const primaryClaim = rawTitle.split(/\s*[|·•—–]\s*/)[0]?.trim() || rawTitle
  const claim = roleTokens(primaryClaim)
  if (claim.core.size === 0) return []

  const heldRoles = roles.map(r => roleTokens(r.exp.role ?? ""))

  // Executive rank inflation (e.g. header says "VP of Engineering" with only "Software Engineer" roles)
  if (claim.execRanks.size > 0) {
    const rankSupported = [...claim.execRanks].every(rk =>
      heldRoles.some(hr => hr.execRanks.has(rk)),
    )
    if (!rankSupported) {
      return [{
        id: "unsupported-title:contact:-1:0",
        section: "contact",
        itemIndex: -1,
        bulletIndex: 0,
        kind: "Fix",
        category: "unsupported-title",
        offenders: [rawTitle],
        detail: `Header title “${primaryClaim}” matches no role on your CV`,
      }]
    }
  }

  const matched = heldRoles.some(hr => {
    if (hr.core.size === 0) return false
    let shared = 0
    for (const tok of claim.core) {
      if (hr.core.has(tok)) shared += 1
    }
    if (claim.core.size >= 2 && hr.core.size >= 2 && shared === 1) {
      const onlyShared = [...claim.core].find(tok => hr.core.has(tok))
      if (onlyShared && GENERIC_ROLE_NOUNS.has(onlyShared)) return false
    }
    return shared >= Math.ceil(claim.core.size * 0.5)
  })

  if (matched) return []

  return [{
    id: "unsupported-title:contact:-1:0",
    section: "contact",
    itemIndex: -1,
    bulletIndex: 0,
    kind: "Fix",
    category: "unsupported-title",
    offenders: [rawTitle],
    detail: `Header title “${primaryClaim}” matches no role on your CV`,
  }]
}

// ── Screen 3: Overlap ────────────────────────────────────────────────────────

const CONCURRENT_MARKER_RE =
  /\b(?:concurrent(?:ly)?|parallel|part[- ]time|fractional|advisor(?:y)?|board\s+member|freelance|consultant|consulting|side\s+project|volunteer(?:ing)?|visiting|adjunct|alongside)\b/i

function isMarkedConcurrent(exp: CVStructured["experience"][number]): boolean {
  const headerAndBullets = [exp.role, exp.company, exp.dates, exp.location, ...exp.bullets].join(" ")
  return CONCURRENT_MARKER_RE.test(headerAndBullets)
}

function screenRoleOverlap(cv: CVStructured, hidden: ReadonlySet<string>, now: Date): ContentFinding[] {
  const roles = visibleRoles(cv, hidden)
  if (roles.length < 2) return []

  const findings: ContentFinding[] = []
  const flaggedPairs = new Set<string>()

  for (let a = 0; a < roles.length; a++) {
    for (let b = a + 1; b < roles.length; b++) {
      const ra = roles[a]!
      const rb = roles[b]!
      if (isMarkedConcurrent(ra.exp) || isMarkedConcurrent(rb.exp)) continue

      const spanA = parseRoleDateSpan(ra.exp.dates, now)
      const spanB = parseRoleDateSpan(rb.exp.dates, now)
      if (!spanA || !spanB) continue

      const overlapStart = Math.max(spanA.maxStart, spanB.maxStart)
      const overlapEnd = Math.min(spanA.minEnd, spanB.minEnd)
      const overlapMonths = overlapEnd - overlapStart + 1
      if (overlapMonths <= 3) continue

      const pairKey = `${ra.index}:${rb.index}`
      if (flaggedPairs.has(pairKey)) continue
      flaggedPairs.add(pairKey)

      const nameA = ra.exp.company?.trim() || ra.exp.role?.trim() || `Role ${ra.index + 1}`
      const nameB = rb.exp.company?.trim() || rb.exp.role?.trim() || `Role ${rb.index + 1}`
      findings.push({
        id: `role-overlap:experience:${ra.index}:${rb.index}`,
        section: "experience",
        itemIndex: ra.index,
        bulletIndex: -1,
        kind: "Fix",
        category: "role-overlap",
        offenders: [ra.exp.dates, rb.exp.dates].filter(Boolean),
        detail: `${nameA} and ${nameB} overlap by ${overlapMonths} months with neither marked concurrent`,
      })
    }
  }
  return findings
}

// ── Figure extraction (Screens 4 & 5) ────────────────────────────────────────

interface ExtractedFigure {
  raw: string
  canonical: string
}

const FIGURE_TOKEN_RE =
  /(?:[$€£₹]\s*\d[\d,.]*\s*(?:cr|crores?|l|lakhs?|k|m|mn|b|bn)?\+?|\b(?:usd|inr|eur|gbp|rs\.?)\s*\d[\d,.]*\s*(?:cr|crores?|l|lakhs?|k|m|mn|b|bn)?\+?|\b\d[\d,.]*\s*(?:%|percent|bps|x|×)\b|\b\d[\d,.]*\s*(?:cr|crores?|lakhs?|k|m|mn|b|bn)\+?(?=\W|$)|\b\d{1,3}(?:,\d{2,3})+\+?|\b\d{3,}\+?)/gi

function canonicalizeFigure(raw: string): string | null {
  const cleaned = raw.trim().replace(/\+$/, "").trim()
  const lower = cleaned.toLowerCase().replace(/\s+/g, "")

  // Exclude bare 4-digit calendar years (1980..2039)
  if (/^(?:19[89]\d|20[0-3]\d)$/.test(lower)) return null

  // Exclude 0% and 100% — "100% uptime" and "100% quota" are distinct concepts
  if (lower === "100%" || lower === "0%" || lower === "100percent" || lower === "0percent") {
    return null
  }

  let currency = ""
  if (lower.startsWith("$") || lower.startsWith("usd")) currency = "usd:"
  else if (lower.startsWith("₹") || lower.startsWith("inr") || lower.startsWith("rs")) currency = "inr:"
  else if (lower.startsWith("€") || lower.startsWith("eur")) currency = "eur:"
  else if (lower.startsWith("£") || lower.startsWith("gbp")) currency = "gbp:"

  if (lower.endsWith("%") || lower.endsWith("percent")) {
    const n = Number(lower.replace(/[^0-9.]/g, ""))
    return Number.isFinite(n) ? `pct:${n}` : null
  }
  if (lower.endsWith("bps")) {
    const n = Number(lower.replace(/[^0-9.]/g, ""))
    return Number.isFinite(n) ? `bps:${n}` : null
  }
  if (lower.endsWith("x") || lower.endsWith("×")) {
    const n = Number(lower.replace(/[^0-9.]/g, ""))
    return Number.isFinite(n) ? `mult:${n}` : null
  }

  let mult = 1
  if (/(?:cr|crores?)$/.test(lower)) mult = 10_000_000
  else if (/(?:l|lakhs?)$/.test(lower)) mult = 100_000
  else if (/(?:b|bn)$/.test(lower)) mult = 1_000_000_000
  else if (/(?:m|mn)$/.test(lower)) mult = 1_000_000
  else if (/k$/.test(lower)) mult = 1_000

  const numPart = lower.replace(/^[$€£₹]|^(?:usd|inr|eur|gbp|rs\.?)/, "").replace(/(?:cr|crores?|l|lakhs?|b|bn|m|mn|k)$/, "").replace(/,/g, "")
  const val = Number(numPart)
  if (!Number.isFinite(val) || val === 0) return null

  const scaled = Math.round(val * mult * 100) / 100
  // Without currency or magnitude suffix, ignore small integers (< 100)
  if (!currency && mult === 1 && scaled < 100) return null
  return `${currency}num:${scaled}`
}

function extractFigures(text: string): ExtractedFigure[] {
  FIGURE_TOKEN_RE.lastIndex = 0
  const out: ExtractedFigure[] = []
  const seen = new Set<string>()
  for (const m of text.matchAll(FIGURE_TOKEN_RE)) {
    const raw = m[0].trim()
    const canonical = canonicalizeFigure(raw)
    if (!canonical || seen.has(canonical)) continue
    seen.add(canonical)
    out.push({ raw, canonical })
  }
  return out
}

interface ScannableLine extends ContentBulletRef {
  text: string
  /** Distinct role bucket (`exp:0`, `proj:1`), or `null` for CV-wide lines like Summary. */
  roleBucket: string | null
}

function collectVisibleLines(cv: CVStructured, hidden: ReadonlySet<string>): ScannableLine[] {
  const out: ScannableLine[] = []
  if (cv.summary?.trim() && !hidden.has(itemId("summary", 0, cv.summary))) {
    out.push({ section: "summary", itemIndex: -1, bulletIndex: -1, text: cv.summary, roleBucket: null })
  }
  cv.experience.forEach((exp, ei) => {
    exp.bullets.forEach((b, bi) => {
      if (!b.trim()) return
      if (hidden.has(itemId("exp_bullet", ei * 100 + bi, b))) return
      out.push({ section: "experience", itemIndex: ei, bulletIndex: bi, text: b, roleBucket: `exp:${ei}` })
    })
  })
  cv.projects.forEach((proj, pi) => {
    proj.bullets.forEach((b, bi) => {
      if (!b.trim()) return
      if (hidden.has(itemId("proj_bullet", pi * 100 + bi, b))) return
      out.push({ section: "projects", itemIndex: pi, bulletIndex: bi, text: b, roleBucket: `proj:${pi}` })
    })
  })
  return out
}

// ── Screen 4: Restated figure ────────────────────────────────────────────────

function screenRestatedFigures(lines: readonly ScannableLine[]): ContentFinding[] {
  const byFigure = new Map<string, { raw: string; hits: ScannableLine[] }>()
  for (const line of lines) {
    for (const fig of extractFigures(line.text)) {
      const entry = byFigure.get(fig.canonical) ?? { raw: fig.raw, hits: [] }
      entry.hits.push(line)
      byFigure.set(fig.canonical, entry)
    }
  }

  const findings: ContentFinding[] = []
  const flaggedLineRefs = new Set<string>()

  for (const { hits } of byFigure.values()) {
    const roleBuckets = new Set(hits.map(h => h.roleBucket).filter((b): b is string => b !== null))
    if (roleBuckets.size < 2 && hits.length < 3) continue

    // Flag the repeat occurrences (keep the first occurrence clean, or flag from the second onward so the user sees which lines repeat it)
    for (const h of hits.slice(1)) {
      const refKey = `${h.section}:${h.itemIndex}:${h.bulletIndex}`
      if (flaggedLineRefs.has(refKey)) continue
      flaggedLineRefs.add(refKey)

      const ownRaw = extractFigures(h.text).find(
        f => byFigure.get(f.canonical)?.hits === hits,
      )?.raw ?? extractFigures(hits[0]!.text)[0]?.raw ?? ""

      const scope = roleBuckets.size >= 2
        ? `${roleBuckets.size} different roles`
        : `${hits.length} lines`

      findings.push({
        section: h.section,
        itemIndex: h.itemIndex,
        bulletIndex: h.bulletIndex,
        id: `restated-figure:${refKey}`,
        kind: "Fix",
        category: "restated-figure",
        offenders: ownRaw ? [ownRaw] : [],
        occurrences: hits.length,
        detail: `“${ownRaw}” is restated across ${scope}`,
      })
    }
  }
  return findings
}

// ── Screen 5: Contradicted figure ────────────────────────────────────────────

const ALL_NUMBERS_STRIP_RE =
  /[$€£₹]?\s*\d[\d,.]*\s*(?:%|percent|bps|x|×|cr|crores?|l|lakhs?|k|m|mn|b|bn)?\+?/gi

function proseWords(text: string): string[] {
  return text
    .replace(ALL_NUMBERS_STRIP_RE, " ")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w))
}

/** Extract any meaningful number/percent/currency/count from a matched line pair
 *  (broader than Screen 4 so "cut latency 15%" vs "cut latency 30%" or "9 days" vs "3 days" works). */
const ANY_LINE_FIGURE_RE =
  /(?:[$€£₹]\s*\d[\d,.]*\s*(?:cr|crores?|l|lakhs?|k|m|mn|b|bn)?\+?|\b\d[\d,.]*\s*(?:%|percent|bps|x|×|cr|crores?|lakhs?|k|m|mn|b|bn)?\+?)/gi

function lineNumberTokens(text: string): { raw: string; norm: string }[] {
  ANY_LINE_FIGURE_RE.lastIndex = 0
  const out: { raw: string; norm: string }[] = []
  for (const m of text.matchAll(ANY_LINE_FIGURE_RE)) {
    const raw = m[0].trim()
    const norm = canonicalizeFigure(raw) ?? `raw:${raw.toLowerCase().replace(/[\s,+]/g, "")}`
    out.push({ raw, norm })
  }
  return out
}

function screenContradictedFigures(
  lines: readonly ScannableLine[],
  previousVersionText: string,
): ContentFinding[] {
  const currentExact = new Set(lines.map(l => l.text.trim().toLowerCase()))

  const prevCandidates = previousVersionText
    .split(/\r?\n/)
    .map(raw => raw.replace(/^[\s•\-–*▪▸◦]+/, "").trim())
    .filter(l => l.length >= 20 && !currentExact.has(l.toLowerCase()))
    .map(text => ({
      text,
      words: new Set(proseWords(text)),
      nums: lineNumberTokens(text),
    }))
    .filter(c => c.words.size >= 4 && c.nums.length > 0)

  if (prevCandidates.length === 0) return []

  const findings: ContentFinding[] = []
  for (const line of lines) {
    const currNums = lineNumberTokens(line.text)
    if (currNums.length === 0) continue
    const currWords = new Set(proseWords(line.text))
    if (currWords.size < 4) continue

    let best: { prev: (typeof prevCandidates)[number]; score: number } | null = null
    for (const cand of prevCandidates) {
      let shared = 0
      for (const w of currWords) if (cand.words.has(w)) shared += 1
      const denom = Math.max(currWords.size, cand.words.size)
      const score = denom > 0 ? shared / denom : 0
      if (shared >= 4 && score >= 0.8 && (!best || score > best.score)) {
        best = { prev: cand, score }
      }
    }
    if (!best) continue

    const prevNorms = new Set(best.prev.nums.map(n => n.norm))
    const currNorms = new Set(currNums.map(n => n.norm))
    const changedCurr = currNums.find(n => !prevNorms.has(n.norm))
    const changedPrev = best.prev.nums.find(n => !currNorms.has(n.norm))
    if (!changedCurr || !changedPrev) continue

    const refKey = `${line.section}:${line.itemIndex}:${line.bulletIndex}`
    findings.push({
      section: line.section,
      itemIndex: line.itemIndex,
      bulletIndex: line.bulletIndex,
      id: `contradicted-figure:${refKey}`,
      kind: "Fix",
      category: "contradicted-figure",
      offenders: [changedCurr.raw],
      detail: `Says “${changedCurr.raw}” here; your previous CV version said “${changedPrev.raw}”`,
    })
  }
  return findings
}

// ── Screen 6: Duplicate win ──────────────────────────────────────────────────

function contentWordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length > 2 && !STOP_WORDS.has(w)),
  )
}

function roleLabelFor(cv: CVStructured, line: ScannableLine): string {
  if (line.section === "experience") {
    const e = cv.experience[line.itemIndex]
    return e?.company?.trim() || e?.role?.trim() || `Role ${line.itemIndex + 1}`
  }
  if (line.section === "projects") {
    return cv.projects[line.itemIndex]?.name?.trim() || `Project ${line.itemIndex + 1}`
  }
  return "Summary"
}

function screenDuplicateWins(cv: CVStructured, lines: readonly ScannableLine[]): ContentFinding[] {
  const roleBullets = lines
    .filter(l => l.roleBucket !== null)
    .map(line => ({ line, words: contentWordSet(line.text) }))
    .filter(item => item.words.size >= 5)

  const findings: ContentFinding[] = []
  const flagged = new Set<string>()

  for (let i = 0; i < roleBullets.length; i++) {
    for (let j = i + 1; j < roleBullets.length; j++) {
      const a = roleBullets[i]!
      const b = roleBullets[j]!
      if (a.line.roleBucket === b.line.roleBucket) continue

      let shared = 0
      for (const w of a.words) if (b.words.has(w)) shared += 1
      const minRatio = shared / Math.min(a.words.size, b.words.size)
      const maxRatio = shared / Math.max(a.words.size, b.words.size)
      if (shared < 5 || minRatio < 0.7 || maxRatio < 0.55) continue

      const refKey = `${b.line.section}:${b.line.itemIndex}:${b.line.bulletIndex}`
      if (flagged.has(refKey)) continue
      flagged.add(refKey)

      const firstOwner = roleLabelFor(cv, a.line)
      findings.push({
        section: b.line.section,
        itemIndex: b.line.itemIndex,
        bulletIndex: b.line.bulletIndex,
        id: `duplicate-win:${refKey}`,
        kind: "Fix",
        category: "duplicate-win",
        offenders: [],
        detail: `Describes the same achievement already listed under ${firstOwner}`,
      })
    }
  }
  return findings
}

// ── Screen 7: Course as cert ─────────────────────────────────────────────────

const MOOC_PLATFORM_RE =
  /\b(?:coursera|udemy|edx|udacity|datacamp|pluralsight|codecademy|khan\s+academy|freecodecamp|linkedin\s+learning|skillshare|simplilearn|great\s+learning|upgrad|scaler|nptel|swayam)\b/i

const COURSE_WORD_RE =
  /\b(?:mooc|nanodegree|micro[- ]?credentials?|online\s+course|crash\s+course|bootcamp|masterclass|tutorial|for\s+beginners|zero\s+to\s+hero|intro(?:duction)?\s+to\b|\bcourse\b)\b/i

const ACCREDITED_CERT_RE = /\bcertified\b/i

function screenCourseAsCert(cv: CVStructured, hidden: ReadonlySet<string>): ContentFinding[] {
  const findings: ContentFinding[] = []
  cv.certs.forEach((cert, i) => {
    if (isBlank(cert)) return
    if (hidden.has(itemId("cert", i, cert))) return
    const text = cert.trim()
    const isMoocPlatform = MOOC_PLATFORM_RE.test(text)
    const isCourseWord = COURSE_WORD_RE.test(text) && !ACCREDITED_CERT_RE.test(text)
    if (!isMoocPlatform && !isCourseWord) return

    findings.push({
      section: "certs",
      itemIndex: i,
      bulletIndex: -1,
      id: `course-as-cert:certs:${i}:-1`,
      kind: "Fix",
      category: "course-as-cert",
      offenders: [text],
      detail: `“${text}” names a course, not an accredited certification`,
    })
  })
  return findings
}

// ── Screen 8: Stale period ───────────────────────────────────────────────────

const RELATIVE_PERIOD_RE =
  /\b(?:in|within)\s+(?!the\s+first\b)(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|eighteen|twenty(?:[- ]four)?)\s+(weeks?|months?)\b/i

function parseSmallCount(token: string): number | null {
  const lower = token.toLowerCase().trim()
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower]!
  const n = Number(lower)
  return Number.isFinite(n) && n > 0 ? n : null
}

function screenStalePeriod(cv: CVStructured, hidden: ReadonlySet<string>, now: Date): ContentFinding[] {
  const findings: ContentFinding[] = []
  cv.experience.forEach((exp, ei) => {
    const span = parseRoleDateSpan(exp.dates, now)
    if (!span) return
    const roleMonths = span.minEnd - span.maxStart + 1
    if (roleMonths <= 6) return

    exp.bullets.forEach((bullet, bi) => {
      if (isBlank(bullet)) return
      if (hidden.has(itemId("exp_bullet", ei * 100 + bi, bullet))) return
      const m = bullet.match(RELATIVE_PERIOD_RE)
      if (!m) return
      const count = parseSmallCount(m[1] ?? "")
      if (count == null) return
      const unit = (m[2] ?? "").toLowerCase()
      const periodMonths = unit.startsWith("week") ? count / 4.345 : count
      if (roleMonths <= periodMonths + 6) return

      const phrase = m[0]
      findings.push({
        section: "experience",
        itemIndex: ei,
        bulletIndex: bi,
        id: `stale-period:experience:${ei}:${bi}`,
        kind: "Fix",
        category: "stale-period",
        offenders: [phrase],
        detail: `“${phrase}” looks stale inside this ${roleMonths}-month role`,
      })
    })
  })
  return findings
}

// ── Screen 9: Unanswered ask (JD-only) ───────────────────────────────────────

function visibleCvTextLower(cv: CVStructured, hidden: ReadonlySet<string>): string {
  const parts: string[] = []
  if (cv.contact?.title) parts.push(cv.contact.title)
  if (cv.summary && !hidden.has(itemId("summary", 0, cv.summary))) parts.push(cv.summary)
  cv.experience.forEach((e, ei) => {
    parts.push(e.role, e.company)
    e.bullets.forEach((b, bi) => {
      if (!hidden.has(itemId("exp_bullet", ei * 100 + bi, b))) parts.push(b)
    })
  })
  cv.projects.forEach((p, pi) => {
    parts.push(p.name)
    p.bullets.forEach((b, bi) => {
      if (!hidden.has(itemId("proj_bullet", pi * 100 + bi, b))) parts.push(b)
    })
  })
  cv.education.forEach((ed, i) => {
    const idLine = [ed.institution, ed.degree, ed.dates].filter(Boolean).join(" · ")
    if (!hidden.has(itemId("edu", i, idLine))) {
      parts.push(ed.institution, ed.degree, ...(ed.bullets ?? []))
    }
  })
  if (cv.skills_line && !hidden.has(itemId("skills_line", 0, cv.skills_line))) parts.push(cv.skills_line)
  ;(cv.achievements ?? []).forEach((a, i) => {
    if (!hidden.has(itemId("achievement", i, a))) parts.push(a)
  })
  cv.certs.forEach((c, i) => {
    if (!hidden.has(itemId("cert", i, c))) parts.push(c)
  })
  return parts.join(" \n ").toLowerCase()
}

function askAlreadyAnsweredLive(ask: string, cvLower: string): boolean {
  const trimmed = ask.trim().toLowerCase()
  if (!trimmed) return true
  if (cvLower.includes(trimmed)) return true
  const keywords = trimmed
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w) && w !== "experience" && w !== "strong" && w !== "knowledge" && w !== "proficiency" && w !== "ability")
  if (keywords.length === 0) return false
  return keywords.every(kw => cvLower.includes(kw))
}

function screenUnansweredAsks(
  cv: CVStructured,
  hidden: ReadonlySet<string>,
  job: CvScreensJobContext,
): ContentFinding[] {
  const hiddenSet = hidden instanceof Set ? hidden : new Set(hidden)
  const hiddenTexts = hiddenSet.size > 0 ? hiddenLineTexts(cv, hiddenSet) : new Set<string>()

  const gaps: string[] = []
  if (job.unansweredAsks) {
    for (const a of job.unansweredAsks) if (a?.trim()) gaps.push(a.trim())
  } else if (job.coverageRows) {
    for (const row of job.coverageRows) {
      const becameGap = row.source === "cv" && row.story_pointer && hiddenTexts.has(row.story_pointer)
      if ((row.status === "gap" || becameGap) && row.requirement?.trim()) {
        gaps.push(row.requirement.trim())
      }
    }
  }
  if (gaps.length === 0) return []

  const cvLower = visibleCvTextLower(cv, hidden)
  const findings: ContentFinding[] = []
  const seen = new Set<string>()

  for (const ask of gaps) {
    const key = ask.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    if (askAlreadyAnsweredLive(ask, cvLower)) continue
    const slug = key.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)
    findings.push({
      section: "skills",
      itemIndex: -1,
      bulletIndex: -1,
      id: `unanswered-ask:${slug}`,
      kind: "Fix",
      category: "unanswered-ask",
      offenders: [ask],
      detail: `JD must-have missing from CV: “${ask}”`,
    })
  }
  return findings
}

// ── Screen 10: Years claimed ─────────────────────────────────────────────────

const SUMMARY_YEARS_CLAIM_RE =
  /\b(\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|eighteen|twenty)\s*\+?\s*(?:years?|yrs?)(?:'|\s+of)?\s+(?:[a-z-]+\s+){0,3}(?:experience|exp\b|track\s+record|background|expertise|career|in\b|building\b|leading\b|scaling\b|across\b|working\b|delivering\b|driving\b|managing\b)/i

const TITLE_YEARS_CLAIM_RE =
  /\b(\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s*\+?\s*(?:years?|yrs?)\b/i

function parseYearsToken(token: string): number | null {
  const lower = token.toLowerCase().trim()
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower]!
  const n = Number(lower)
  return Number.isFinite(n) && n > 0 && n <= 50 ? n : null
}

function formatYearsFromMonths(months: number): string {
  const yrs = Math.round((months / 12) * 10) / 10
  return Number.isInteger(yrs) ? `${yrs}` : yrs.toFixed(1)
}

function totalExperienceMonths(cv: CVStructured, now: Date): number | null {
  const nonEmpty = cv.experience.filter(
    e => Boolean(e.role?.trim() || e.company?.trim() || e.dates?.trim()),
  )
  if (nonEmpty.length === 0) return null

  const intervals: [number, number][] = []
  for (const exp of nonEmpty) {
    const span = parseRoleDateSpan(exp.dates, now)
    // If a real role has unparseable/missing dates, skip Screen 10 rather than undercount
    if (!span) return null
    intervals.push([span.minStart, span.maxEnd])
  }

  intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: [number, number][] = []
  for (const [s, e] of intervals) {
    const last = merged[merged.length - 1]
    if (!last || s > last[1] + 1) {
      merged.push([s, e])
    } else {
      last[1] = Math.max(last[1], e)
    }
  }

  let total = 0
  for (const [s, e] of merged) total += Math.max(0, e - s + 1)
  return total
}

function screenYearsClaimed(cv: CVStructured, hidden: ReadonlySet<string>, now: Date): ContentFinding[] {
  const totalMonths = totalExperienceMonths(cv, now)
  if (totalMonths == null) return []

  // Check Summary first, then header title
  if (cv.summary?.trim() && !hidden.has(itemId("summary", 0, cv.summary))) {
    const m = cv.summary.match(SUMMARY_YEARS_CLAIM_RE)
    if (m) {
      const claimed = parseYearsToken(m[1] ?? "")
      if (claimed != null && claimed * 12 > totalMonths + 3) {
        const dated = formatYearsFromMonths(totalMonths)
        return [{
          section: "summary",
          itemIndex: -1,
          bulletIndex: -1,
          id: "years-claimed:summary:-1:-1",
          kind: "Fix",
          category: "years-claimed",
          offenders: [m[0]],
          detail: `Summary claims ${m[1]}+ years; role dates add up to ${dated} years`,
        }]
      }
    }
  }

  const title = (cv.contact?.title ?? "").trim()
  if (title) {
    const m = title.match(TITLE_YEARS_CLAIM_RE)
    if (m) {
      const claimed = parseYearsToken(m[1] ?? "")
      if (claimed != null && claimed * 12 > totalMonths + 3) {
        const dated = formatYearsFromMonths(totalMonths)
        return [{
          section: "contact",
          itemIndex: -1,
          bulletIndex: 0,
          id: "years-claimed:contact:-1:0",
          kind: "Fix",
          category: "years-claimed",
          offenders: [m[0]],
          detail: `Header claims ${m[1]}+ years; role dates add up to ${dated} years`,
        }]
      }
    }
  }

  return []
}

// ── Public entry points ──────────────────────────────────────────────────────

export function runCvScreensWithMeta(
  cv: CVStructured,
  opts: CvScreensOptions = {},
): CvScreensResult {
  const hidden = opts.hiddenIids ?? new Set<string>()
  const now = opts.now ?? new Date()
  const lines = collectVisibleLines(cv, hidden)
  const findings: ContentFinding[] = []
  const skippedScreens: SkippedScreen[] = []

  // Screen 1 — Location (JD-only)
  if (opts.job) {
    findings.push(...screenLocation(cv, opts.job))
  }

  // Screen 2 — Header title
  findings.push(...screenHeaderTitle(cv, hidden))

  // Screen 3 — Overlap
  findings.push(...screenRoleOverlap(cv, hidden, now))

  // Screen 4 — Restated figure
  findings.push(...screenRestatedFigures(lines))

  // Screen 5 — Contradicted figure
  const prevText = (opts.previousVersionText ?? "").trim()
  if (!prevText) {
    skippedScreens.push({
      screen: "contradicted-figure",
      reason: "Version figure check skipped — no earlier CV version loaded.",
    })
  } else {
    findings.push(...screenContradictedFigures(lines, prevText))
  }

  // Screen 6 — Duplicate win
  findings.push(...screenDuplicateWins(cv, lines))

  // Screen 7 — Course as cert
  findings.push(...screenCourseAsCert(cv, hidden))

  // Screen 8 — Stale period
  findings.push(...screenStalePeriod(cv, hidden, now))

  // Screen 9 — Unanswered ask (JD-only)
  if (opts.job) {
    findings.push(...screenUnansweredAsks(cv, hidden, opts.job))
  }

  // Screen 10 — Years claimed
  findings.push(...screenYearsClaimed(cv, hidden, now))

  return { findings, skippedScreens }
}

export function runCvScreens(
  cv: CVStructured,
  opts: CvScreensOptions = {},
): ContentFinding[] {
  return runCvScreensWithMeta(cv, opts).findings
}
