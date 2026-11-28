import { Skeleton } from "@/components/ui/skeleton"
import "@/app/(authed)/home/mission-control.css"
import "./preparations.css"
import "./training-shelf.css"

/**
 * Layout-matched loading for Preparations. Uses the live workspace classes
 * (tm-intel-page · mc-workspace · prp-lroom · prp-stand) so the swap to content
 * does not move the page. The rail's own copy stays — "Preparation", the four step
 * labels and the Finlatics lockup never wait on a query. Visible "Loading…"
 * copy is omitted: the shimmer is the state.
 *
 * Unified Prep v2 (2b) made the list and the room ONE screen, so both routes
 * load into this same shape — the room no longer has a skeleton of its own
 * geometry to drift from.
 */

const STEPS = ["Evidence", "Skill level", "Rehearsal", "Day-of brief"]

function RoomRowSkeleton() {
  return (
    <div className="prp-lroom">
      <span className="prp-lroom-top">
        <Skeleton style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0 }} />
        <span className="prp-lroom-main">
          <Skeleton style={{ width: "72%", height: 13, borderRadius: 4 }} />
          <Skeleton style={{ width: 128, height: 11, borderRadius: 4, marginTop: 5 }} />
        </span>
        <Skeleton style={{ width: 30, height: 12, borderRadius: 4, flexShrink: 0 }} />
      </span>
      <span className="prp-lroom-pips" aria-hidden>
        {STEPS.map((label) => <span key={label} data-state={0} />)}
      </span>
    </div>
  )
}

/** "Skills your rooms ask for" (ONE_PREP P4): a title over a few rows. */
function AsksSkeleton() {
  return (
    <section className="prp-asks" aria-hidden="true">
      <h3 className="prp-asks-title">Skills your rooms ask for</h3>
      <div className="prp-asks-list">
        {[0, 1, 2].map((i) => (
          <div key={i} className="prp-ask">
            <Skeleton style={{ width: "55%", height: 14, borderRadius: 4 }} />
            <Skeleton style={{ width: 64, height: 11, borderRadius: 4 }} />
          </div>
        ))}
      </div>
    </section>
  )
}

/** All eleven, matching the live list's rows. */
function TrainingSkeleton() {
  return (
    <section className="prp-shelf" aria-hidden="true">
      <header className="prp-train-lockup">
        <Skeleton style={{ width: 24, height: 24, borderRadius: 4, flexShrink: 0 }} />
        <Skeleton style={{ width: 156, height: 13, borderRadius: 4 }} />
      </header>
      <div className="prp-shelf-list">
        {Array.from({ length: 11 }, (_, i) => (
          <div key={i} className="prp-shelf-row">
            <Skeleton style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0 }} />
            <Skeleton style={{ flex: 1, minWidth: 0, height: 14, borderRadius: 4 }} />
          </div>
        ))}
      </div>
    </section>
  )
}

export function PrepSkeleton() {
  return (
    <div
      className="tm-intel-page prp-workspace-page tm-page-enter"
      role="status"
      aria-busy="true"
      aria-label="Loading preparations"
    >
      <div className="mc-workspace">
        <aside className="mc-ws-rail prp-rail">
          <div className="mc-rail">
            <div className="prp-rail-head">
              <div className="prp-rail-title"><h1>Preparation</h1></div>
              <div className="prp-legend" aria-hidden="true">
                {STEPS.map((label) => (
                  <span className="prp-legend-col" key={label}>
                    <span className="prp-legend-label">{label}</span>
                    <span className="prp-legend-bar" />
                  </span>
                ))}
              </div>
            </div>
            <div className="prp-lrooms" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => <RoomRowSkeleton key={i} />)}
            </div>
            <AsksSkeleton />
            <TrainingSkeleton />
          </div>
        </aside>
        <div className="mc-ws-main" aria-hidden="true">
          <div className="prp-room">
            <div className="prp-room-head">
              <Skeleton style={{ width: 40, height: 40, borderRadius: 8, flexShrink: 0 }} />
              <div className="prp-room-title">
                <Skeleton style={{ width: "70%", height: 22, borderRadius: 6 }} />
                <Skeleton style={{ width: 220, height: 13, borderRadius: 4, marginTop: 6 }} />
              </div>
              <Skeleton style={{ width: 96, height: 30, borderRadius: 10, flexShrink: 0 }} />
            </div>
            <Skeleton style={{ height: 116, borderRadius: 10, marginTop: 18 }} />
            <div className="prp-steps">
              {STEPS.map((label) => (
                <Skeleton key={label} style={{ height: 78, borderRadius: 10 }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The room route loads the same screen — one shape, no second geometry. */
export const PrepRoomSkeleton = PrepSkeleton
