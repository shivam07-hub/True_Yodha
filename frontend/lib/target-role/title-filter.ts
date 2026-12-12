export type TitleFilterGroup = "positive" | "negative" | "seniority_boost"

export interface TitleFilterDraft {
  positive: string[]
  negative: string[]
  seniority_boost: string[]
}

const MIN_CHARS = 2
const MAX_CHARS = 60

export function cleanPhrase(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function addPhrase(
  draft: TitleFilterDraft,
  group: TitleFilterGroup,
  raw: string,
): { next: TitleFilterDraft; changed: boolean; error: string | null } {
  const phrase = cleanPhrase(raw)
  if (phrase.length < MIN_CHARS) {
    return { next: draft, changed: false, error: "Use at least 2 characters." }
  }
  if (phrase.length > MAX_CHARS) {
    return { next: draft, changed: false, error: "Keep phrases under 60 characters." }
  }
  const key = phrase.toLowerCase()
  const existing = draft[group]
  if (existing.some((item) => item.toLowerCase() === key)) {
    return { next: draft, changed: false, error: null }
  }
  const next: TitleFilterDraft = {
    positive: [...draft.positive],
    negative: [...draft.negative],
    seniority_boost: [...draft.seniority_boost],
  }
  next[group] = [...existing, phrase]
  // A phrase cannot sit in both Include and Exclude simultaneously.
  if (group === "positive") {
    next.negative = next.negative.filter((item) => item.toLowerCase() !== key)
  } else if (group === "negative") {
    next.positive = next.positive.filter((item) => item.toLowerCase() !== key)
  }
  return { next, changed: true, error: null }
}

export function removePhrase(
  draft: TitleFilterDraft,
  group: TitleFilterGroup,
  phrase: string,
): { next: TitleFilterDraft; changed: boolean; error: string | null } {
  const key = phrase.toLowerCase()
  const kept = draft[group].filter((item) => item.toLowerCase() !== key)
  if (group === "positive" && kept.length === 0) {
    return { next: draft, changed: false, error: "Keep at least one include phrase." }
  }
  if (kept.length === draft[group].length) {
    return { next: draft, changed: false, error: null }
  }
  return {
    next: { ...draft, [group]: kept },
    changed: true,
    error: null,
  }
}
