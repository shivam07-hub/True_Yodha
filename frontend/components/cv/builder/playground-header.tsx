/**
 * PlaygroundHeader — job context, the asks-proved meter, Tailor / Apply / Download.
 * Requirements pill opens Skills; the job line opens the JD. The count rises as
 * an ask is proved (~480ms; reduced-motion lands instantly). "Match" is the
 * judge's number on the card and in Apply, never this one (MATCH1).
 */
"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { CV_TEMPLATES, type CVTemplate } from "@/lib/cv/templates"
import { displayCompany } from "./keyword-utils"
import { Icon } from "./icons"
import { provedPct, type AsksProved } from "./match-score"

/** Count the number up to its target — the one orchestrated moment. */
export function useCountUp(target: number): number {
  const [display, setDisplay] = useState(target)
  const fromRef = useRef(target)
  useEffect(() => {
    const reduce = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (reduce || fromRef.current === target) {
      fromRef.current = target
      setDisplay(target)
      return
    }
    const from = fromRef.current
    const span = target - from
    let raf = 0
    let startTs = 0
    const step = (ts: number) => {
      if (!startTs) startTs = ts
      const p = Math.min(1, (ts - startTs) / 480)
      const eased = 1 - (1 - p) * (1 - p)
      setDisplay(Math.round(from + span * eased))
      if (p < 1) raf = requestAnimationFrame(step)
      else fromRef.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return display
}

export function scoreBand(score: number): "high" | "mid" | "low" {
  return score >= 80 ? "high" : score >= 65 ? "mid" : "low"
}

interface PlaygroundHeaderProps {
  jobTitle: string
  company: string
  reqCount: number
  /** Master / public meter: the 0–100 score the caption names. */
  ready?: number
  /** Job meter: the job's asks this CV proves. Null until coverage lands, and
   *  then nothing shows rather than a made-up count. */
  proof?: AsksProved | null
  /** Job only: asks this visit proved. */
  delta: number
  canApply: boolean
  applyHint: string
  saveState: string
  onBack: () => void
  onReqPill: () => void
  onApply: () => void
  /** Download the sheet as a PDF in the given template variant. Omitted template
   *  → the last-picked / default variant (non-menu paths). */
  onDownload: (template?: CVTemplate) => void
  /** "master" reshapes the SAME header for the Main-CV surface: brand "Main CV",
   *  a plain context line (no JD requirements pill), the score capped as the Myro
   *  Score, no delta chip, and the primary button labelled by primaryLabel. */
  variant?: "job" | "master"
  /** Master/anon context line, e.g. "v78 · autosaves" or "Free preview". */
  masterMeta?: string
  /** When set, masterMeta renders as a clickable pill (anon → sign-in invite). */
  onMeta?: () => void
  /** Primary button label (default "Apply with this CV"; master → "Done"). */
  primaryLabel?: string
  /** Hide the ⋯ overflow (master keeps download in the view-mode surface). */
  hideOverflow?: boolean
  /** Brand label. Default: "Main CV" on master, none on the job surface. */
  brandLabel?: string
  /** Score caption override (default per variant). */
  scoreCaption?: string
  /** Suppress the meter entirely when no score exists yet (first-run skill
   *  confirmation). A zeroed meter is not a neutral placeholder — it reads as
   *  a score of 0. `scoreCaption` still renders, so the header can say why. */
  hideScore?: boolean
  /** Number shown in place of the meter when hideScore is set (e.g. skills kept). */
  statusValue?: number
  /** Hide the back crumb when this surface has nowhere behind it. */
  hideBack?: boolean
  /** Hide the primary header button when the action lives elsewhere. */
  hideApply?: boolean
  /** Crumb label. Default matches the library/playground back action. */
  backLabel?: string
  /** When set (imported jobs only), the job line gains a pencil — the parser
   *  occasionally reads a page tagline as the role. Resolves once persisted. */
  onSaveJobMeta?: (v: { title: string; company: string }) => Promise<void>
  /** Click the role · company line to read the raw JD. The pane toolbar used to
   *  carry this button; the hierarchy redesign gives that toolbar to EDIT/SHEET
   *  and the page-fill meter, so job context comes home to the job line. */
  onJobLine?: () => void
  /** The second, quieter action beside the primary. Download is the primary on
   *  every surface (it is what the user came for and it cannot misfire); Apply
   *  opens an external page and arms the capture prompt, so it is a ghost until
   *  `secondaryLeads` says the primary's work is done. */
  secondaryLabel?: string
  onSecondary?: () => void
  secondaryHint?: string
  secondaryDisabled?: boolean
  /** The secondary takes the one accent: the file in hand is this sheet, so
   *  the next step is Apply. Desktop keeps positions and moves only emphasis;
   *  a phone gives the accent its wide first slot (playground-v2-rail.css). */
  secondaryLeads?: boolean
  /** The one named door — Tailor with Mentor. Accent until tailoring completes. */
  leadLabel?: string
  onLead?: () => void
  /** True once tailoring is done for this job (e.g. 0 gaps or surfaced): Tailor
   *  steps down to a completed secondary pill and Download CV takes the accent. */
  leadDone?: boolean
  /** Currently selected PDF export template, checked inside the Download menu. */
  activeTemplate?: CVTemplate
}

export function PlaygroundHeader({
  jobTitle, company, reqCount, ready = 0, proof = null, delta, canApply, applyHint, saveState,
  onBack, onReqPill, onApply, onDownload,
  variant = "job", masterMeta, onMeta, primaryLabel = "Apply with this CV", hideOverflow,
  brandLabel, scoreCaption, hideScore, statusValue, hideBack, hideApply,
  backLabel = "Back to CV library",
  onSaveJobMeta, onJobLine, secondaryLabel, onSecondary, secondaryHint, secondaryDisabled,
  secondaryLeads, leadLabel, onLead, leadDone = false, activeTemplate,
}: PlaygroundHeaderProps) {
  // One accent on the header, on the step that comes next:
  //   1. Tailor with Mentor (until tailored / 0 gaps)
  //   2. Download CV (once tailored)
  //   3. Apply / Open official opening (once downloaded)
  const accent = secondaryLeads && secondaryLabel && onSecondary && !secondaryDisabled
    ? "secondary"
    : onLead && !leadDone
      ? "lead"
      : "primary"
  const rank = (slot: typeof accent) => (accent === slot ? "cvb-v2-applybtn" : "cvb-v2-secondarybtn")
  const shown = useCountUp(ready)
  const provedShown = useCountUp(proof?.proved ?? 0)
  const [menuOpen, setMenuOpen] = useState(false)
  const dlWrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (dlWrapRef.current && !dlWrapRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false) }
    document.addEventListener("mousedown", onDown)
    window.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      window.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])
  const isMaster = variant === "master"
  // The job surface identifies itself by the job it is tailoring to, and the
  // nav already marks CV as the current section — a static "CV Playground"
  // beside the back chevron only read as a crumb to somewhere, and wasn't one.
  // Master/anon carry no job line, so there the label IS the identity.
  const brand = brandLabel ?? (isMaster ? "Main CV" : null)
  const knownCompany = displayCompany(company)
  const [editing, setEditing] = useState(false)
  const [titleDraft, setTitleDraft] = useState(jobTitle)
  const [companyDraft, setCompanyDraft] = useState(knownCompany)
  const [savingMeta, setSavingMeta] = useState(false)

  const openEdit = () => { setTitleDraft(jobTitle); setCompanyDraft(knownCompany); setEditing(true) }
  const saveMeta = async () => {
    const title = titleDraft.trim()
    if (!title || !onSaveJobMeta) return
    setSavingMeta(true)
    try { await onSaveJobMeta({ title, company: companyDraft.trim() }); setEditing(false) }
    finally { setSavingMeta(false) }
  }

  return (
    <header className="cvb-v2-head">
      {!hideBack && (
        <button type="button" className="cvb-v2-crumb" onClick={onBack} aria-label={backLabel}>
          <Icon name="chevron-right" size={12} style={{ transform: "rotate(180deg)" }} />
        </button>
      )}
      {brand && (
        <>
          <span className="cvb-v2-brand">{brand}</span>
          <span className="cvb-v2-headrule" aria-hidden />
        </>
      )}
      {isMaster ? (
        masterMeta && (onMeta
          ? <button type="button" className="cvb-v2-reqpill cvb-v2-metacta mono" onClick={onMeta}>{masterMeta}</button>
          : <span className="cvb-v2-jobline mono" title={masterMeta}>{masterMeta}</span>)
      ) : (
        <>
          {editing ? (
            <span className="cvb-v2-jobedit">
              <input className="cvb-v2-jobinput" value={titleDraft} placeholder="Role title"
                aria-label="Role title" autoFocus
                onChange={e => setTitleDraft(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") void saveMeta(); if (e.key === "Escape") setEditing(false) }} />
              <input className="cvb-v2-jobinput" value={companyDraft} placeholder="Company"
                aria-label="Company"
                onChange={e => setCompanyDraft(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") void saveMeta(); if (e.key === "Escape") setEditing(false) }} />
              <Button size="sm" loading={savingMeta} disabled={!titleDraft.trim()} onClick={() => void saveMeta()}>
                {savingMeta ? "Saving…" : "Save"}
              </Button>
              <Button variant="neutral" size="icon-sm" onClick={() => setEditing(false)} aria-label="Cancel">
                <Icon name="x" size={12} />
              </Button>
            </span>
          ) : (
            <>
              {onJobLine ? (
                <button type="button" className="cvb-v2-jobline cvb-v2-jobline--edit"
                  onClick={onJobLine} title="Read the job description">
                  {jobTitle}{knownCompany ? ` · ${knownCompany}` : ""}
                </button>
              ) : (
                <span className="cvb-v2-jobline" title={knownCompany ? `${jobTitle} · ${knownCompany}` : jobTitle}>
                  {jobTitle}{knownCompany ? ` · ${knownCompany}` : ""}
                </span>
              )}
              {onSaveJobMeta && (
                <button type="button" className="cvb-v2-jobcancel" onClick={openEdit}
                  aria-label="Edit role and company">
                  <Icon name="edit" size={12} />
                </button>
              )}
            </>
          )}
          {reqCount > 0 && (
            <button type="button" className="cvb-v2-reqpill mono" onClick={onReqPill}>
              {reqCount} requirements extracted →
            </button>
          )}
        </>
      )}

      <span className="cvb-v2-headspacer" aria-hidden />

      {saveState && <span className="cvb-v2-savestate mono" role="status" aria-live="polite">{saveState}</span>}

      {hideScore ? (
        (statusValue != null || scoreCaption) ? (
          <div className="cvb-v2-score">
            <div className="cvb-v2-score-nums">
              {statusValue != null && (
                <span className="cvb-v2-score-num mono tabnum">{statusValue}</span>
              )}
              {scoreCaption && <span className="cvb-v2-score-cap mono">{scoreCaption}</span>}
            </div>
          </div>
        ) : null
      ) : isMaster ? (
        <div className="cvb-v2-score" data-band={scoreBand(shown)}>
          <div className="cvb-v2-score-nums">
            <span className="cvb-v2-score-num mono tabnum">{shown}</span>
            <span className="cvb-v2-score-cap mono">{scoreCaption ?? "/100 · Myro Score"}</span>
          </div>
          <div className="cvb-v2-score-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={ready}
            aria-label="Myro Score">
            <div className="cvb-v2-score-fill" style={{ width: `${Math.max(0, Math.min(100, shown))}%` }} />
          </div>
        </div>
      ) : proof ? (
        <div className="cvb-v2-score" data-band={scoreBand(provedPct(proof))}>
          <div className="cvb-v2-score-nums">
            <span className="cvb-v2-score-num mono tabnum">{provedShown}</span>
            <span className="cvb-v2-score-cap mono">/{proof.total} asks proved</span>
          </div>
          <div className="cvb-v2-score-bar" role="meter" aria-valuemin={0} aria-valuemax={proof.total}
            aria-valuenow={proof.proved} aria-label="Asks proved">
            <div className="cvb-v2-score-fill" style={{ width: `${provedPct(proof)}%` }} />
          </div>
        </div>
      ) : null}

      {!isMaster && delta > 0 && <span className="cvb-v2-deltachip mono">▲ +{delta} proved</span>}

      {leadLabel && onLead && (
        <button
          type="button"
          className={leadDone ? `${rank("lead")} cvb-v2-donebtn` : rank("lead")}
          onClick={onLead}
        >
          {leadLabel}
        </button>
      )}

      {!hideApply && (
        hideOverflow ? (
          <button
            type="button"
            className={rank("primary")}
            onClick={onApply}
            disabled={!canApply}
            title={applyHint}
          >
            {primaryLabel}
          </button>
        ) : (
          <div className="cvb-dl-split" data-accent={accent === "primary" ? "true" : undefined} ref={dlWrapRef}>
            <button
              type="button"
              className={rank("primary")}
              onClick={onApply}
              disabled={!canApply}
              title={applyHint}
            >
              {primaryLabel}
            </button>
            <button
              type="button"
              className="cvb-dl-caret"
              disabled={!canApply}
              onClick={() => setMenuOpen(o => !o)}
              aria-label="Choose CV template to download"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="Choose template (ATS Classic, Modern Minimal, Compact)"
            >
              <Icon name="chevron-down" size={14} />
            </button>
            {menuOpen && (
              <div className="cvb-pgc-menu" role="menu">
                <div className="cvb-pgc-menu-label mono">Download template</div>
                {CV_TEMPLATES.map(t => {
                  const isCurrent = activeTemplate === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitem"
                      className={isCurrent ? "cvb-dl-menu-item is-active" : "cvb-dl-menu-item"}
                      onClick={() => { setMenuOpen(false); onDownload(t.id) }}
                    >
                      <Icon name={isCurrent ? "check" : "download"} size={13} />
                      <span className="cvb-dl-menu-copy">
                        <span className="cvb-dl-menu-title">{t.label}</span>
                        <span className="cvb-dl-menu-desc">{t.description}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      )}

      {secondaryLabel && onSecondary && (
        <button
          type="button"
          className={rank("secondary")}
          onClick={onSecondary}
          disabled={secondaryDisabled}
          title={secondaryHint}
        >
          {secondaryLabel}
        </button>
      )}
    </header>
  )
}
