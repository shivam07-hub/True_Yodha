"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useQuery } from "@tanstack/react-query"
import {
  cv as cvApi,
  jobs as jobsApi,
  type CVStructured,
  type CVVersion,
  type JDCoverageResponse,
  type UserProfile,
} from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { previousVersionTextFor, type CvScreensJobContext } from "@/lib/cv/screens"
import { runAtsChecks } from "@/components/cv/builder/ats-checks"
import { CvFixBrief } from "@/components/cv/builder/cv-fix-brief"
import type { Issue } from "@/components/cv/builder/issue-model"
import { useCvDiagnosis } from "@/components/cv/builder/use-cv-diagnosis"
import { useDismissedFixes } from "@/components/cv/builder/use-dismissed-fixes"
import { Icon, type IconName } from "@/components/cv/builder/icons"
import { Button } from "@/components/ui/button"
import { jobDraftKey, type SaveStatus } from "@/lib/cv-autosave"
import { useJobDraftAutosave } from "@/lib/hooks/use-job-draft-autosave"
import { useMasterAutosave } from "@/lib/hooks/use-master-autosave"
import { MobileCVSectionEditor } from "./mobile-cv-sections"
import { useSectionTitle } from "@/components/cv/section-titles-provider"
import type { SectionKey } from "@/lib/cv/section-order"
import { MobileDocumentPreview } from "./mobile-document-preview"
import {
  previewContact,
  sectionSummary,
  type MobileCVSection,
  withContact,
} from "./mobile-cv-model"

const SESSION_SECTION_KEY = "myro-mobile-cv-section-v1"
const NO_HIDDEN: Set<string> = new Set()
/** Fixes shown before "Show all": three rows keep the section list above the fold at 375px. */
const QUEUE_PREVIEW = 3

/** The mobile tab that edits each CV section; its label is the person's heading. */
const HEADING_KEY: Partial<Record<MobileCVSection, SectionKey>> = {
  summary: "summary",
  experience: "experience",
  projects: "projects",
  skills: "skills_line",
  education: "education",
  achievements: "achievements",
  certifications: "certs",
}

const SECTIONS: { key: MobileCVSection; label: string; icon: IconName }[] = [
  { key: "contact", label: "Contact", icon: "target" },
  { key: "summary", label: "Summary", icon: "file" },
  { key: "experience", label: "Experience", icon: "tracker" },
  { key: "projects", label: "Projects", icon: "folder" },
  { key: "skills", label: "Skills", icon: "skills" },
  { key: "education", label: "Education", icon: "diamond" },
  { key: "achievements", label: "Achievements", icon: "award" },
  { key: "certifications", label: "Certifications", icon: "check" },
]

interface MobileMainEditorProps {
  token: string
  profile: UserProfile | null
  onClose: () => void
  initialSection?: MobileCVSection | null
  cv: CVStructured
  allVersions?: readonly CVVersion[]
  baselineId?: number | null
  /** Set when the open CV is a job document. Edits then save there, not on the Main CV. */
  job?: {
    jobId: string
    versionId?: number | null
    locationCity?: string | null
    locationMode?: string | null
    hidden?: string[]
    save: (cv: CVStructured) => Promise<void>
  }
}

export function MobileMainEditor(props: MobileMainEditorProps) {
  if (props.job) return <MobileJobEditor {...props} job={props.job} />
  return <MobileMasterEditor {...props} />
}

function userKeyOf(profile: UserProfile | null): string {
  return profile?.ninja_name?.trim() || profile?.email?.trim() || "anon"
}

function MobileJobEditor({ token, profile, onClose, initialSection = null, cv: seed, allVersions, job }: MobileMainEditorProps & { job: NonNullable<MobileMainEditorProps["job"]> }) {
  const autosave = useJobDraftAutosave({
    enabled: true,
    seed,
    draftKey: jobDraftKey(userKeyOf(profile), job.jobId),
    save: job.save,
  })
  const hidden = useMemo(() => new Set(job.hidden ?? []), [job.hidden])
  const jobPathQuery = useQuery({
    queryKey: dataKeys.jobPath(job.jobId),
    queryFn: () => jobsApi.path(token, job.jobId),
    staleTime: 5 * 60 * 1000,
  })
  const coverageQuery = useQuery<JDCoverageResponse>({
    queryKey: ["jd-coverage", job.jobId],
    queryFn: () => cvApi.career.jdCoverage(token, job.jobId),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  const previousVersionText = useMemo(
    () => previousVersionTextFor(allVersions, job.versionId, job.jobId),
    [allVersions, job.versionId, job.jobId],
  )
  const jobContext = useMemo<CvScreensJobContext>(
    () => ({
      jobCity:
        job.locationCity ??
        jobPathQuery.data?.location_city ??
        jobPathQuery.data?.location ??
        null,
      locationMode: job.locationMode ?? jobPathQuery.data?.location_mode ?? null,
      coverageRows: coverageQuery.data?.requirements,
    }),
    [
      job.locationCity,
      job.locationMode,
      jobPathQuery.data?.location_city,
      jobPathQuery.data?.location,
      jobPathQuery.data?.location_mode,
      coverageQuery.data?.requirements,
    ],
  )
  return (
    <MobileEditorFrame
      token={token}
      profile={profile}
      onClose={onClose}
      initialSection={initialSection}
      seed={seed}
      heading="Edit CV"
      sectionStorageKey={`${SESSION_SECTION_KEY}:${job.jobId}`}
      dismissScope={`job:${job.jobId}`}
      hidden={hidden}
      sectionInvites={false}
      previousVersionText={previousVersionText}
      jobContext={jobContext}
      draft={autosave.draft}
      status={autosave.status}
      recomputePending={false}
      update={autosave.update}
      saveNow={() => { void autosave.saveNow() }}
    />
  )
}

function MobileMasterEditor({ token, profile, onClose, initialSection = null, cv: seed, allVersions, baselineId }: MobileMainEditorProps) {
  const autosave = useMasterAutosave({
    token,
    enabled: true,
    userKey: userKeyOf(profile),
    seed,
  })
  const previousVersionText = useMemo(
    () => previousVersionTextFor(allVersions, baselineId, null),
    [allVersions, baselineId],
  )
  return (
    <MobileEditorFrame
      token={token}
      profile={profile}
      onClose={onClose}
      initialSection={initialSection}
      seed={seed}
      heading="Edit Main CV"
      dismissScope="master"
      hidden={NO_HIDDEN}
      sectionInvites
      previousVersionText={previousVersionText}
      draft={autosave.draft}
      status={autosave.status}
      recomputePending={autosave.recomputePending}
      update={autosave.update}
      saveNow={autosave.saveNow}
    />
  )
}

function MobileEditorFrame({
  token, profile, onClose, initialSection = null, seed, heading, sectionStorageKey = SESSION_SECTION_KEY,
  dismissScope, hidden, sectionInvites, previousVersionText, jobContext, draft, status, recomputePending, update, saveNow,
}: {
  token: string
  profile: UserProfile | null
  onClose: () => void
  initialSection?: MobileCVSection | null
  seed: CVStructured
  heading: string
  sectionStorageKey?: string
  /** Where "Not for this line" is remembered: `master` or `job:{id}`. */
  dismissScope: string
  /** Lines this job's CV leaves out; the scan skips them. */
  hidden: Set<string>
  /** Empty sections only invite where this editor can fill them (the Main CV). */
  sectionInvites: boolean
  previousVersionText?: string | null
  jobContext?: CvScreensJobContext | null
  draft: CVStructured | null
  status: SaveStatus
  recomputePending: boolean
  update: (cv: CVStructured) => void
  saveNow: () => void
}) {
  const [section, setSection] = useState<MobileCVSection | null>(initialSection)
  const [preview, setPreview] = useState(false)
  const title = useSectionTitle()
  const cv = useMemo(() => withContact(draft ?? seed), [draft, seed])
  const atsChecks = useMemo(() => runAtsChecks(cv, profile, "cv.pdf"), [cv, profile])
  const { dismissed, dismiss } = useDismissedFixes(dismissScope)
  const diagnosis = useCvDiagnosis({
    cv,
    hidden,
    atsChecks,
    dismissed,
    sectionInvites,
    previousVersionText,
    job: jobContext,
  })

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(sectionStorageKey)
      if (!initialSection && SECTIONS.some(item => item.key === stored)) setSection(stored as MobileCVSection)
    } catch { /* blocked */ }
  }, [initialSection, sectionStorageKey])

  function openSection(next: MobileCVSection | null) {
    setSection(next)
    try {
      if (next) sessionStorage.setItem(sectionStorageKey, next)
      else sessionStorage.removeItem(sectionStorageKey)
    } catch { /* blocked */ }
  }

  function finish() {
    saveNow()
    try { sessionStorage.removeItem(sectionStorageKey) } catch { /* blocked */ }
    onClose()
  }

  const labelOf = (item: (typeof SECTIONS)[number]) => {
    const heading = HEADING_KEY[item.key]
    return heading ? title(heading) : item.label
  }
  const active = SECTIONS.find(item => item.key === section)
  const activeLabel = active ? labelOf(active) : heading
  const saveLabel = status === "error"
    ? "Couldn’t save"
    : status === "saving"
      ? "Saving…"
      : recomputePending
        ? "Saved · updating score"
        : "Saved"

  if (preview) {
    return (
      <FocusPortal>
        <div className="tm-mcv-focus tm-mcv-full-preview" role="dialog" aria-modal="true" aria-label="CV preview">
          <FocusHeader title="Preview" onBack={() => setPreview(false)} status={saveLabel} />
          <main className="tm-mcv-focus-body">
            <MobileDocumentPreview cv={cv} contact={previewContact(cv, profile)} />
          </main>
        </div>
      </FocusPortal>
    )
  }

  return (
    <FocusPortal>
    <div className="tm-mcv-focus" role="dialog" aria-modal="true" aria-label={activeLabel}>
      <FocusHeader
        title={activeLabel}
        status={saveLabel}
        onBack={() => section ? openSection(null) : finish()}
        error={status === "error"}
      />

      <main className="tm-mcv-focus-body">
        {section ? (
          <MobileCVSectionEditor
            token={token}
            section={section}
            cv={cv}
            accountEmail={profile?.email}
            onChange={update}
          />
        ) : (
          <nav className="tm-mcv-section-list" aria-label="CV sections">
            <MobileFixQueue
              issues={diagnosis.issues}
              skippedNotes={diagnosis.skippedScreens.map(s => s.reason)}
              onApply={issue => issue.apply && update(issue.apply(cv))}
              onOpenSection={openSection}
              onDismiss={issue => issue.fix && dismiss(issue.fix.id, new Set(diagnosis.fixes.map(f => f.id)))}
            />
            {SECTIONS.map(item => {
              const missingPhone = item.key === "contact" && !cv.contact?.phone.trim()
              return (
                <button type="button" key={item.key} onClick={() => openSection(item.key)}>
                  <span className="tm-mcv-section-icon"><Icon name={item.icon} size={22} /></span>
                  <span className="tm-mcv-section-copy">
                    <strong>{labelOf(item)}</strong>
                    <small className={missingPhone ? "is-warning" : ""}>
                      {missingPhone ? "Add a phone number" : sectionSummary(item.key, cv)}
                    </small>
                  </span>
                  <Icon name="chevron-right" size={20} aria-hidden="true" />
                </button>
              )
            })}
          </nav>
        )}
      </main>

      <footer className="tm-mcv-focus-actions">
        <Button type="button" variant="outline" size="lg" onClick={() => setPreview(true)}>
          <Icon name="eye" /> Preview
        </Button>
        <Button type="button" size="lg" onClick={section ? () => openSection(null) : finish}>
          {section ? "Sections" : "Done"}
        </Button>
      </footer>
    </div>
    </FocusPortal>
  )
}

/** The CV section an issue is about, so "Fix this line" lands where the line lives. */
export function sectionOf(issue: Issue): MobileCVSection | null {
  if (issue.target === "certs") return "certifications"
  if (issue.target === "achievements") return "achievements"
  if (issue.target) return issue.target
  if (issue.fix) {
    const kind = issue.fix.iid.split(":")[0]
    return kind === "summary" ? "summary" : kind === "proj_bullet" ? "projects" : "experience"
  }
  return null
}

/**
 * The phone's Fixes queue — the same issues, order and actions as the desktop
 * rail (one scan, `useCvDiagnosis`), laid out as full-width rows. A row opens the
 * free brief; its button either applies the one-tap fix or opens the section.
 */
export function MobileFixQueue({ issues, skippedNotes, onApply, onOpenSection, onDismiss }: {
  issues: Issue[]
  skippedNotes?: readonly string[]
  onApply: (issue: Issue) => void
  onOpenSection: (section: MobileCVSection) => void
  onDismiss: (issue: Issue) => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  if (issues.length === 0) return null
  const shown = showAll ? issues : issues.slice(0, QUEUE_PREVIEW)
  return (
    <section className="tm-mcv-queue" aria-label="Fixes">
      <h3>Fixes · {issues.length}</h3>
      {shown.map(issue => {
        const open = issue.id === openId
        const target = sectionOf(issue)
        const jumpLabel = issue.applyLabel
          ?? (issue.apply
            ? "Fix all"
            : issue.target
              ? (issue.action === "Add" ? "Add it" : "Open it")
              : issue.fix
                ? "Fix this line"
                : "Open it")
        return (
          <div key={issue.id} className="tm-mcv-queue-item" data-sev={issue.severity}>
            <button
              type="button"
              className="tm-mcv-queue-row"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : issue.id)}
            >
              <span className="tm-mcv-queue-gutter" aria-hidden="true" />
              <span className="tm-mcv-queue-copy">
                <strong>{issue.title}</strong>
                {issue.provenance ? <small>{issue.provenance}</small> : null}
              </span>
              <Icon name="chevron-right" size={18} aria-hidden="true" style={{ transform: open ? "rotate(-90deg)" : undefined }} />
            </button>
            {open ? (
              <CvFixBrief
                brief={issue.brief}
                severity={issue.severity}
                jumpLabel={jumpLabel}
                onJump={issue.apply || target ? () => (issue.apply ? onApply(issue) : target && onOpenSection(target)) : undefined}
                onDismiss={issue.fix ? () => onDismiss(issue) : undefined}
              />
            ) : null}
          </div>
        )
      })}
      {issues.length > QUEUE_PREVIEW ? (
        <Button type="button" variant="ghost" size="lg" onClick={() => setShowAll(v => !v)}>
          {showAll ? "Show fewer" : `Show all ${issues.length}`}
        </Button>
      ) : null}
      {skippedNotes?.map(note => (
        <p key={note} className="cvw-issue-prov">{note}</p>
      ))}
    </section>
  )
}

// The authed shell's scroll container keeps a lingering `transform` from
// `.tm-page-enter` (animation fill-mode: forwards), which makes it the
// containing block for any descendant position:fixed — trapping this overlay
// between the global top bar and bottom nav, so its own back button and Done
// footer were unreachable. Portaling to <body> escapes that transformed
// ancestor so `.tm-mcv-focus` is viewport-anchored (same fix as the job-detail
// drawer; see globals.css ~L41). `.tm-mcv-focus` uses global --tm-* tokens, so
// no scope class is needed outside the component tree.
function FocusPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  if (!mounted) return null
  return createPortal(children, document.body)
}

function FocusHeader({ title, status, onBack, error = false }: { title: string; status: string; onBack: () => void; error?: boolean }) {
  return (
    <header className="tm-mcv-focus-head">
      <Button type="button" variant="ghost" size="icon-md" aria-label="Go back" onClick={onBack}>
        <Icon name="chevron-right" size={22} style={{ transform: "rotate(180deg)" }} />
      </Button>
      <h2>{title}</h2>
      <span className={error ? "is-error" : ""} role="status" aria-live="polite">
        <i aria-hidden="true" /> {status}
      </span>
    </header>
  )
}
