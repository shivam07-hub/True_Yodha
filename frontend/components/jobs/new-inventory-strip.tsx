"use client"

import { useQuery } from "@tanstack/react-query"
import { jobs } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { formatCount } from "@/lib/format"
import { openRefreshGate } from "@/store/refreshGateStore"
import "./new-inventory-strip.css"

/**
 * One Home (#73 H3): the same fact as one quiet line under the search box, with
 * the one way to run Myro Search beside it. It used to be a strip that wore the
 * accent plus a separate "Myro Search" button in the summary row; the line says
 * the count when there is one and always offers the run.
 */
export function NewRolesLine({ token }: { token: string | null }) {
  const { data } = useQuery({
    queryKey: dataKeys.jobs(),
    queryFn: () => jobs.matches(token!),
    enabled: false, // passive: MatchesRefreshBanner owns this read after J0
  })
  const count = data?.new_jobs_count ?? 0
  return (
    <p className="tm-newroles-line">
      {count > 0 ? (
        <span>
          <span className="tm-newroles-n">{formatCount(count)}</span> new role{count === 1 ? "" : "s"} since your last search
        </span>
      ) : null}
      <button type="button" className="tm-newroles-run tm-control-focus" onClick={() => openRefreshGate()}>
        Run Myro Search{count > 0 ? " · Free" : ""}
      </button>
    </p>
  )
}
