/**
 * CvTailSections — Education and Certifications, the two master-owned sections
 * that close the paper.
 *
 * These used to render read-only off the master surface, and to be OMITTED when
 * empty. Both were wrong for the same reason: an absent section is invisible, so
 * a CV missing its education read as complete. They now always render — filled,
 * or as a dashed placeholder with an `add ›` — and `add ›` writes through to the
 * master from whichever surface the user is standing on (locked 2026-08-25).
 * Identity fields stay master-only; these two do not, because they are content,
 * not identity.
 */
"use client"

import type { CVStructured } from "@/lib/api"
import { EmptySection } from "./cv-empty-section"
import { useSectionTitle } from "@/components/cv/section-titles-provider"

interface CvTailSectionsProps {
  cv: CVStructured
  /** Present ⇒ entries are editable and `add ›` appends one. */
  onPatch?: (mut: (draft: CVStructured) => CVStructured) => void
  /** One block when the paper's section_order splits them. Headings then live
   *  on the sortable section chrome, not inside this file. */
  only?: "education" | "achievements" | "certs"
}

export function CvTailSections({ cv, onPatch, only }: CvTailSectionsProps) {
  const title = useSectionTitle()
  const achievements = cv.achievements ?? []
  const addEducation = () => onPatch?.(d => ({
    ...d,
    education: [...d.education, { institution: "", degree: "", dates: "", grade: "", location: "", bullets: [] }],
  }))
  const addEducationBullet = (eduIndex: number) => onPatch?.(d => {
    const ed = d.education[eduIndex]
    if (!ed) return d
    ed.bullets = [...(ed.bullets ?? []), ""]
    return d
  })
  const addAchievement = () => onPatch?.(d => ({ ...d, achievements: [...(d.achievements ?? []), ""] }))
  const addCert = () => onPatch?.(d => ({ ...d, certs: [...d.certs, ""] }))
  const showEdu = !only || only === "education"
  const showAchievements = !only || only === "achievements"
  const showCerts = !only || only === "certs"
  const hideHeads = only != null

  return (
    <>
      {showEdu && (
        <>
          {!hideHeads && <div className="cvw-sec" id="cvw-sec-education">{title("education")}</div>}
          {cv.education.length === 0 ? (
            <EmptySection
              copy="Empty — add your college, year, grade/percentage, and what you built or achieved there."
              severity="optional"
              onAdd={onPatch ? addEducation : undefined}
            />
          ) : (
            <div className="cvw-card">
              {cv.education.map((ed, i) => {
                const eduBullets = ed.bullets ?? []
                return (
                  <div key={`edu-${i}`} className="cvw-line">
                    <span className="cvw-gutter" aria-hidden />
                    <div className="cvw-linebody">
                      {onPatch ? (
                        <>
                          <div className="cvw-idgrid">
                            <input className="cvw-edit" value={ed.institution} placeholder="Institution (e.g. university or B-school)"
                              aria-label="Institution"
                              onChange={e => onPatch(d => { d.education[i].institution = e.target.value; return d })} />
                            <input className="cvw-edit" value={ed.degree} placeholder="Degree & specialization"
                              aria-label="Degree"
                              onChange={e => onPatch(d => { d.education[i].degree = e.target.value; return d })} />
                            <input className="cvw-edit" value={ed.dates} placeholder="Year (e.g. 2022 – 2024)"
                              aria-label="Dates"
                              onChange={e => onPatch(d => { d.education[i].dates = e.target.value; return d })} />
                            <input className="cvw-edit" value={ed.grade} placeholder="Grade / CGPA / %"
                              aria-label="Grade"
                              onChange={e => onPatch(d => { d.education[i].grade = e.target.value; return d })} />
                          </div>
                          {eduBullets.length > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                              {eduBullets.map((b, bi) => (
                                <div key={`edu-${i}-b-${bi}`} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <input
                                    className="cvw-edit"
                                    value={b}
                                    placeholder="Achievement, club, case competition, or leadership role"
                                    aria-label={`Education highlight ${bi + 1}`}
                                    onChange={e => onPatch(d => {
                                      const next = [...(d.education[i].bullets ?? [])]
                                      next[bi] = e.target.value
                                      d.education[i].bullets = next
                                      return d
                                    })}
                                  />
                                  <RemoveRow
                                    label="Remove education highlight"
                                    onRemove={() => onPatch(d => {
                                      const next = [...(d.education[i].bullets ?? [])]
                                      next.splice(bi, 1)
                                      d.education[i].bullets = next
                                      return d
                                    })}
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                          <div style={{ marginTop: 6 }}>
                            <button
                              type="button"
                              className="cvw-lineact"
                              onClick={() => addEducationBullet(i)}
                            >＋ Add achievement / activity</button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="cvw-linetext">
                            {[ed.institution, ed.degree, ed.grade, ed.dates].filter(Boolean).join(" · ")}
                          </p>
                          {eduBullets.filter(b => b.trim()).length > 0 && (
                            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                              {eduBullets.filter(b => b.trim()).map((b, bi) => (
                                <li key={`edu-${i}-v-${bi}`} className="cvw-linetext">{b}</li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                    {onPatch ? (
                      <RemoveRow
                        label="Remove this education entry"
                        onRemove={() => onPatch(d => { d.education.splice(i, 1); return d })}
                      />
                    ) : <span aria-hidden />}
                  </div>
                )
              })}
              {onPatch && <AddRow label="Add another" onAdd={addEducation} />}
            </div>
          )}
        </>
      )}

      {showAchievements && (
        <>
          {!hideHeads && <div className="cvw-sec" id="cvw-sec-achievements">{title("achievements")}</div>}
          {achievements.length === 0 ? (
            <EmptySection
              copy="Optional — awards, scholarships, sports, competitions, or leadership roles."
              severity="optional"
              onAdd={onPatch ? addAchievement : undefined}
            />
          ) : (
            <div className="cvw-card">
              {achievements.map((ach, i) => (
                <div key={`ach-${i}`} className="cvw-line">
                  <span className="cvw-gutter" aria-hidden />
                  <div className="cvw-linebody">
                    {onPatch ? (
                      <input className="cvw-edit" value={ach} placeholder="Achievement, award, or leadership role"
                        aria-label="Achievement"
                        onChange={e => onPatch(d => {
                          const next = [...(d.achievements ?? [])]
                          next[i] = e.target.value
                          d.achievements = next
                          return d
                        })} />
                    ) : (
                      <p className="cvw-linetext">{ach}</p>
                    )}
                  </div>
                  {onPatch ? (
                    <RemoveRow
                      label="Remove this achievement"
                      onRemove={() => onPatch(d => {
                        const next = [...(d.achievements ?? [])]
                        next.splice(i, 1)
                        d.achievements = next
                        return d
                      })}
                    />
                  ) : <span aria-hidden />}
                </div>
              ))}
              {onPatch && <AddRow label="Add another" onAdd={addAchievement} />}
            </div>
          )}
        </>
      )}

      {showCerts && (
        <>
          {!hideHeads && <div className="cvw-sec" id="cvw-sec-certs">{title("certs")}</div>}
          {cv.certs.length === 0 ? (
            <EmptySection
              copy="Empty — optional, and only worth a line if a cert names a tool the job asks for."
              severity="optional"
              onAdd={onPatch ? addCert : undefined}
            />
          ) : (
            <div className="cvw-card">
              {cv.certs.map((cert, i) => (
                <div key={`cert-${i}`} className="cvw-line">
                  <span className="cvw-gutter" aria-hidden />
                  <div className="cvw-linebody">
                    {onPatch ? (
                      <input className="cvw-edit" value={cert} placeholder="Certification"
                        aria-label="Certification"
                        onChange={e => onPatch(d => { d.certs[i] = e.target.value; return d })} />
                    ) : (
                      <p className="cvw-linetext">{cert}</p>
                    )}
                  </div>
                  {onPatch ? (
                    <RemoveRow
                      label="Remove this certification"
                      onRemove={() => onPatch(d => { d.certs.splice(i, 1); return d })}
                    />
                  ) : <span aria-hidden />}
                </div>
              ))}
              {onPatch && <AddRow label="Add another" onAdd={addCert} />}
            </div>
          )}
        </>
      )}
    </>
  )
}

function RemoveRow({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button type="button" className="cvw-verdict" aria-label={label} onClick={onRemove}>
      remove
    </button>
  )
}

function AddRow({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <div className="cvw-line">
      <span className="cvw-gutter" aria-hidden />
      <div className="cvw-linebody">
        <button type="button" className="cvw-lineact" onClick={onAdd}>＋ {label}</button>
      </div>
      <span aria-hidden />
    </div>
  )
}
