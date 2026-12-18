/**
 * S2 (#51) — Outcome vs size classifier for CV bullets.
 *
 * Pure, deterministic, zero model calls. Distinguishes a number that states
 * what changed ("outcome") from a number that only states how big something was
 * ("scope"), while leaving numberless lines ("none") to `unquantified`.
 *
 * Generous by design: any figure the rules cannot confidently place as pure
 * scope is treated as "outcome" — a false flag costs the reader's trust in
 * every other row in the rail.
 */

export type OutcomeClass = "outcome" | "scope" | "none"

const NUMBER_WORDS =
  "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen"
  + "|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty"
  + "|sixty|seventy|eighty|ninety"
const MAGNITUDE_WORDS = "thousands?|millions?|billions?|lakhs?|crores?|dozens?|hundreds?"

const QUANTITY_RE = new RegExp(
  `(\\d|[%$€£₹]|\\b(?:${NUMBER_WORDS}|${MAGNITUDE_WORDS})\\b)`,
  "i",
)

// ── Positive outcome signals (checked first so compound bullets pass) ─────────

const PERCENT_OR_RATE_RE = /%|\b(?:percent(?:age)?|bps|basis\s+points?)\b/i

const MULTIPLIER_RE =
  /\b\d+(?:\.\d+)?\s*[x×]\b|\b(?:doubl(?:ed|ing)|tripl(?:ed|ing)|quadrupl(?:ed|ing)|halv(?:ed|ing))\b/i

const SIGNED_DELTA_RE = /(?:^|[\s(])[+-]\s*[$€£₹]?\s*\d/

const FROM_TO_RE = new RegExp(
  `\\bfrom\\s+([~$€£₹+-]?\\s*(?:\\d[\\d,./a-z]*|\\b(?:zero|${NUMBER_WORDS})\\b))`
  + `(?:\\s+[a-z%]+){0,2}\\s+to\\s+`
  + `([~$€£₹+-]?\\s*(?:\\d[\\d,./a-z]*|\\b(?:zero|one|${NUMBER_WORDS})\\b))`,
  "i",
)

const BARE_YEAR_TOKEN_RE = /^(?:19[89]\d|20[0-4]\d)$/

const CHANGE_VERB_RE = new RegExp(
  "\\b(?:"
  + "cuts?|cutting|reduc(?:ed|es|ing)|lowers?|lowered|lowering|shrinks?|shrank|shrunk|slash(?:ed|ing)|trim(?:med|ming)|eliminat(?:ed|ing)"
  + "|grows?|grew|grown|growing|increas(?:ed|es|ing)|lifts?|lifted|lifting|boost(?:ed|ing)|rais(?:ed|es|ing)"
  + "|accelerat(?:ed|ing)|sped\\s+up|speed(?:ing)?\\s+up|shorten(?:ed|ing)|compress(?:ed|ing)"
  + "|sav(?:ed|es|ing|ings)|recover(?:ed|ing)|reclaim(?:ed|ing)"
  + "|wins?|won|winning|signs?|signed|signing|book(?:ed|ing)|generat(?:ed|ing)"
  + "|clos(?:ed|ing)\\s+(?:[~$€£₹\\d]|deals?|contracts?|accounts?)"
  + "|deliver(?:ed|ing)\\s+[~$€£₹]\\s*\\d"
  + "|achiev(?:ed|es|ing)|exceed(?:ed|ing)|surpass(?:ed|ing)|outperform(?:ed|ing)"
  + "|convert(?:ed|ing)|acquir(?:ed|ing)|retain(?:ed|ing)"
  + `|onboard(?:ed|ing)\\s+(?:\\d|${NUMBER_WORDS}|${MAGNITUDE_WORDS})`
  + ")\\b",
  "i",
)

const THROUGHPUT_OR_SLA_RE =
  /\b(?:p95|p99|uptime|downtime|sla|mttr|nps|csat|roi|roas|arr|mrr|gmv|ebitda|churn|bounce\s+rate|error\s+rate)\b|\b(?:requests?|req|rps|qps|tps|events?|msg|messages?)\s*\/\s*(?:s|sec|second|min|minute|hr|hour|day)\b/i

// ── Scope patterns (countable things, durations, bare calendar years) ─────────

const BARE_CALENDAR_RE = /\b(?:19[89]\d|20[0-4]\d)\b|\b(?:FY|CY|Q[1-4])\s*'?\d{2,4}\b/gi

const HYPHENATED_SCOPE_RE = new RegExp(
  `\\b(?:\\d+|${NUMBER_WORDS})-(?:level|tier|stage|phase|step|pillar|layer|point|part|week|month|day|year|hour|page|slide|module|dimension|track|person|member|engineer|developer|city|country|state|store|site)s?\\b`,
  "i",
)

const GROUP_OF_SCOPE_RE = new RegExp(
  `\\b(?:team|group|cohort|batch|staff|crew|panel|committee|board|pool|portfolio|catalog|catalogue|inventory|fleet|budget|headcount|workforce)\\s+of\\s+[~$€£₹]?\\s*(?:\\d|${NUMBER_WORDS}|${MAGNITUDE_WORDS})`,
  "i",
)

const SCOPE_NOUNS =
  "clients?|customers?|accounts?|stakeholders?|executives?|leaders?|engineers?|developers?|designers?|analysts?|managers?|members?|people|staff|employees?|associates?|reps?|interns?|mentees?|students?|learners?|candidates?|applicants?|participants?|attendees?|visitors?|guests?|delegates?|speakers?|vendors?|suppliers?|partners?|agencies|distributors?|dealers?|merchants?|sellers?|teams?|squads?|pods?|departments?|units?|functions?|committees?|clubs?|chapters?"
  + "|levels?|tiers?|stages?|phases?|steps?|pillars?|layers?|modules?|dimensions?|tracks?|slides?|pages?|reports?|dashboards?|templates?|views?|screens?|endpoints?|apis?|tables?|pipelines?|workflows?|models?|metrics?|kpis?|features?|components?|microservices?|services?|repositories|repos|scripts?|playbooks?|sops?|documents?|docs|articles?|papers?|posts?|videos?|posters?|thumbnails?|sessions?"
  + "|events?|workshops?|webinars?|seminars?|conferences?|summits?|hackathons?|competitions?|demos?|presentations?|pitches?|meetings?|calls?|interviews?|reviews?|audits?|sprints?|ceremonies|standups?|trainings?|cohorts?|batches?|classes?|courses?|lectures?"
  + "|countries|states?|cities|regions?|markets?|territories|locations?|sites?|offices?|branches?|stores?|outlets?|plants?|warehouses?|facilities|skus?|items?|products?|parts?|assets?|devices?|machines?|vehicles?|chargers?|stations?|servers?|clusters?|nodes?|databases?|datasets?|records?|rows?|files?|tickets?|cases?|inquiries|budgets?"
  + "|years?|yrs?|months?|mos?|weeks?|wks?|days?|hours?|hrs?|quarters?|semesters?"

const COUNTABLE_SCOPE_RE = new RegExp(
  `(?:[$€£₹]?\\s*\\d[\\d,+.]*|\\b(?:${NUMBER_WORDS}|${MAGNITUDE_WORDS}))\\+?\\s+(?:[a-z/&'-]+\\s+){0,4}(?:${SCOPE_NOUNS})\\b`,
  "i",
)

function hasNonYearFromTo(text: string): boolean {
  const m = text.match(FROM_TO_RE)
  if (!m) return false
  const left = (m[1] ?? "").trim()
  const right = (m[2] ?? "").trim()
  if (BARE_YEAR_TOKEN_RE.test(left) && BARE_YEAR_TOKEN_RE.test(right)) return false
  return true
}

export function classify(line: string): OutcomeClass {
  const text = line.trim()
  if (!text || !QUANTITY_RE.test(text)) return "none"

  if (
    PERCENT_OR_RATE_RE.test(text)
    || MULTIPLIER_RE.test(text)
    || SIGNED_DELTA_RE.test(text)
    || hasNonYearFromTo(text)
    || CHANGE_VERB_RE.test(text)
    || THROUGHPUT_OR_SLA_RE.test(text)
  ) {
    return "outcome"
  }

  // If removing calendar years / quarters leaves no quantity, the only number was a bare year.
  const withoutCalendar = text.replace(BARE_CALENDAR_RE, "")
  if (!QUANTITY_RE.test(withoutCalendar)) return "scope"

  if (
    HYPHENATED_SCOPE_RE.test(withoutCalendar)
    || GROUP_OF_SCOPE_RE.test(withoutCalendar)
    || COUNTABLE_SCOPE_RE.test(withoutCalendar)
  ) {
    return "scope"
  }

  // Generous fallback: anything we cannot confidently call pure scope is treated as an outcome.
  return "outcome"
}
