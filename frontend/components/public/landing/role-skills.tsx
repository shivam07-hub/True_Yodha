"use client"

import { useState, type CSSProperties } from "react"
import { formatCount } from "@/lib/format"
import { SectionTitle } from "./section-title"
import { roleLabel } from "./role-match"
import { LEVEL_LABEL, RoleChip, skillLabel, useChapterRolesState, type RolePick } from "./role-picker"

const SKELETON_CHAPTER_CHIPS = [146, 180, 74, 150] as const
const SKELETON_SKILL_ROWS = [0, 1, 2, 3, 4, 5] as const

interface LandingRoleSkillsProps {
  pick: RolePick | null
}

/**
 * Spec #66 chapter 3: what employers ask for, per role, at the level the
 * visitor picked in the hero. A level the snapshot marks thin has no skills of
 * its own, so the chapter reads that role across all levels and says so in the
 * meta line. Each share is the fraction of the slice's openings asking for it.
 */
export function LandingRoleSkills({ pick }: LandingRoleSkillsProps) {
  const { roles: shown, isPending } = useChapterRolesState(pick)
  const [chosen, setChosen] = useState<string | null>(null)
  if (!isPending && !shown) return null

  const active = shown
    ? shown.find((role) => role.family === chosen) ??
      shown.find((role) => role.family === pick?.family) ??
      shown[0]
    : null
  const band = active && pick?.band
    ? active.bands.find((item) => item.band === pick.band && !item.thin)
    : undefined
  const skills = active ? (band ? band.skills : active.skills) : []
  const jobs = active ? (band ? band.jobs : active.jobs) : 0
  const companies = active ? (band ? band.companies : active.companies) : 0
  const level = band ? LEVEL_LABEL[band.band] : "All levels"

  return (
    <section className="lp-chapter" data-bridge-step aria-label="Skills by role" aria-busy={isPending}>
      <div className="lp-wrap">
        <div className="lp-section-head">
          <SectionTitle>Skills top companies hire for</SectionTitle>
        </div>

        <div className="lp-role-chips" role="group" aria-label="Role">
          {shown
            ? shown.map((role) => (
                <RoleChip
                  key={role.family}
                  family={role.family}
                  pressed={role.family === active?.family}
                  onSelect={() => setChosen(role.family)}
                />
              ))
            : SKELETON_CHAPTER_CHIPS.map((width, index) => (
                <span
                  key={index}
                  className="lp-role-chip is-skel"
                  aria-hidden="true"
                  style={{ width: `${width}px` }}
                />
              ))}
        </div>

        <ul
          className="lp-skill-rows"
          aria-label={active ? `Skills for ${roleLabel(active.family)}, ${level}` : "Skills loading"}
        >
          {active
            ? skills.map((skill) => (
                <li key={skill.skill} className="lp-skill-row">
                  <span className="lp-skill-name" title={skill.skill}>
                    {skillLabel(skill.skill)}
                  </span>
                  <span
                    className="lp-bar"
                    aria-hidden="true"
                    style={{ "--lp-bar-fill": `${skill.share * 100}%` } as CSSProperties}
                  />
                  <span className="lp-skill-share">{Math.round(skill.share * 100)}%</span>
                </li>
              ))
            : SKELETON_SKILL_ROWS.map((index) => (
                <li key={index} className="lp-skill-row" aria-hidden="true">
                  <span className="lp-skill-name">
                    <span className="lp-skel-inline" style={{ width: "128px" }} />
                  </span>
                  <span className="lp-bar" />
                  <span className="lp-skill-share">
                    <span className="lp-skel-inline" style={{ width: "32px" }} />
                  </span>
                </li>
              ))}
        </ul>

        <p className="lp-chapter-meta">
          {active ? (
            <>
              {level} · from {formatCount(jobs)} live jobs at {formatCount(companies)} companies
            </>
          ) : (
            <span className="lp-skel-inline" aria-hidden="true" style={{ width: "260px" }} />
          )}
        </p>
      </div>
    </section>
  )
}
