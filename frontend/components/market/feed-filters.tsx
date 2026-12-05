"use client"

import { type FeedFilters, WORK_MODES, activeFilterCount, visibleLanes } from "./feed-types"

// The sheet itself lives in ./filters-sheet — one component shared by the
// desktop drawer and the mobile bottom sheet.
export { FiltersSheet } from "./filters-sheet"

// ── the filters row: Filters · Companies you follow ───────────────────────────

/** Filters ▾: the sheet's own count. Saved left this row for One Home's ribbon
 *  (#73), which carries its count beside the tab. */
export function FeedControls({
  filters, onOpenFilters,
}: {
  filters: FeedFilters
  onOpenFilters: () => void
}) {
  const n = activeFilterCount(filters)
  return (
    <button type="button" onClick={onOpenFilters} className="tm-feed-ctl" aria-haspopup="dialog">
      Filters{n > 0 ? <span className="tm-feed-ctl-badge">{n}</span> : null} <span aria-hidden>▾</span>
    </button>
  )
}

/**
 * Companies you follow (#73 H3): a view over the list, which holds their jobs
 * because #72 M0 reads followed companies first. Absent until the person follows
 * one: a toggle that can only empty the feed is not a filter.
 */
export function FollowedToggle({
  filters, onChange, followingCount,
}: {
  filters: FeedFilters
  onChange: (f: FeedFilters) => void
  followingCount: number
}) {
  if (followingCount === 0 && !filters.followedOnly) return null
  return (
    <button
      type="button"
      aria-pressed={filters.followedOnly}
      className={filters.followedOnly ? "tm-feed-lane is-on" : "tm-feed-lane"}
      onClick={() => onChange({ ...filters, followedOnly: !filters.followedOnly })}
    >
      Companies you follow
    </button>
  )
}


export function LaneChips({
  filters,
  onChange,
  showHosted = true,
}: {
  filters: FeedFilters
  onChange: (f: FeedFilters) => void
  /** Whether any Apply here listing is live (`visibleLanes`). */
  showHosted?: boolean
}) {
  const lanes = visibleLanes(filters.lane, showHosted)
  return (
    <div className="tm-feed-lanes" role="tablist" aria-label="Jobs or internships">
      {lanes.map(([lane, label]) => {
        const active = filters.lane === lane
        return (
          <button
            key={lane}
            type="button"
            role="tab"
            aria-selected={active}
            className={active ? "tm-feed-lane is-on" : "tm-feed-lane"}
            onClick={() => { if (!active) onChange({ ...filters, lane }) }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

export function FilterChips({ filters, onChange }: { filters: FeedFilters; onChange: (f: FeedFilters) => void }) {
  // Role lives in <RoleSwitcher> (the always-visible target-role row); this only
  // carries the remaining removable filters.
  const chips: { key: string; label: string; clear: () => void }[] = []
  if (filters.locationMode) {
    const label = WORK_MODES.find(([m]) => m === filters.locationMode)?.[1] ?? filters.locationMode
    chips.push({ key: "mode", label, clear: () => onChange({ ...filters, locationMode: null }) })
  }
  if (filters.hideLowConfidence) chips.push({ key: "quality", label: "Verified-looking only", clear: () => onChange({ ...filters, hideLowConfidence: false }) })
  if (chips.length === 0) return null
  return (
    <>
      {chips.map(c => (
        <button key={c.key} type="button" onClick={c.clear} className="tm-feed-activechip" aria-label={`Remove filter: ${c.label}`}>
          {c.label} <span aria-hidden>✕</span>
        </button>
      ))}
    </>
  )
}

/**
 * Target-role switcher (summary line). Every role the user saved in Settings
 * renders as a chip: the active one is accent-filled with a clear ✕; the rest
 * are one tap away from loading that role's feed. Hidden when no roles are set.
 */
export function RoleSwitcher({
  targetRoles, chipCountMap, selected, onSelect,
}: {
  targetRoles: string[]
  chipCountMap: Record<string, number>
  selected: string | null
  onSelect: (role: string | null) => void
}) {
  if (targetRoles.length === 0) return null
  return (
    <>
      {targetRoles.map(role => {
        const active = selected === role
        const count = chipCountMap[role]
        const suffix = count != null ? ` · ${count}` : ""
        return (
          <button
            key={role}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : role)}
            className={active ? "tm-feed-activechip" : "tm-feed-rolechip"}
            aria-label={active ? `Showing ${role} — tap to show all roles` : `Show ${role} roles`}
          >
            <span className="tm-feed-chip-label" title={role}>{role}</span>{suffix}{active ? <span aria-hidden>✕</span> : null}
          </button>
        )
      })}
    </>
  )
}
