/**
 * Weave Showcase — every non-empty subsection on the user's CV, mapped 1:1 to
 * this job's `hidden_items` projection and Mentor's weave scope.
 *
 * Pure domain module (no React, no network):
 *   - Selected (blue)   = visible on this job's CV (`!hidden`) and included in
 *                         Mentor's weave when `mode === "tailored"`.
 *   - Deselected (card) = added to `hidden_items` for this job only (Master CV
 *                         is untouched) and skipped by Mentor during weaving.
 */
import type { CVStructured } from "@/lib/api"
import { isBlank, itemId, renderDeterministic } from "@/lib/cv-compose"

export type ShowcaseKind =
  | "summary"
  | "skills_line"
  | "experience"
  | "projects"
  | "education"
  | "achievements"
  | "certs"

export type ShowcaseGroup = "top" | "experience" | "projects_credentials"
export type ShowcaseMode = "tailored" | "verbatim"

export interface ShowcaseItem {
  key: string
  kind: ShowcaseKind
  group: ShowcaseGroup
  sectionIndex: number
  title: string
  subtitle: string
  mode: ShowcaseMode
  itemIds: string[]
  selected: boolean
  coreBlock: boolean
}

export interface WeaveScopePayload {
  selectedRoles: number[]
  selectedProjects: number[]
  includeSummary: boolean
  includeSkillsLine: boolean
}

export interface ShowcaseFitEstimate {
  fitsOnePage: boolean
  estimatedPages: number
  selectedCount: number
  totalCount: number
  label: string
}

function bulletCountLabel(count: number): string {
  if (count <= 0) return ""
  return `${count} ${count === 1 ? "bullet" : "bullets"}`
}

export function buildShowcaseItems(
  cv: CVStructured,
  hidden: Set<string>,
): ShowcaseItem[] {
  const items: ShowcaseItem[] = []

  if (cv.summary && !isBlank(cv.summary)) {
    const id = itemId("summary", 0, cv.summary)
    items.push({
      key: "summary:0",
      kind: "summary",
      group: "top",
      sectionIndex: 0,
      title: "Professional Summary",
      subtitle: "",
      mode: "tailored",
      itemIds: [id],
      selected: !hidden.has(id),
      coreBlock: false,
    })
  }

  if (cv.skills_line && !isBlank(cv.skills_line)) {
    const id = itemId("skills_line", 0, cv.skills_line)
    items.push({
      key: "skills_line:0",
      kind: "skills_line",
      group: "top",
      sectionIndex: 0,
      title: "Core Skills & Tools",
      subtitle: "",
      mode: "tailored",
      itemIds: [id],
      selected: !hidden.has(id),
      coreBlock: false,
    })
  }

  cv.experience.forEach((exp, i) => {
    const nonEmptyBullets = exp.bullets
      .map((b, j) => ({ text: b, j }))
      .filter(({ text }) => !isBlank(text))
    if (isBlank(exp.company) && isBlank(exp.role) && nonEmptyBullets.length === 0) return
    const ids = nonEmptyBullets.map(({ text, j }) => itemId("exp_bullet", i * 100 + j, text))
    const title = [exp.company?.trim(), exp.role?.trim()].filter(Boolean).join(" · ") || "Experience role"
    const subtitle = [exp.dates?.trim(), bulletCountLabel(nonEmptyBullets.length)].filter(Boolean).join(" · ")
    items.push({
      key: `experience:${i}`,
      kind: "experience",
      group: "experience",
      sectionIndex: i,
      title,
      subtitle,
      mode: "tailored",
      itemIds: ids,
      selected: ids.length === 0 ? true : ids.some(id => !hidden.has(id)),
      coreBlock: nonEmptyBullets.length > 0,
    })
  })

  cv.projects.forEach((proj, i) => {
    const nonEmptyBullets = proj.bullets
      .map((b, j) => ({ text: b, j }))
      .filter(({ text }) => !isBlank(text))
    if (isBlank(proj.name) && nonEmptyBullets.length === 0) return
    const ids = nonEmptyBullets.map(({ text, j }) => itemId("proj_bullet", i * 100 + j, text))
    const name = proj.name?.trim()
    const title = name ? `Project · ${name}` : "Project"
    const subtitle = [proj.dates?.trim(), bulletCountLabel(nonEmptyBullets.length)].filter(Boolean).join(" · ")
    items.push({
      key: `projects:${i}`,
      kind: "projects",
      group: "projects_credentials",
      sectionIndex: i,
      title,
      subtitle,
      mode: "tailored",
      itemIds: ids,
      selected: ids.length === 0 ? true : ids.some(id => !hidden.has(id)),
      coreBlock: nonEmptyBullets.length > 0,
    })
  })

  cv.education.forEach((edu, i) => {
    if (isBlank(edu.institution) && isBlank(edu.degree)) return
    const idLine = [edu.institution, edu.degree, edu.dates].filter(Boolean).join(" · ")
    const id = itemId("edu", i, idLine)
    const title = [edu.degree?.trim(), edu.institution?.trim()].filter(Boolean).join(" · ") || "Education"
    const subtitle = [edu.dates?.trim(), edu.grade?.trim()].filter(Boolean).join(" · ")
    items.push({
      key: `education:${i}`,
      kind: "education",
      group: "projects_credentials",
      sectionIndex: i,
      title,
      subtitle,
      mode: "verbatim",
      itemIds: [id],
      selected: !hidden.has(id),
      coreBlock: false,
    })
  })

  ;(cv.achievements ?? []).forEach((ach, i) => {
    if (isBlank(ach)) return
    const id = itemId("achievement", i, ach)
    items.push({
      key: `achievements:${i}`,
      kind: "achievements",
      group: "projects_credentials",
      sectionIndex: i,
      title: ach.trim(),
      subtitle: "Achievement",
      mode: "verbatim",
      itemIds: [id],
      selected: !hidden.has(id),
      coreBlock: false,
    })
  })

  cv.certs.forEach((cert, i) => {
    if (isBlank(cert)) return
    const id = itemId("cert", i, cert)
    items.push({
      key: `certs:${i}`,
      kind: "certs",
      group: "projects_credentials",
      sectionIndex: i,
      title: cert.trim(),
      subtitle: "Certification",
      mode: "verbatim",
      itemIds: [id],
      selected: !hidden.has(id),
      coreBlock: false,
    })
  })

  return items
}

export function canToggleShowcaseItem(items: ShowcaseItem[], key: string): boolean {
  const target = items.find(i => i.key === key)
  if (!target) return false
  if (!target.selected) return true
  if (target.itemIds.length === 0) return false
  if (!target.coreBlock) return true
  const selectedCoreCount = items.filter(i => i.coreBlock && i.selected).length
  return selectedCoreCount > 1
}

export function nextHiddenAfterToggle(hidden: Set<string>, item: ShowcaseItem): Set<string> {
  const next = new Set(hidden)
  if (item.selected) {
    for (const id of item.itemIds) next.add(id)
  } else {
    for (const id of item.itemIds) next.delete(id)
  }
  return next
}

export function scopeFromShowcase(items: ShowcaseItem[]): WeaveScopePayload {
  const selectedRoles = items
    .filter(i => i.kind === "experience" && i.selected)
    .map(i => i.sectionIndex)
  const selectedProjects = items
    .filter(i => i.kind === "projects" && i.selected)
    .map(i => i.sectionIndex)
  const summaryItem = items.find(i => i.kind === "summary")
  const skillsItem = items.find(i => i.kind === "skills_line")
  return {
    selectedRoles,
    selectedProjects,
    includeSummary: summaryItem ? summaryItem.selected : false,
    includeSkillsLine: skillsItem ? skillsItem.selected : false,
  }
}

export function loomRolesFromShowcase(items: ShowcaseItem[]): string[] {
  return items
    .filter(i => (i.kind === "experience" || i.kind === "projects") && i.selected)
    .map(i => i.title)
}

export function estimateShowcaseFit(
  cv: CVStructured,
  hidden: Set<string>,
): ShowcaseFitEstimate {
  const items = buildShowcaseItems(cv, hidden)
  const selectedCount = items.filter(i => i.selected).length
  const totalCount = items.length
  const text = renderDeterministic(cv, hidden)
  const rawLines = text.split("\n")
  let visualLines = 3 // Name + contact header
  for (const raw of rawLines) {
    const trimmed = raw.trim()
    if (!trimmed) {
      visualLines += 0.35
      continue
    }
    visualLines += Math.max(1, Math.ceil(trimmed.length / 92))
  }
  const PAGE_BUDGET_LINES = 46
  const fitsOnePage = visualLines <= PAGE_BUDGET_LINES
  const estimatedPages = fitsOnePage
    ? 1
    : Math.max(1.1, Math.round((visualLines / PAGE_BUDGET_LINES) * 10) / 10)
  const label = fitsOnePage
    ? `✓ Fits 1 page · ${selectedCount} of ${totalCount} on CV`
    : `~${estimatedPages.toFixed(1)} pages · ${selectedCount} of ${totalCount} on CV`
  return { fitsOnePage, estimatedPages, selectedCount, totalCount, label }
}
