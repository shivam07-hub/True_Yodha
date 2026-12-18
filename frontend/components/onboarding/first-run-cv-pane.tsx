"use client"

import { type CVStructured } from "@/lib/api"
import { isBlank } from "@/lib/cv-compose"
import { hasCvContent, latestBaseline } from "@/lib/cv/durable-answer"
import { useCvVersionsRead } from "@/lib/hooks/use-cv-versions-read"
import { CvLayoutStatusBanner, CvStructuredRecovery } from "@/components/cv/cv-structured-recovery"
import { Skeleton } from "@/components/ui/skeleton"

export function FirstRunCvPaper({ cv: raw }: { cv: CVStructured }) {
  const experience = raw.experience ?? []
  const projects = raw.projects ?? []
  const education = raw.education ?? []
  const achievements = (raw.achievements ?? []).filter((ach) => !isBlank(ach))
  const certs = (raw.certs ?? []).filter((cert) => !isBlank(cert))
  const contact = raw.contact
  const name = contact?.name?.trim() || "Your name"
  const title = contact?.title?.trim() || experience[0]?.role || ""
  const meta = [contact?.email, contact?.phone, contact?.location, contact?.linkedin]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="cvb-pgc-paper">
      <div className="cvb-pgc-contact-card">
        <div className="cvb-pgc-name">{name}</div>
        {title ? <div className="cvb-pgc-role">{title}</div> : null}
        {meta ? <div className="cvb-pgc-contact mono">{meta}</div> : null}
      </div>

      {raw.summary ? (
        <>
          <div className="cvb-pgc-section">SUMMARY</div>
          <p className="text-pretty text-sm leading-6 text-[var(--tm-text)]">{raw.summary}</p>
        </>
      ) : null}

      {experience.length > 0 ? <div className="cvb-pgc-section">EXPERIENCE</div> : null}
      {experience.map((role, index) => (
        <div key={`exp-${index}`} className="cvb-pgc-role-block">
          <div className="cvb-pgc-role-head">
            <span className="cvb-pgc-role-title">
              {role.role}
              {role.company ? <span> · {role.company}</span> : null}
            </span>
            {role.dates ? <span className="mono cvb-pgc-role-dates">{role.dates}</span> : null}
          </div>
          {(role.bullets ?? []).map((bullet, bulletIndex) => (
            <p key={`${index}-${bulletIndex}`} className="mt-2 text-pretty text-sm leading-6 text-[var(--tm-text)]">{bullet}</p>
          ))}
        </div>
      ))}

      {projects.length > 0 ? <div className="cvb-pgc-section">PROJECTS</div> : null}
      {projects.map((project, index) => (
        <div key={`proj-${index}`} className="cvb-pgc-role-block">
          <div className="cvb-pgc-role-head">
            <span className="cvb-pgc-role-title">{project.name}</span>
            {project.dates ? <span className="mono cvb-pgc-role-dates">{project.dates}</span> : null}
          </div>
          {(project.bullets ?? []).map((bullet, bulletIndex) => (
            <p key={`${index}-${bulletIndex}`} className="mt-2 text-pretty text-sm leading-6 text-[var(--tm-text)]">{bullet}</p>
          ))}
        </div>
      ))}

      {education.length > 0 ? <div className="cvb-pgc-section">EDUCATION</div> : null}
      {education.map((item, index) => (
        <div key={`edu-${index}`} className="cvb-pgc-role-block">
          <div className="cvb-pgc-role-head">
            <span className="cvb-pgc-role-title">
              {item.institution}
              {item.degree ? <span> · {item.degree}</span> : null}
            </span>
            {item.dates ? <span className="mono cvb-pgc-role-dates">{item.dates}</span> : null}
          </div>
        </div>
      ))}

      {raw.skills_line ? (
        <>
          <div className="cvb-pgc-section">SKILLS</div>
          <p className="text-pretty text-sm leading-6 text-[var(--tm-text)]">{raw.skills_line}</p>
        </>
      ) : null}

      {achievements.length > 0 ? <div className="cvb-pgc-section">ACHIEVEMENTS</div> : null}
      {achievements.map((ach, index) => (
        <div key={`ach-${index}`} className="cvb-pgc-role-block">
          <div className="cvb-pgc-role-head">
            <span className="cvb-pgc-role-title">{ach}</span>
          </div>
        </div>
      ))}

      {certs.length > 0 ? <div className="cvb-pgc-section">CERTIFICATIONS</div> : null}
      {certs.map((cert) => (
        <div key={cert} className="cvb-pgc-role-block">
          <div className="cvb-pgc-role-head">
            <span className="cvb-pgc-role-title">{cert}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function FirstRunCvBody({ text }: { text: string }) {
  return (
    <div className="cvb-pgc-paper">
      <div className="cvb-pgc-contact-card">
        <p className="whitespace-pre-wrap text-pretty text-sm leading-6 text-[var(--tm-text)]">{text}</p>
      </div>
    </div>
  )
}

function FirstRunCvPaperSkeleton() {
  return (
    <div className="cvb-pgc-paper" aria-hidden="true">
      <div className="cvb-pgc-contact-card space-y-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-56" />
      </div>
      {[0, 1, 2].map((block) => (
        <div key={block} className="cvb-pgc-role-block">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-[92%]" />
          <Skeleton className="mt-2 h-4 w-[70%]" />
        </div>
      ))}
    </div>
  )
}

export function FirstRunCvPane({ token }: { token: string }) {
  // Display is a database read. Upload already stored body_text. Layout JSON
  // (`cv_structured`) is a later FAST-lane write — paint the extracted CV now,
  // upgrade the paper when that row arrives. Never call GET /cv/structured:
  // that endpoint returns stored JSON or 404. It does not run a model.
  const { query: versions, layout } = useCvVersionsRead({
    token, jobId: null, enabled: true, surface: "onboarding_cv", staleTime: 10 * 1000,
  })
  const baseline = latestBaseline(versions.data?.versions)
  const structured = baseline?.cv_structured
  const hasReadyStructured = hasCvContent(structured)
  const bodyText = baseline?.body_text?.trim() ?? ""
  const waitingOnRow = versions.isFetching && !baseline
  const mode = layout.timedOut ? "stalled" : "preparing"

  return (
    <section className="cvb-v2-editor" aria-label="Your CV" aria-busy={waitingOnRow}>
      <div className="cvb-v2-toolbar">
        <span className="cvb-v2-toolbar-label mono">Your Main CV</span>
      </div>
      <div className="cvb-v2-editorbody">
        {hasReadyStructured ? (
          <FirstRunCvPaper cv={structured} />
        ) : bodyText ? (
          <>
            <CvLayoutStatusBanner
              mode={mode}
              isRetrying={versions.isFetching}
              onRetry={layout.retry}
            />
            <FirstRunCvBody text={bodyText} />
          </>
        ) : waitingOnRow ? (
          <FirstRunCvPaperSkeleton />
        ) : (
          <CvStructuredRecovery
            mode={baseline ? mode : "stalled"}
            context="library"
            isRetrying={versions.isFetching}
            onRetry={layout.retry}
          />
        )}
      </div>
    </section>
  )
}
