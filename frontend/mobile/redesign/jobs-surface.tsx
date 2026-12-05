"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { emitLoopStep, jobs as jobsApi, type JobFeedItem } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import type { CareerBand } from "@/lib/api"
import { activeFilterCount, applyViewFilters, type FeedFilters } from "@/components/market/feed-types"
import { FiltersSheet } from "@/components/market/filters-sheet"
import { LaneChips } from "@/components/market/feed-filters"
import { HostedBand, useHostedForYou } from "@/components/internships/hosted-band"
import { useJobFeed } from "@/components/market/use-job-feed"
import { useTracks } from "@/lib/hooks/use-tracks"
import { trackDividers, unreadBoundary } from "@/lib/jobs/track-sections"
import { useFeedWarm } from "@/components/market/use-feed-warm"
import { MarketJudgmentNote, AspirationRead } from "@/components/market/market-judgment"
import { useFeedScope } from "@/lib/hooks/use-feed-scope"
import { useMyroSearch } from "@/lib/hooks/use-myro-search"
import { NewInventoryStrip } from "@/components/jobs/new-inventory-strip"
import { useApplyCapture } from "@/components/jobs/use-apply-capture"
import { JobDetailSheet, type JobDetailData } from "./job-detail-sheet"
import { ApplyCapturePromptMobile } from "./apply-capture-prompt"
import { SwipeCard } from "./swipe-card"
import { SkipReasonChips } from "@/components/jobs/skip-reasons"
import { MOBILE_REASON_CLASSES } from "./skip-reason-classes"
import { feedItemToRow } from "./job-model"
import { useCollection } from "@/lib/collections/use-collection"
import { readerLine } from "@/lib/jobs/reader-line"
import "@/components/jobs/agent-pick-lede.css"
import { MobileAgentPicks } from "./agent-picks-mobile"
import { useMobileUI } from "./mobile-ui"
import { JobsMobileFeedRows } from "@/components/loading/mobile-page-skeletons"
import { PasteJobEntry } from "@/components/job-import/paste-job-entry"

/** The phone has no Companies you follow control until One Home's H5 (#73);
 *  a shared `?following=1` link still narrows to the server-flagged picks. */
const NO_FOLLOW_VIEW: ReadonlySet<string> = new Set()

/* ══════════════════════════════════════════════════════════════════════════
   JobsSurface — the handoff Jobs tab: swipe-triage feed over the REAL market
   feed (useJobFeed). Sort (Best fit/Newest) ↔ fit/fresh · server search ·
   hidden-jobs (eye) view with restore · job-detail sheet. Save/Skip drain the
   queue + snack.

   Filtering is NOT re-implemented here. This surface owns the same `FeedFilters`
   object the desktop workspace owns and opens the same <FiltersSheet> (which
   renders as a bottom sheet at ≤600px). Mobile previously carried a private
   two-filter fork that applied client-side and could not reach the server
   filters at all — that is the drift this contract exists to prevent.
   ══════════════════════════════════════════════════════════════════════════ */

const SWIPE_HINT_KEY = "myro_swipe_hint_seen_v1"

export interface JobsSurfaceProps {
  token: string
  targetLocations: string[]
  filters: FeedFilters
  onFiltersChange: (f: FeedFilters) => void
  targetRoles: string[]
  chipCountMap: Record<string, number>
  hasCv: boolean
  exploredCareerBands?: CareerBand[]
  onExploredCareerBandsChange?: (bands: CareerBand[]) => void
}

export function JobsSurface({
  token, targetLocations, filters, onFiltersChange, targetRoles, chipCountMap, hasCv,
  exploredCareerBands, onExploredCareerBandsChange,
}: JobsSurfaceProps) {
  const router = useRouter()
  const collection = useCollection(token)
  const { snack, closeSnack } = useMobileUI()
  // Myro Search (the paid re-vet run) — one shared wiring across every surface.
  const { run: runMyroSearch, tellMyro, isRefreshing, gate: myroSearchGate } = useMyroSearch(token)

  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQ, setSearchQ] = useState("")
  const [eyeOn, setEyeOn] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [sharedId, setSharedId] = useState<string | null>(null)
  const [showSwipeHint, setShowSwipeHint] = useState(false)

  // Peek-hint teaches the swipe gesture once per user, ever — not once per
  // "current top card" (which would replay it after every save/skip).
  useEffect(() => {
    if (typeof window === "undefined") return
    if (window.localStorage.getItem(SWIPE_HINT_KEY)) return
    window.localStorage.setItem(SWIPE_HINT_KEY, "1")
    setShowSwipeHint(true)
  }, [])

  const scope = useFeedScope(targetLocations)
  const { internLane, sourceJobs, visibleJobs, total, rankedCount, judgment, loading, settled, triage, undo } =
    useJobFeed({ token, filters, q: searchQ, skill: null, scope, followed: NO_FOLLOW_VIEW })
  // The WORDS for each search. One search — 83% of users — draws nothing.
  const { tracks } = useTracks(token)
  const hosted = useHostedForYou(token)
  // Over the VISIBLE ranked head: a filter that hides three cards must move the
  // boundaries with them, not point at whatever now sits at that index.
  const visibleRanked = useMemo(
    () => (internLane || rankedCount <= 0
      ? 0
      : applyViewFilters(sourceJobs.slice(0, rankedCount), filters, { q: searchQ }).length),
    [internLane, rankedCount, sourceJobs, filters, searchQ],
  )
  // Same J1 warm as desktop, through the same hook — a surface that warmed its own
  // way is how desktop and mobile drifted apart before.
  const { accepted: warmAccepted } = useFeedWarm({ token, scope, settled })
  const filterCount = activeFilterCount(filters)

  /**
   * Each card WITH its job, and the search boundaries between them.
   *
   * This was `visibleJobs.map(feedItemToRow)` rendered against
   * `visibleJobs[i]` — two parallel arrays walked by one index. They happen to
   * line up today, and the moment anything is spliced between the rows (a
   * search boundary, a story, a divider) every card below the splice gets its
   * NEIGHBOUR's save, skip and share. Carrying the job on the entry removes the
   * coupling rather than working around it.
   */
  const entries = useMemo(() => {
    const cards = visibleJobs.map((job) => ({ t: "job" as const, job, row: feedItemToRow(job) }))
    const dividers = [
      ...trackDividers(visibleJobs.slice(0, visibleRanked), tracks),
      ...unreadBoundary(visibleJobs, visibleRanked),
    ]
    const out: Array<
      | { t: "job"; job: (typeof visibleJobs)[number]; row: ReturnType<typeof feedItemToRow> }
      | { t: "divider"; id: string; label: string; kind: "track" | "tier" }
    > = [...cards]
    for (const d of dividers) {
      const at = out.findIndex((e) => e.t === "job" && e.job.job_id === d.beforeJobId)
      if (at >= 0) out.splice(at, 0, { t: "divider", id: `${d.kind}-${d.beforeJobId}`, label: d.label, kind: d.kind })
    }
    return out
  }, [visibleJobs, visibleRanked, tracks])
  /** Card count, for the "N of M live" line — dividers are not results. */
  const rows = useMemo(() => entries.filter((e) => e.t === "job"), [entries])
  const detailItem = detailId ? sourceJobs.find(j => j.job_id === detailId) ?? null : null
  // Apply Transport — arms the liveness capture whenever the user leaves to
  // apply from the detail sheet; careers-search fallback when no portal link.
  const applyCapture = useApplyCapture({
    token,
    job: {
      job_id: detailItem?.job_id ?? "",
      source_url: detailItem?.source_url ?? null,
      company: detailItem?.company_name ?? null,
      listing_venue: detailItem?.listing_venue ?? null,
      listing_confidence: detailItem?.is_stale || detailItem?.is_active === false ? "uncertain" : undefined,
    },
    surface: "job_detail",
    intentSurface: "mobile_jobs",
    onFindSimilar: () => setDetailId(null),
  })

  // The city, not the "+N" label: this line is already the tightest thing on the
  // header row and truncates from the tail.
  const locationLabel = scope.city ?? ""
  // While loading the counts are 0 — don't paint a false "0 of 0 live" that the
  // arriving feed immediately contradicts. Show the location alone until settled.
  const countLine = loading
    ? locationLabel
    : `${rows.length} of ${total || rows.length} live${locationLabel ? ` · ${locationLabel}` : ""}`

  const doSave = (job: JobFeedItem, fromSheet?: boolean) => {
    setShowSwipeHint(false)
    triage(job, "saved")
    if (fromSheet) setDetailId(null)
    snack({ msg: "Saved to Collections", action: "Tailor now", onAction: () => { closeSnack(); router.push(`/cv?jobId=${encodeURIComponent(job.job_id)}`) } })
  }
  const doSkip = (job: JobFeedItem, fromSheet?: boolean) => {
    setShowSwipeHint(false)
    triage(job, "skipped")
    if (fromSheet) setDetailId(null)
    snack({
      msg: "Hidden from your feed",
      action: "Undo",
      onAction: () => { undo(); closeSnack() },
      slot: <SkipReasonChips token={token} jobId={job.job_id} surface="market" {...MOBILE_REASON_CLASSES} />,
    })
  }
  const doShare = (job: JobFeedItem) => {
    const url = job.source_url ?? `${typeof window !== "undefined" ? window.location.origin : ""}/companies`
    void navigator.clipboard?.writeText(url).catch(() => {})
    setSharedId(job.job_id)
    setTimeout(() => setSharedId(null), 1500)
    snack({ msg: "Link copied" })
  }
  const doTailor = (jobId: string) => {
    setDetailId(null)
    emitLoopStep(token, "panel_tailor", jobId, "mobile_feed")
    router.push(`/cv?jobId=${encodeURIComponent(jobId)}`)
  }
  // The card's own Tailor CV: save it (so it lands in Collections with its CV),
  // then open the editor for it. One tap from a best job to tailoring.
  const tailorFromCard = (job: JobFeedItem) => {
    setShowSwipeHint(false)
    triage(job, "saved")
    emitLoopStep(token, "card_tailor", job.job_id, "mobile_feed")
    router.push(`/cv?jobId=${encodeURIComponent(job.job_id)}`)
  }
  const openDetail = (jobId: string) => {
    setDetailId(jobId)
    emitLoopStep(token, "panel_opened", jobId, "mobile_feed")
  }
  const doApply = () => {
    if (applyCapture.target.url) applyCapture.open()
    else snack({ msg: "No official opening found" })
  }

  const detailData: JobDetailData | null = detailItem
    ? {
        row: feedItemToRow(detailItem),
        whyFit: (detailItem.job_description ?? "").slice(0, 260),
        matched: detailItem.matched_skills ?? [],
        gaps: (detailItem.skills ?? []).filter(s => !(detailItem.matched_skills ?? []).includes(s)),
        saved: false,
        hasApply: !!applyCapture.target.url,
        applyLabel: applyCapture.target.actionLabel ?? undefined,
      }
    : null

  return (
    <div data-screen-label="Jobs" className="mm-root" style={{ background: "var(--mm-bg)", minHeight: "100%", animation: "mm-screenIn 240ms cubic-bezier(0.16,1,0.3,1)" }}>
      {/* header */}
      <div style={{ padding: "10px 16px 10px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <h1 style={{ margin: 0, flex: "none", fontSize: "var(--tm-fs-title)", fontWeight: 600, letterSpacing: "-0.03em" }}>Jobs</h1>
          {/* The one shrinkable child on this row, so a long city name can never
              push the Myro Search pill off-screen. Truncates from the tail —
              the counts survive, the location degrades. */}
          <span title={countLine} style={{ flex: "0 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "var(--tm-fs-caption)", color: "var(--mm-faint)", fontVariantNumeric: "tabular-nums" }}>{countLine}</span>
          <div style={{ flex: 1 }} />
          {/* Myro Search (the paid run) lives on the header row — it needs the
              width its label deserves. The free in-feed search is a filter and
              sits with the other filters below. */}
          <button onClick={runMyroSearch} disabled={isRefreshing} className="mm-press" title="Run Myro Search" style={{ height: 30, flex: "none", alignSelf: "center", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 5, padding: "0 11px", borderRadius: 10, border: "none", background: "var(--mm-accent)", color: "var(--mm-accent-fg)", fontSize: "var(--tm-fs-caption)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", opacity: isRefreshing ? 0.6 : 1 }}>
            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" /></svg>
            {isRefreshing ? "Searching…" : "Myro Search"}
          </button>
          <button onClick={() => setEyeOn(o => !o)} aria-label="Hidden jobs" style={{ ...roundIcon, alignSelf: "center", background: eyeOn ? "var(--mm-border)" : "transparent", color: eyeOn ? "var(--mm-text)" : "var(--mm-muted)" }}><svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" /><circle cx="12" cy="12" r="2.6" /><path d="M4 4l16 16" /></svg></button>
        </div>

        {searchOpen ? (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Company or role" autoFocus style={{ flex: 1, height: 36, borderRadius: 10, border: "1px solid var(--mm-border)", background: "var(--mm-card-2)", color: "var(--mm-text)", padding: "0 12px", fontSize: "var(--tm-fs-body)", outline: "none", fontFamily: "inherit" }} />
            <button onClick={() => { setSearchOpen(false); setSearchQ("") }} style={{ height: 36, padding: "0 12px", borderRadius: 10, border: "none", background: "transparent", color: "var(--mm-muted)", fontSize: "var(--tm-fs-body)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
            {/* No rank toggle: the list is forty jobs chosen for one person, so it
                has one order. "Best fit ⇄ Newest" was reordering a sample. */}
            <PasteJobEntry token={token} />
            <button onClick={() => setFiltersOpen(true)} style={{ height: 32, flex: "none", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 6, padding: "0 11px", borderRadius: 10, border: "1px solid var(--mm-border)", background: "transparent", color: "var(--mm-text-3)", fontSize: "var(--tm-fs-caption)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
              {filterCount > 0 ? `Filters · ${filterCount}` : "Filters"}
            </button>
            <div style={{ flex: 1 }} />
            <button onClick={() => setSearchOpen(true)} aria-label="Search this list" style={roundIcon}><svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg></button>
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <LaneChips filters={filters} onChange={onFiltersChange} showHosted={hosted.total > 0} />
        </div>
      </div>

      {/* body */}
      <div style={{ padding: "2px 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Same new-inventory signal the desktop workspace shows — one component,
            so the two skins can never disagree about whether the user was told
            that Myro is holding roles they've never searched. Renders nothing at
            zero. */}
        {!internLane && !loading && !(judgment?.reading && visibleJobs.length === 0) ? <MarketJudgmentNote judgment={judgment} /> : null}
        {!internLane && !loading && !isRefreshing ? <NewInventoryStrip token={token} quiet={visibleJobs.length === 0} /> : null}
        {/* Curated Agent Picks — default view only (hidden while searching, filtering
            or viewing hidden jobs). Renders nothing when the user has no picks. */}
        {!internLane && !loading && !eyeOn && !searchQ && filterCount === 0 && !(judgment?.reading && visibleJobs.length === 0) ? (
          <HostedBand token={token} />
        ) : null}
        {!internLane && !loading && !eyeOn && !searchQ && filterCount === 0 && !(judgment?.reading && visibleJobs.length === 0) ? (
          <MobileAgentPicks token={token} context="feed" onSave={job => doSave(job)} onSkip={job => doSkip(job)} />
        ) : null}
        {eyeOn ? (
          <HiddenView token={token} snack={snack} />
        ) : loading ? (
          <JobsMobileFeedRows />
        ) : internLane && rows.length === 0 ? (
          <div style={{ textAlign: "center", padding: "44px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: "var(--tm-fs-body)", fontWeight: 600 }}>
              {filters.lane === "hosted" ? "No Myro Supported openings yet" : "No live internships"}
            </div>
            {filters.lane === "hosted" ? null : (
              <button
                onClick={() => router.push("/internships")}
                className="mm-press"
                style={ctaBtn}
              >
                Open internships
              </button>
            )}
          </div>
        ) : judgment?.reading && rows.length === 0 ? (
          warmAccepted ? (
            <>
              <AspirationRead judgment={judgment} />
              <MarketJudgmentNote judgment={judgment} />
            </>
          ) : null
        ) : rows.length === 0 && !judgment?.notice ? (
          <div style={{ textAlign: "center", padding: "44px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: "var(--tm-fs-body)", fontWeight: 600 }}>Feed clear</div>
            <div style={{ fontSize: "var(--tm-fs-caption)", color: "var(--mm-faint)", lineHeight: 1.5 }}>You&apos;ve triaged everything here.<br />Next: tailor a CV for what you saved.</div>
            <button onClick={() => router.push("/collections")} className="mm-press" style={ctaBtn}>Open Collections</button>
            <button onClick={tellMyro} style={intentLink}>Not what you wanted? Tell Myro →</button>
          </div>
        ) : (
          entries.map((entry, i) =>
            entry.t === "divider" ? (
              <div key={entry.id} className="tm-feed-expansion-divider" data-kind={entry.kind}>
                {entry.label}
              </div>
            ) : (
              <SwipeCard
                key={entry.row.id}
                row={entry.row}
                first={i === 0}
                hint={showSwipeHint && i === 0}
                shared={sharedId === entry.row.id}
                lede={readerLine(entry.job) ? <p className="tm-pick-lede-why">{readerLine(entry.job)}</p> : undefined}
                onOpen={() => openDetail(entry.row.id)}
                onSave={() => doSave(entry.job)}
                onSkip={() => doSkip(entry.job)}
                onShare={() => doShare(entry.job)}
                onTailor={() => tailorFromCard(entry.job)}
                tailorState={{
                  token,
                  stage: collection.byId.get(entry.job.job_id)?.stage,
                  hosted: entry.job.listing_venue === "myro",
                  jobId: entry.job.job_id,
                  sourceUrl: entry.job.source_url,
                  company: entry.job.company_name,
                }}
              />
            ),
          )
        )}
        {/* Delta-4 door. Off the toolbar (it competed with two search
            affordances in a 375px strip) and onto the moment it's actually
            true: a feed too thin to be what the user asked for. */}
        {!eyeOn && rows.length > 0 && rows.length < 5 ? (
          <button onClick={tellMyro} style={{ ...intentLink, alignSelf: "center", marginTop: 2 }}>
            Not what you wanted? Tell Myro →
          </button>
        ) : null}
      </div>

      <JobDetailSheet
        open={!!detailId}
        onClose={() => setDetailId(null)}
        data={detailData}
        token={token}
        onSave={() => detailItem && doSave(detailItem, true)}
        onSkip={() => detailItem && doSkip(detailItem, true)}
        onTailor={() => detailItem && doTailor(detailItem.job_id)}
        onApply={doApply}
        captureSlot={detailItem ? <ApplyCapturePromptMobile capture={applyCapture} /> : null}
      />

      {/* The SAME sheet the desktop workspace opens — it renders as a bottom
          sheet at ≤600px. Both surfaces therefore expose the identical filter
          set against the identical backend contract. */}
      {filtersOpen ? (
        <FiltersSheet
          filters={filters}
          onChange={onFiltersChange}
          onClose={() => setFiltersOpen(false)}
          targetRoles={targetRoles}
          chipCountMap={chipCountMap}
          hasCv={hasCv}
          scope={scope}
          onEditLocations={() => document.dispatchEvent(new CustomEvent("tm:open-settings", { detail: { tab: "Following" } }))}
          exploredCareerBands={exploredCareerBands}
          onExploredCareerBandsChange={onExploredCareerBandsChange}
        />
      ) : null}

      {/* One modal, two landings. `tellMyro` opens it on the say band, `run`
          on the slots — the bottom sheet that used to be a second surface
          against this same Order is gone. */}
      {myroSearchGate}
    </div>
  )
}

function HiddenView({ token, snack }: { token: string; snack: (s: { msg: string }) => void }) {
  const qc = useQueryClient()
  const hidden = useQuery({ queryKey: dataKeys.hiddenJobs(), queryFn: () => jobsApi.hiddenJobs(token), enabled: !!token })
  const restore = useMutation({
    mutationFn: (jobId: string) => jobsApi.unskipJob(token, jobId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: dataKeys.hiddenJobs() })
      snack({ msg: "Back in your feed" })
    },
  })
  const list = hidden.data ?? []
  return (
    <>
      <div style={{ fontSize: "var(--tm-fs-caption)", color: "var(--mm-faint)", padding: "2px 2px 4px" }}>Hidden roles stay out of your feed. Restore any time.</div>
      {list.map(row => {
        const co = row.company_name ?? "—"
        // Scope the pending flag to THIS row. One mutation object is shared by
        // the whole list, so an unscoped `restore.isPending` greyed out Restore
        // on every other row while one was in flight. The desktop twin of this
        // list already scopes on `restore.variables`.
        const restoring = restore.isPending && restore.variables === row.job_id
        return (
          <div key={row.job_id} style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--mm-card)", border: "1px solid var(--mm-hair)", borderRadius: 14, padding: "12px 14px" }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: "var(--mm-raise-1)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "var(--tm-fs-body)", fontWeight: 600, color: "var(--mm-text-3)", flex: "none" }}>{co.slice(0, 1).toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: "var(--tm-fs-body)", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.job_title}</div>
              <div style={{ fontSize: "var(--tm-fs-caption)", color: "var(--mm-faint)" }}>{co}</div>
            </div>
            <button onClick={() => restore.mutate(row.job_id)} disabled={restoring} aria-busy={restoring || undefined} className="mm-press-sm" style={{ height: 30, padding: "0 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.09)", background: "transparent", color: "var(--mm-text)", fontSize: "var(--tm-fs-caption)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>{restoring ? "Restoring…" : "Restore"}</button>
          </div>
        )
      })}
      {!hidden.isLoading && list.length === 0 && <div style={{ textAlign: "center", color: "var(--mm-dim)", fontSize: "var(--tm-fs-caption)", padding: "28px 0" }}>Nothing hidden yet.</div>}
    </>
  )
}

const roundIcon: React.CSSProperties = {
  width: 32, height: 32, borderRadius: 10, border: "none", background: "transparent", color: "var(--mm-muted)",
  display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
}
const intentLink: React.CSSProperties = {
  border: "none", background: "transparent", color: "var(--mm-faint)", fontSize: "var(--tm-fs-caption)", cursor: "pointer",
  fontFamily: "inherit", padding: "6px 4px",
}
const ctaBtn: React.CSSProperties = {
  marginTop: 6, height: 36, padding: "0 16px", borderRadius: 10, border: "none", background: "var(--mm-accent)",
  color: "var(--mm-accent-fg)", fontSize: "var(--tm-fs-body)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
}
