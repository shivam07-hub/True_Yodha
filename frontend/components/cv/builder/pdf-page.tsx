/**
 * PdfPage — the single light, ATS-clean resume sheet (`.cvb-pdf-page`).
 *
 * One render shared by the tailored export (PdfPreviewView) and the master
 * CV panel. This is the WYSIWYG document: what is shown here is exactly what
 * `printCvPage` saves to PDF. Structured render (real <ul> bullets, aligned
 * dates) — never a plain-text round-trip.
 */
"use client"

import type { CVStructured } from "@/lib/api"
import { isBlank, itemId } from "@/lib/cv-compose"
import { normalizeSectionOrder } from "@/lib/cv/section-order"
import type { CVTemplate } from "@/lib/cv/templates"
import { useSectionTitle } from "@/components/cv/section-titles-provider"

export interface PdfPageContact {
  name: string
  title: string
  location: string
  email: string
  phone: string
  linkedin: string
}

interface PdfPageProps {
  cv: CVStructured
  hidden: Set<string>
  contact: PdfPageContact
  sectionOrder?: string[] | null
  /** When present, the foot reads "tailored for {company}". Omit for the master CV. */
  company?: string
  /** Print-CSS variant; written to `data-cv-template`. Defaults to "classic". */
  template?: CVTemplate
  /** Hide the Myro mark in the footer (un-certify). Default false = mark shown. */
  footerMarkHidden?: boolean
  /** Provenance rail hookup — CV workspace only. When set, experience/project
   *  bullets become clickable. Never wired on export/print consumers, and the
   *  selected-state CSS is ancestor-scoped + screen-only (see library-view.css)
   *  so it can never bleed into a downloaded PDF (ADR-0020 WYSIWYG contract). */
  onBulletClick?: (id: string, text: string) => void
  selectedBulletId?: string | null
}

/** Monochrome Myro footer mark — self-contained inline SVG so it survives the
 *  server PDF render (which grabs `.cvb-pdf-page` outerHTML, no asset loading). */
function FooterMark() {
  return (
    <span className="pdf-foot-mark" aria-label="Myro Certified" title="Myro Certified">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="4" />
        <path d="M14.31 8l5.74 9.94M9.69 8h11.48M7.38 12l5.74-9.94M9.69 16L3.95 6.06M14.31 16H2.83M16.62 12l-5.74 9.94" />
      </svg>
      <span>Myro</span>
    </span>
  )
}

/** A bullet `<li>`. Plain text when no click handler is wired (every export/
 *  print path) — a button only in the interactive CV-workspace browsing view,
 *  and its selected-state look is CSS-scoped so it never reaches a download. */
function PdfBullet({ id, text, onClick, selected }: {
  id: string; text: string; onClick?: (id: string, text: string) => void; selected: boolean
}) {
  // The marker is a real character in the DOM, not `list-style`. A CSS-painted
  // marker never enters the PDF text layer, so an extractor — and therefore an
  // ATS — cannot tell a new bullet from a wrapped continuation line. Aria-hidden
  // because the <li> already announces itself to a screen reader.
  const mark = <span className="pdf-li-mark" aria-hidden>•</span>
  if (!onClick) return <li data-cv-item={id}>{mark}<span className="pdf-li-text">{text}</span></li>
  return (
    <li data-cv-item={id} className={`pdf-bullet-interactive${selected ? " is-selected" : ""}`}>
      {mark}
      <button type="button" className="pdf-bullet-btn" onClick={() => onClick(id, text)}>{text}</button>
    </li>
  )
}

export function PdfPage({
  cv, hidden, contact, company, template = "classic", footerMarkHidden = false,
  onBulletClick, selectedBulletId = null, sectionOrder,
}: PdfPageProps) {
  const title = useSectionTitle()
  const renderBullets = (bullets: string[], section: "exp_bullet" | "proj_bullet", ei: number) =>
    bullets
      .map((b, bi) => ({ id: itemId(section, ei * 100 + bi, b), text: b }))
      .filter(({ id }) => !hidden.has(id))

  const visibleExperience = cv.experience.map((e, ei) => ({
    ...e,
    keptBullets: renderBullets(e.bullets, "exp_bullet", ei),
  })).filter(e => e.keptBullets.length > 0)

  const visibleProjects = cv.projects.map((p, pi) => ({
    ...p,
    keptBullets: renderBullets(p.bullets, "proj_bullet", pi),
  })).filter(p => p.keptBullets.length > 0)

  const visibleEdu = cv.education.filter((ed, i) => {
    const line = [ed.institution, ed.degree, ed.dates].filter(Boolean).join(" · ")
    return !hidden.has(itemId("edu", i, line))
  })

  const summaryHidden = cv.summary ? hidden.has(itemId("summary", 0, cv.summary)) : true
  const skillsHidden = cv.skills_line ? hidden.has(itemId("skills_line", 0, cv.skills_line)) : true
  const visibleAchievements = (cv.achievements ?? []).filter((a, i) => !isBlank(a) && !hidden.has(itemId("achievement", i, a)))
  const visibleCerts = cv.certs.filter((c, i) => !isBlank(c) && !hidden.has(itemId("cert", i, c)))

  return (
    <div className="cvb-pdf-page" data-cv-template={template}>
      <h1 className="pdf-name">{contact.name}</h1>
      {contact.title && <div className="pdf-title">{contact.title}</div>}
      <div className="pdf-contact">
        {contact.location && <span>{contact.location}</span>}
        {contact.email && <span>{contact.email}</span>}
        {contact.phone && <span>{contact.phone}</span>}
        {contact.linkedin && <span>{contact.linkedin}</span>}
      </div>

      {normalizeSectionOrder(sectionOrder).map(key => {
        if (key === "summary" && cv.summary && !summaryHidden) {
          return (
            <div key={key}>
              <h2>{title("summary")}</h2>
              <div className="pdf-summary">{cv.summary}</div>
            </div>
          )
        }
        if (key === "experience" && visibleExperience.length > 0) {
          return (
            <div key={key} data-cv-section="experience">
              <h2>{title("experience")}</h2>
              {visibleExperience.map((e, ei) => (
                <div key={ei} data-cv-role={ei}>
                  <div className="pdf-role-head">
                    <div>
                      <span className="pdf-role">{e.role}</span>
                      {e.company && <span className="pdf-co"> · {e.company}</span>}
                    </div>
                    {(e.dates || e.location) && (
                      <span className="pdf-dates">{[e.dates, e.location].filter(Boolean).join(" · ")}</span>
                    )}
                  </div>
                  <ul>{e.keptBullets.map((b) => (
                    <PdfBullet key={b.id} id={b.id} text={b.text} onClick={onBulletClick} selected={b.id === selectedBulletId}/>
                  ))}</ul>
                </div>
              ))}
            </div>
          )
        }
        if (key === "projects" && visibleProjects.length > 0) {
          return (
            <div key={key} data-cv-section="projects">
              <h2>{title("projects")}</h2>
              {visibleProjects.map((p, pi) => (
                <div key={pi} data-cv-role={pi}>
                  <div className="pdf-role-head">
                    <div><span className="pdf-role">{p.name}</span></div>
                    {p.dates && <span className="pdf-dates">{p.dates}</span>}
                  </div>
                  <ul>{p.keptBullets.map((b) => (
                    <PdfBullet key={b.id} id={b.id} text={b.text} onClick={onBulletClick} selected={b.id === selectedBulletId}/>
                  ))}</ul>
                </div>
              ))}
            </div>
          )
        }
        if (key === "education" && visibleEdu.length > 0) {
          return (
            <div key={key}>
              <h2>{title("education")}</h2>
              {visibleEdu.map((ed, i) => (
                <div key={i} className="pdf-edu">
                  <div className="pdf-role-head">
                    <div><span className="pdf-role">{ed.institution}</span></div>
                    {(ed.dates || ed.location) && (
                      <span className="pdf-dates">{[ed.dates, ed.location].filter(Boolean).join(" · ")}</span>
                    )}
                  </div>
                  {(ed.degree || ed.grade) && (
                    <div className="pdf-edu-sub">{[ed.degree, ed.grade].filter(Boolean).join(" · ")}</div>
                  )}
                  {(ed.bullets ?? []).filter(b => b.trim()).length > 0 && (
                    <ul>
                      {(ed.bullets ?? []).filter(b => b.trim()).map((b, bi) => (
                        <PdfBullet
                          key={`edu-${i}-${bi}`}
                          id={itemId("edu", i * 100 + bi + 1, b)}
                          text={b}
                          onClick={onBulletClick}
                          selected={itemId("edu", i * 100 + bi + 1, b) === selectedBulletId}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )
        }
        if (key === "skills_line" && cv.skills_line && !skillsHidden) {
          return (
            <div key={key}>
              <h2>{title("skills_line")}</h2>
              <div className="pdf-skills-line">{cv.skills_line}</div>
            </div>
          )
        }
        if (key === "achievements" && visibleAchievements.length > 0) {
          return (
            <div key={key}>
              <h2>{title("achievements")}</h2>
              <ul>{visibleAchievements.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )
        }
        if (key === "certs" && visibleCerts.length > 0) {
          return (
            <div key={key}>
              <h2>{title("certs")}</h2>
              <ul>{visibleCerts.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </div>
          )
        }
        return null
      })}

      <div className="pdf-foot">
        <span>{company ? `${contact.name} — tailored for ${company}` : contact.name}</span>
        {!footerMarkHidden && <FooterMark />}
      </div>
    </div>
  )
}
