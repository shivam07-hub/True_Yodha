/**
 * S1 (#48) — Detect leadership, sports, scholarships, and awards sitting inside
 * Summary, and move them to Achievements in one tap when the person asks.
 *
 * Pure, deterministic, zero model calls. Fires only when two or more clauses in
 * Summary match leadership/award patterns so a single incidental mention in a
 * work profile summary is never false-flagged.
 */
import type { CVStructured } from "@/lib/api"

const ABBREV_TOKENS = new Set([
  "eg", "ie", "vs", "etc", "dr", "mr", "ms", "mrs", "prof", "st", "jr", "sr",
  "inc", "ltd", "co", "corp", "ph", "btech", "mtech", "be", "me", "bsc", "msc",
  "ba", "ma", "bcom", "mcom", "phd", "mba", "us", "uk",
])

const LEADERSHIP_AWARD_PATTERNS: readonly RegExp[] = [
  // Scholarships, fellowships, medals, academic honors
  /\b(?:scholarships?|fellowships?|dean'?s\s+list|(?:gold|silver|bronze)\s+medal(?:ist)?|valedictorian|salutatorian|ntse|kvpy)\b/i,
  // Competitive ranks
  /\b(?:all[- ]india\s+rank|air\s*#?\d+|rank(?:ed)?\s+(?:#?\d+|first|second|third|\d+(?:st|nd|rd|th))\b|top\s+\d+(?:\.\d+)?%\s+(?:in|across|among)\b)/i,
  // Sports & level representation, team captaincy
  /\b(?:(?:state|national|district|zonal|university|inter[- ]college|inter[- ]university|inter[- ]iit|inter[- ]nit)[- ]level|captain|vice[- ]captain)\b/i,
  // Positions of responsibility (campus, club, fest, council, society)
  /\b(?:positions?\s+of\s+responsibility|general\s+secretary|(?:cultural|sports|technical|placement|alumni|student|club|fest|festival|committee|chapter|council|house)\s+(?:secretary|president|vice[- ]president|head|coordinator|convener|convenor|lead|captain|representative)|(?:president|vice[- ]president|secretary|treasurer|convener|convenor|coordinator|operations\s+head|head)\s+of\s+(?:the\s+|a\s+|an\s+)?[^.;\n]{0,40}\b(?:fest|festival|club|society|committee|council|chapter|cell|symposium|union|association|student|campus|house|mun)\b|head\s+(?:boy|girl)|student\s+council|campus\s+ambassador)\b/i,
  // Awards & competition wins (excludes business "won 3 enterprise contracts")
  /\b(?:winner|runner[- ]up|finalist|semi[- ]finalist|awardee|laureate|(?:first|1st|second|2nd|third|3rd)\s+(?:place|prize|position)|(?:won|awarded|received)\s+[^.;\n]{0,50}\b(?:award|prize|medal|trophy|scholarship|fellowship|hackathon|competition|olympiad|championship|contest)\b)/i,
]

function prevWordToken(text: string, dotIndex: number): string {
  let i = dotIndex - 1
  while (i >= 0 && /[A-Za-z.]/.test(text[i] ?? "")) i -= 1
  return text.slice(i + 1, dotIndex).replace(/\./g, "").toLowerCase()
}

/** Split summary prose into standalone sentences / semicolon-separated clauses. */
export function splitSummaryClauses(summary: string): string[] {
  const out: string[] = []
  let start = 0
  const n = summary.length

  const pushSlice = (end: number) => {
    const piece = summary.slice(start, end).replace(/^[\s;•|]+|[\s;•|]+$/g, "").trim()
    if (piece) out.push(piece)
  }

  let i = 0
  while (i < n) {
    const ch = summary[i]
    if (ch === "\n" || ch === ";" || ch === "•" || ch === "|") {
      pushSlice(i)
      i += 1
      start = i
      continue
    }
    if (ch === "…") {
      pushSlice(i)
      i += 1
      start = i
      continue
    }
    if (ch === "." && summary.slice(i, i + 3) === "...") {
      pushSlice(i)
      i += 3
      start = i
      continue
    }
    if (ch === "." || ch === "!" || ch === "?") {
      let j = i + 1
      while (j < n && (summary[j] === " " || summary[j] === "\t")) j += 1
      const next = summary[j] ?? ""
      const prev = ch === "." ? prevWordToken(summary, i) : ""
      const isAbbrev = ch === "." && (prev.length === 1 || ABBREV_TOKENS.has(prev))
      const isDecimal = ch === "." && i > 0 && /\d/.test(summary[i - 1] ?? "") && /\d/.test(summary[i + 1] ?? "")
      if (!isAbbrev && !isDecimal && (j >= n || (j > i + 1 && /[A-Z0-9"“'(]/.test(next)))) {
        pushSlice(i + 1)
        start = j
        i = j
        continue
      }
    }
    i += 1
  }
  if (start < n) pushSlice(n)
  return out
}

export function isLeadershipOrAwardClause(clause: string): boolean {
  const trimmed = clause.trim()
  if (!trimmed) return false
  return LEADERSHIP_AWARD_PATTERNS.some(re => re.test(trimmed))
}

function cleanAchievementLine(clause: string): string {
  return clause
    .replace(/^[\s•\-–*;|…]+/, "")
    .replace(/[\s;|…]+$/, "")
    .replace(/\.$/, "")
    .trim()
}

/** Returns the matched clauses when Summary has ≥2 leadership/award sentences, else []. */
export function findMisplacedSummaryAchievements(summary: string | null | undefined): string[] {
  if (!summary || !summary.trim()) return []
  const clauses = splitSummaryClauses(summary)
  const matched = clauses.filter(isLeadershipOrAwardClause)
  return matched.length >= 2 ? matched : []
}

/** One-tap forward pass: moves matched leadership/award sentences from Summary
 *  into Achievements on this CV, leaving work-profile sentences in Summary. */
export function moveMisplacedSummaryAchievements(cv: CVStructured): CVStructured {
  if (!cv.summary || !cv.summary.trim()) return cv
  const clauses = splitSummaryClauses(cv.summary)
  const matched: string[] = []
  const kept: string[] = []
  for (const clause of clauses) {
    if (isLeadershipOrAwardClause(clause)) matched.push(clause)
    else kept.push(clause)
  }
  if (matched.length < 2) return cv

  const existing = [...(cv.achievements ?? [])]
  const seen = new Set(existing.map(a => cleanAchievementLine(a).toLowerCase()))
  for (const raw of matched) {
    const line = cleanAchievementLine(raw)
    if (!line) continue
    const key = line.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    existing.push(line)
  }

  return {
    ...cv,
    summary: kept.length > 0 ? kept.join(" ") : null,
    achievements: existing,
  }
}
