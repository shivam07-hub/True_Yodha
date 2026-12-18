/**
 * issue-model — the ONE queue the workstation rail renders.
 *
 * Before the hierarchy redesign the rail had two tabs that were the same kind
 * of thing: "Fixes" (content-quality cards, actionable) and "ATS" (a read-only
 * pass/fail grid). A user with an empty summary saw a red ✗ they could not act
 * on, in a tab they had to go find. Handoff §4.4 collapses them: ATS rows live
 * in the same list, carry an `ats · <tag>` provenance, and are actionable.
 *
 * Three sources, one shape:
 *   line    — a content-quality fix anchored to a CV bullet (fix-model)
 *   ats     — a FAILING machine-readability check (ats-checks)
 *   section — an empty section the CV pane is already showing as a dashed
 *             placeholder, so the rail and the paper agree on what is missing
 *
 * Passing ATS checks never enter the queue — they collapse into the rail's
 * single green strip (§4.5). A queue that lists what is already fine is how the
 * old ATS tab buried the two rows that mattered under eight that did not.
 */
import type { CVStructured } from "@/lib/api"
import { moveMisplacedSummaryAchievements } from "@/lib/cv/misplaced-achievements"
import type { AtsCheck, AtsFixTarget } from "./ats-checks"
import type { V2Fix } from "./fix-model"
import type { ContentCategory } from "./content-checks"
import {
  ATS_EXPLAINERS,
  CHECK_EXPLAINERS,
  SECTION_EXPLAINERS,
  type CheckExample,
} from "./content-check-explainers"
import { SEVERITY_ORDER, atsSeverity, type Severity } from "./cv-severity"

export type IssueKind = "line" | "ats" | "section"
/** Where a non-line issue lands in the CV pane. Widens the ATS targets with the
 *  two master-owned sections the pane can also render empty. */
export type IssueTarget = AtsFixTarget | "education" | "achievements" | "certs"

/**
 * The free half of a row. Authored, static, instant — never a model call.
 *
 * This is the layer the 25 Aug redesign dropped: the only way to learn what was
 * wrong with a line was to trigger a rewrite, so understanding cost latency and
 * a coin. Now understanding is free and generation is the deliberate second act.
 */
export interface IssueBrief {
  /** Terse recruiter-POV reasons, from the authored playbook copy. */
  reasons: string[]
  /** The same defect written out fixed. Content checks only. */
  example?: CheckExample
}

export interface Issue {
  id: string
  kind: IssueKind
  severity: Severity
  /** Rank 3 — 12.5/600. Says the defect, never the remedy. */
  title: string
  /** Rank 4 — 9.5 mono uppercase. Says where it came from. */
  provenance: string
  /** Set for `line` issues: the host bullet + its rewrite payload. */
  fix: V2Fix | null
  /** Set for `ats` / `section` issues: the pane section to open. */
  target: IssueTarget | null
  /** Why this matters, free and instant. Never empty. */
  brief: IssueBrief
  /** Action word on a non-line row (or one-tap line move). `null` on line rows — those say
   *  "open on the line →" when active and nothing when not. */
  action: "Fix" | "Fix all" | "Add" | "Move" | null
  /** Label for the one-tap button when `apply` is present (defaults to "Fix all"). */
  applyLabel?: string
  /** Set when one tap fixes the issue: the shell applies it through the open
   *  document's editor instead of jumping to `target`. */
  apply?: (cv: CVStructured) => CVStructured
}

interface BuildIssuesInput {
  cv: CVStructured
  /** Content-quality fixes, already dismissal-filtered by the caller. */
  fixes: V2Fix[]
  /** Full ATS run — passing rows are filtered out here, not by the caller,
   *  so the green strip and the queue can never disagree on the count. */
  atsChecks: AtsCheck[]
  /** Master-owned sections are only invitable where they are editable. */
  sectionInvites?: boolean
}

/**
 * An authored example must never be mistakable for a quote of the user's own CV.
 *
 * On 2026-08-26 one was: the examples had been drafted off the CV open in the
 * test harness, so the "instead of" line under a real bullet named that user's
 * own employer, and he went looking for a line he had never written. The copy is
 * neutral now — this makes the failure mode impossible rather than unlikely, so
 * the next person to author an example cannot reintroduce it by accident.
 */
const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim()

function cvLines(cv: CVStructured): Set<string> {
  const out = new Set<string>()
  if (cv.summary?.trim()) out.add(norm(cv.summary))
  for (const e of cv.experience) for (const b of e.bullets) if (b.trim()) out.add(norm(b))
  for (const p of cv.projects) for (const b of p.bullets) if (b.trim()) out.add(norm(b))
  return out
}

const KIND_ORDER: Record<IssueKind, number> = { line: 0, ats: 1, section: 2 }
const SEVERITY_RANK: Record<Severity, number> = { blocking: 0, weak: 1, optional: 2 }

function sectionTargetForFix(f: V2Fix): IssueTarget | null {
  if (f.iid.startsWith("sec:contact")) return "contact"
  if (f.iid.startsWith("sec:experience")) return "experience"
  if (f.iid.startsWith("sec:certs")) return "certs"
  if (f.iid.startsWith("sec:skills")) return "skills"
  return null
}

export function buildIssues({
  cv, fixes, atsChecks, sectionInvites = true,
}: BuildIssuesInput): Issue[] {
  const own = cvLines(cv)
  const issues: Issue[] = fixes.map(f => {
    const isMisplaced = f.category === "misplaced-section"
    const sectionTarget = sectionTargetForFix(f)
    return {
      id: f.id,
      kind: "line" as const,
      severity: f.severity,
      title: f.title,
      provenance: f.provenance,
      fix: f,
      target: sectionTarget,
      action: isMisplaced ? "Move" : sectionTarget ? "Fix" : null,
      applyLabel: isMisplaced ? "Move to Achievements" : undefined,
      apply: isMisplaced ? moveMisplacedSummaryAchievements : undefined,
      brief: {
        reasons: CHECK_EXPLAINERS[f.category].reasons,
        example: exampleFor(f.category, own),
      },
    }
  })

  for (const c of atsChecks) {
    if (c.pass) continue
    issues.push({
      id: `ats:${c.tag}:${c.label}`,
      kind: "ats",
      severity: atsSeverity(c),
      title: c.detail ?? c.label,
      provenance: `ats · ${c.tag}`,
      fix: null,
      target: c.fix ?? null,
      action: c.apply ? "Fix all" : c.optional ? "Add" : "Fix",
      apply: c.apply,
      brief: { reasons: c.why ?? ATS_EXPLAINERS[c.tag] ?? [], example: c.example },
    })
  }

  if (sectionInvites) {
    if (cv.education.length === 0) {
      issues.push(invite("education", "Add an education section", "education"))
    }
  }

  return issues.sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    || (b.fix?.gain ?? 0) - (a.fix?.gain ?? 0))
}

/** The authored pair, unless either half would read as a quote of this CV. */
function exampleFor(category: ContentCategory, own: Set<string>): CheckExample | undefined {
  const e = CHECK_EXPLAINERS[category].example
  if (own.has(norm(e.before)) || own.has(norm(e.after))) return undefined
  return e
}

function invite(id: string, title: string, target: IssueTarget): Issue {
  return {
    id: `section:${id}`,
    kind: "section",
    severity: "optional",
    title,
    provenance: "optional",
    fix: null,
    target,
    action: "Add",
    brief: { reasons: SECTION_EXPLAINERS[id] ?? [] },
  }
}

export type TriageCounts = Record<Severity, number>

export function triageCounts(issues: readonly Issue[]): TriageCounts {
  const counts: TriageCounts = { blocking: 0, weak: 0, optional: 0 }
  for (const i of issues) counts[i.severity] += 1
  return counts
}

/** Required checks only — an optional miss is a nudge, never a failed check,
 *  so it must not drag the "N checks pass" strip. Mirrors atsScore. */
export function atsPassTally(checks: readonly AtsCheck[]): { passed: number; total: number } {
  const counted = checks.filter(c => !c.optional)
  return { passed: counted.filter(c => c.pass).length, total: counted.length }
}

export { SEVERITY_ORDER }
