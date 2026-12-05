"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { jobs as jobsApi } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import "./reach.css"

function useDueCount(token: string): number {
  const q = useQuery({
    queryKey: dataKeys.reachTargets("due"),
    queryFn: () => jobsApi.listReachTargets(token, { due: true }),
    enabled: !!token,
    staleTime: 60 * 1000,
  })
  return q.data?.due_count ?? 0
}

/**
 * The Desk, under a card's Reach panel (#73 H2): log the people found for THIS
 * job, and see the follow-ups that are due across all of them. On One Home it
 * replaces the strip above the list, so the Desk sits beside the people it logs.
 */
export function ReachDeskLinks({ token, jobId }: { token: string; jobId: string }) {
  const n = useDueCount(token)
  return (
    <div className="fc-rail-desks">
      <Link href={`/reach?jobId=${encodeURIComponent(jobId)}`} className="fc-rail-desk">
        Log people you found
      </Link>
      {n > 0 ? (
        <Link href="/reach" className="fc-rail-desk">
          {n} follow-up{n === 1 ? "" : "s"} due
        </Link>
      ) : null}
    </div>
  )
}

/** The phone's Collections surface keeps the strip until H5. */
export function ReachDueStrip({ token }: { token: string }) {
  const n = useDueCount(token)
  if (n === 0) {
    return (
      <Link href="/reach" className="rd-due-link">
        <span>Desk</span>
        <span className="rd-due-n">Log people you found</span>
      </Link>
    )
  }
  return (
    <Link href="/reach" className="rd-due-link">
      <span>Desk</span>
      <span className="rd-due-n">{n} follow-up{n === 1 ? "" : "s"} due</span>
    </Link>
  )
}
