import type { CVStructured } from "@/lib/api"
import { runContentChecks, type ContentBulletRef } from "@/components/cv/builder/content-checks"

const SECTION_ORDER: Record<ContentBulletRef["section"], number> = {
  contact: 0,
  summary: 1,
  experience: 2,
  projects: 3,
  skills: 4,
  certs: 5,
}

function lineText(cv: CVStructured, ref: ContentBulletRef): string {
  if (ref.section === "contact") {
    return ref.bulletIndex === 1 ? (cv.contact?.location ?? "") : (cv.contact?.title ?? "")
  }
  if (ref.section === "summary") return cv.summary ?? ""
  if (ref.section === "skills") return cv.skills_line ?? ""
  if (ref.section === "certs") return cv.certs[ref.itemIndex] ?? ""
  if (ref.bulletIndex < 0) return ""
  return cv[ref.section][ref.itemIndex]?.bullets[ref.bulletIndex] ?? ""
}

/** The first line, as the CV reads, that the playground would rewrite, and how
 *  many other lines it flags. One line with three findings is one line. */
export function flaggedLines(cv: CVStructured): { first: string; more: number } | null {
  const lines = new Map<string, ContentBulletRef>()
  for (const finding of runContentChecks(cv)) {
    lines.set(`${finding.section}:${finding.itemIndex}:${finding.bulletIndex}`, finding)
  }
  const [first] = [...lines.values()].sort(
    (a, b) =>
      SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || a.itemIndex - b.itemIndex || a.bulletIndex - b.bulletIndex,
  )
  const text = first ? lineText(cv, first) : ""
  return text ? { first: text, more: lines.size - 1 } : null
}
