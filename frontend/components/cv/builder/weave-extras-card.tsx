/**
 * WeaveExtrasCard — the CV-WIDE lines proposed for this job.
 *
 * These used to land unseen on whichever role was decided first. A summary is
 * the first thing a hiring manager reads; it gets its own card, its own Keep
 * mine / Take this, and it shows what it replaces.
 */
"use client"

import { InlineWordDiff } from "./word-diff-view"

export function WeaveExtrasCard({
  summary, skillsLine, currentSummary, currentSkillsLine,
}: {
  summary: string | null
  skillsLine: string | null
  currentSummary: string
  currentSkillsLine: string
}) {
  return (
    <div className="tw-role">
      <div className="tw-role-head">
        <span className="tw-role-title">Top of your CV</span>
        <span className="tw-role-co">Summary &amp; skills</span>
      </div>

      {summary && (
        <div className="tw-extra">
          <span className="tw-extra-label">Summary</span>
          <p className="tw-role-text">
            {currentSummary.trim() ? (
              <InlineWordDiff before={currentSummary} after={summary} />
            ) : (
              summary
            )}
          </p>
        </div>
      )}

      {skillsLine && (
        <div className="tw-extra">
          <span className="tw-extra-label">Skills line</span>
          <p className="tw-role-text">
            {currentSkillsLine.trim() ? (
              <InlineWordDiff before={currentSkillsLine} after={skillsLine} />
            ) : (
              skillsLine
            )}
          </p>
        </div>
      )}
    </div>
  )
}
