/**
 * WorkstationShell — the CV workstation, once, for all three surfaces.
 *
 * PublicPlayground, MasterWorkspace and PlaygroundView each hand-rolled the
 * same shell before this: their own toolbar, their own rail tabs, their own
 * zero state. They drifted (the anon rail had a read-only ATS tab; the master
 * rail had no ATS at all), and the hierarchy redesign would have had to be
 * applied three times and kept in sync forever.
 *
 * The shell owns the layout and the triage state — which line is open, which
 * severity is filtered, which rail lane is showing. Each surface supplies only
 * what is genuinely different: its header, its writes, its rewrite endpoint,
 * its second rail lane, and its terminal card.
 */
"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import type { CVStructured, UserSkillsByDomain } from "@/lib/api"
import type { PageFill } from "@/lib/cv/page-fill"
import { isPaperStructureChange, usePaperHistory } from "@/lib/cv/paper-history"
import type { SectionKey } from "@/lib/cv/section-order"
import type { AtsCheck } from "./ats-checks"
import type { IdentityLines } from "./cv-identity-card"
import type { RewriteFetcher } from "./use-line-rewrite"
import { CvDocument } from "./cv-document"
import { CvLineFix } from "./cv-line-fix"
import { CvLineRewrite } from "./cv-line-rewrite"
import { CvPaneToolbar } from "./cv-pane-toolbar"
import { CvDoNowBar, CvSeverityChips } from "./cv-mobile-triage"
import { WorkstationRail } from "./workstation-rail"
import type { V2Fix } from "./fix-model"
import type { Severity } from "./cv-severity"
import type { CvDiagnosis } from "./use-cv-diagnosis"
import type { Issue } from "./issue-model"

export interface WorkstationShellProps {
  header: ReactNode
  cv: CVStructured
  identity: IdentityLines
  hidden: Set<string>
  /** A job is in play, so a green line can honestly say "on target". */
  targeted: boolean
  atsChecks: AtsCheck[]
  /** The single CV scan for this render. The shell derives nothing from the CV
   *  itself — see useCvDiagnosis for why that matters. */
  diagnosis: CvDiagnosis
  pageFill: PageFill
  lineCount: number
  wordCount: number
  /** The print rendering of the same document, shown under SHEET. */
  sheet: ReactNode
  /** null ⇒ this surface has no second lane (logged out). */
  skillsLabel: string | null
  skillsPane?: ReactNode
  railFooter?: ReactNode
  /** Shown when the queue is clear and there is no Skills lane. */
  terminal?: ReactNode
  railLabel: string
  /** Where the rewrite request goes. Differs authed / anon. Takes the FIX, not
   *  a flag — the server needs to know what change was promised. */
  makeFetcher: (bullet: string, fix: V2Fix | null) => RewriteFetcher
  applying?: boolean
  onApplyRewrite: (args: { fix: V2Fix | null; oldText: string; newText: string }) => void
  /** "Not for this line". Hides the card; never returns its points. */
  onDismissFix?: (fix: V2Fix) => void
  onEditLine: (oldText: string, newText: string) => void
  onCopyLine?: (text: string) => void
  onToggleHidden?: (iid: string) => void
  onPatch?: (mut: (draft: CVStructured) => CVStructured) => void
  onReorderRoles?: (from: number, to: number) => void
  sectionOrder?: SectionKey[]
  onSectionOrder?: (order: SectionKey[]) => void
  identityEditable?: boolean
  onAddBullet?: (roleIndex: number, text: string) => void
  /** ATS-extracted skills, for the rank-4 chip line under each bullet. */
  userSkills?: UserSkillsByDomain | null
  /** Deep-link entry: `?tab=skills` lands on the Skills lane. */
  initialRailTab?: "fixes" | "skills"
  /** A header control asking for a lane. Bump `n` to re-request the same one. */
  requestRailTab?: { tab: "fixes" | "skills"; n: number } | null
  /** Deep-link entry: `?mentor=1&skill=…` resolves to one CV line and opens its
   *  rewrite. A new value re-opens; null leaves the user's own choice alone. */
  requestOpenIid?: string | null
  /** Over one page, the meter offers this. Absent when the CV fits or cannot hide a bullet. */
  onFitToOnePage?: () => void
  className?: string
}

export function WorkstationShell(props: WorkstationShellProps) {
  const {
    header, cv, identity, hidden, targeted, atsChecks, diagnosis, pageFill, lineCount,
    wordCount, sheet, skillsLabel, skillsPane, railFooter, terminal, railLabel,
    makeFetcher, applying, onApplyRewrite, onDismissFix,
    onEditLine, onCopyLine,
    onToggleHidden, onPatch, identityEditable, onAddBullet, userSkills,
    onReorderRoles, sectionOrder, onSectionOrder,
    initialRailTab, requestRailTab, requestOpenIid, onFitToOnePage, className,
  } = props

  const history = usePaperHistory()
  const cvRef = useRef(cv)
  cvRef.current = cv

  const [mode, setMode] = useState<"edit" | "sheet">("edit")
  const [railTab, setRailTab] = useState<"fixes" | "skills">(initialRailTab ?? "fixes")
  const [filter, setFilter] = useState<Severity | null>(null)
  // The FIX, not the line. A line can carry two findings — its verdict says
  // "2 fixes" — and keying on the line meant clicking a specific rail row
  // silently opened whichever fix happened to be first, with no way to reach
  // the other and nothing saying it existed.
  const [openFixId, setOpenFixId] = useState<string | null>(null)
  // A line named directly with no defect attached. The score map's "rewrite the
  // line that proves this skill" picks a line for the evidence it CARRIES, not
  // for a finding — and a line that proves a skill well is often a clean line.
  // Without this the deep link resolved to no fix and silently opened nothing.
  const [openBareIid, setOpenBareIid] = useState<string | null>(null)
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null)
  // Which rail row is expanded to its brief. Separate from activeIssueId on
  // purpose: reading why a line is flagged is free and must not imply that a
  // rewrite is running, or that one is about to.
  const [openIssueId, setOpenIssueId] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ iid: string; n: number } | null>(null)
  const [editRequest, setEditRequest] = useState<{ iid: string; n: number } | null>(null)
  const [fixedCount, setFixedCount] = useState(0)

  const { verdicts, fixes, issues, counts, atsPassed } = diagnosis
  const openFix = openFixId ? fixes.find(f => f.id === openFixId) ?? null : null
  const openIid = openFix?.iid ?? openBareIid
  /** Every fix on the open line, worst first. The card names its position so a
   *  "2 fixes" verdict and a one-fix card stop contradicting each other. */
  const siblings = openFix ? fixes.filter(f => f.iid === openFix.iid) : []
  const position = openFix
    ? { index: Math.max(0, siblings.findIndex(f => f.id === openFix.id)) + 1, total: siblings.length }
    : null

  function jump(iid: string) {
    setFlash(prev => ({ iid, n: (prev?.n ?? 0) + 1 }))
  }
  function closeCard() {
    setOpenFixId(null)
    setOpenBareIid(null)
    setActiveIssueId(null)
  }

  useEffect(() => {
    if (requestRailTab) setRailTab(requestRailTab.tab)
  }, [requestRailTab])

  // A deep link names one line. Open and jump to it once, then leave the user's
  // own choices alone — re-applying on every render would trap them on that row.
  useEffect(() => {
    if (!requestOpenIid) return
    setMode("edit")
    const named = fixes.find(f => f.iid === requestOpenIid)
    setOpenFixId(named?.id ?? null)
    setOpenBareIid(named ? null : requestOpenIid)
    setFlash(prev => ({ iid: requestOpenIid, n: (prev?.n ?? 0) + 1 }))
    // Resolved once, against the fixes present when the deep link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestOpenIid])
  /** Expanding a row: free, local, no network. Costs a paint. */
  function toggleIssue(issue: Issue) {
    setOpenIssueId(prev => (prev === issue.id ? null : issue.id))
  }
  /** Going to the line: scrolls the pane and opens the fix card there, still in
   *  its brief phase — the model runs only when the user asks on the line. */
  function goToIssue(issue: Issue) {
    // One tap fixes it: through the editor, so undo brings it back and the
    // paper changing is the confirmation.
    if (issue.apply && onPatch) {
      wrapPatch(issue.apply)
      setOpenIssueId(null)
      setActiveIssueId(null)
      return
    }
    setActiveIssueId(issue.id)
    // The brief moves to the line with the user. Leaving the rail copy expanded
    // puts the same three reasons and the same example on screen twice.
    setOpenIssueId(null)
    setMode("edit")
    if (issue.target) {
      setOpenFixId(null)
      const domId = issue.target === "skills" ? "skills_line" : issue.target
      document.getElementById(`cvw-sec-${domId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" })
      return
    }
    if (issue.fix) {
      setOpenFixId(issue.fix.id)
      jump(issue.fix.iid)
      return
    }
    setOpenFixId(null)
  }
  /** The line's own verdict button. No fix was named, so open the worst one on
   *  that line — buildFixes is already severity-ordered. */
  function openLine(iid: string) {
    const onLine = fixes.filter(f => f.iid === iid)
    if (onLine.length === 0) return
    const next = onLine.some(f => f.id === openFixId) ? null : onLine[0].id
    setOpenFixId(next)
    setActiveIssueId(next)
  }
  /** Step to the next fix on the same line, wrapping. */
  function nextOnLine() {
    if (siblings.length < 2 || !openFix) return
    const at = siblings.findIndex(f => f.id === openFix.id)
    const next = siblings[(at + 1) % siblings.length]
    setOpenFixId(next.id)
    setActiveIssueId(next.id)
  }

  function wrapToggle(iid: string) {
    onToggleHidden?.(iid)
    history.record({
      apply: () => onToggleHidden?.(iid),
      revert: () => onToggleHidden?.(iid),
    })
  }
  function wrapEdit(oldText: string, newText: string) {
    onEditLine(oldText, newText)
    history.record({
      apply: () => onEditLine(oldText, newText),
      revert: () => onEditLine(newText, oldText),
    })
  }
  function wrapPatch(mut: (d: CVStructured) => CVStructured) {
    if (!onPatch) return
    const before = structuredClone(cvRef.current)
    const after = mut(structuredClone(before))
    onPatch(() => after)
    if (isPaperStructureChange(before, after)) {
      history.record({
        apply: () => onPatch(() => structuredClone(after)),
        revert: () => onPatch(() => structuredClone(before)),
      })
    }
  }
  function wrapRoles(from: number, to: number) {
    if (!onReorderRoles) return
    onReorderRoles(from, to)
    history.record({
      apply: () => onReorderRoles(from, to),
      revert: () => onReorderRoles(to, from),
    })
  }
  function wrapSectionOrder(next: SectionKey[]) {
    if (!onSectionOrder) return
    const prev = [...(sectionOrder ?? [])]
    onSectionOrder(next)
    history.record({
      apply: () => onSectionOrder(next),
      revert: () => onSectionOrder(prev),
    })
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return
      e.preventDefault()
      if (e.shiftKey) history.redo()
      else history.undo()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [history])

  const next = issues[0]
  const nextLabel = next?.applyLabel
    ?? (next?.target
      ? (next.action === "Add" ? "Add it" : next.action === "Fix all" ? "Fix all" : "Open it")
      : next?.fix
        ? "Fix this line"
        : "Open it")

  return (
    <div className={`cvb-v2${className ? ` ${className}` : ""}`} data-tab={mode}>
      {header}
      <CvSeverityChips counts={counts} filter={filter} onFilter={setFilter} />

      <div className="cvb-v2-main">
        <section className="cvb-v2-editor" aria-label="Your CV">
          <CvPaneToolbar
            mode={mode}
            onMode={setMode}
            pageFill={pageFill}
            lineCount={lineCount}
            wordCount={wordCount}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onUndo={history.undo}
            onRedo={history.redo}
            onFitToOnePage={onFitToOnePage}
          />
          <div className="cvb-v2-editorbody">
            {mode === "sheet" ? sheet : (
              <CvDocument
                cv={cv}
                identity={identity}
                hidden={hidden}
                verdicts={verdicts}
                targeted={targeted}
                openIid={openIid}
                activeOffenders={openFix?.offenders}
                flash={flash}
                editRequest={editRequest}
                onOpenFix={openLine}
                onToggleHidden={onToggleHidden ? wrapToggle : undefined}
                onEditLine={wrapEdit}
                onCopyLine={onCopyLine}
                onPatch={onPatch ? wrapPatch : undefined}
                onReorderRoles={onReorderRoles ? wrapRoles : undefined}
                sectionOrder={sectionOrder}
                onSectionOrder={onSectionOrder ? wrapSectionOrder : undefined}
                identityEditable={identityEditable}
                onAddBullet={onAddBullet}
                userSkills={userSkills}
                renderRewrite={(iid, text) => {
                  const issue = openFix ? issues.find(i => i.id === openFix.id) : undefined
                  if (!openFix || !issue) {
                    // A line the user named with no defect to explain. There is
                    // no brief because there is no finding, and the ask was
                    // explicit, so the request fires on mount.
                    if (!openBareIid) return null
                    return (
                      <CvLineRewrite
                        key={iid}
                        fetcher={makeFetcher(text, null)}
                        applying={applying}
                        onApply={newText => {
                          onApplyRewrite({ fix: null, oldText: text, newText })
                          setFixedCount(n => n + 1)
                          closeCard()
                        }}
                        onDiscard={closeCard}
                      />
                    )
                  }
                  return (
                    <CvLineFix
                      key={openFix.id}
                      fix={openFix}
                      brief={issue.brief}
                      position={position}
                      onNext={siblings.length > 1 ? nextOnLine : undefined}
                      bullet={text}
                      makeFetcher={makeFetcher}
                      applying={applying}
                      onApply={newText => {
                        onApplyRewrite({ fix: openFix, oldText: text, newText })
                        setFixedCount(n => n + 1)
                        closeCard()
                      }}
                      onOneTap={issue.apply && onPatch ? () => {
                        wrapPatch(issue.apply!)
                        setFixedCount(n => n + 1)
                        closeCard()
                      } : undefined}
                      oneTapLabel={issue.applyLabel}
                      onEdit={() => {
                        setOpenFixId(null)
                        setEditRequest(p => ({ iid, n: (p?.n ?? 0) + 1 }))
                      }}
                      onDismiss={onDismissFix ? () => { onDismissFix(openFix); closeCard() } : undefined}
                      onDiscard={closeCard}
                    />
                  )
                }}
              />
            )}
          </div>
        </section>

        <WorkstationRail
          ariaLabel={railLabel}
          tab={railTab}
          onTab={setRailTab}
          skillsLabel={skillsLabel}
          skillsPane={skillsPane}
          issues={issues}
          counts={counts}
          filter={filter}
          onFilter={setFilter}
          activeIssueId={activeIssueId}
          openIssueId={openIssueId}
          onToggleIssue={toggleIssue}
          onGoIssue={goToIssue}
          onDismissIssue={onDismissFix ? i => i.fix && onDismissFix(i.fix) : undefined}
          atsChecks={atsChecks}
          atsPassed={atsPassed}
          fixedCount={fixedCount}
          skippedNotes={diagnosis.skippedScreens.map(s => s.reason)}
          terminal={terminal}
          footer={railFooter}
        />
      </div>

      {next && mode === "edit" && (
        <CvDoNowBar
          title={next.title}
          index={1}
          total={issues.length}
          ctaLabel={nextLabel}
          onCta={() => goToIssue(next)}
        />
      )}
    </div>
  )
}
