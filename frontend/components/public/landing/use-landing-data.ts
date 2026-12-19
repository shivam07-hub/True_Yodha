"use client"

import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { publicStats, type PublicStatsResponse } from "@/lib/api"
import { LANDING_FLOORS, displayCount } from "@/lib/public-stats-display"
import { useLandingOffer } from "./role-picker"

/* Chapter 2's live line and company rail. No user count: `/public/stats`
   returns `seekers`, and the landing never shows it (spec #66 §5).
   Company names ride the already-cached `/public/landing-roles` snapshot
   instead of pulling the 275 KB `/jobs/analytics` corpus dump on `/` (spec #77 C5). */
export interface LandingData {
  stats: PublicStatsResponse | null
  companiesMonitored: number
  /** Real company names from the Engine's corpus, for chapter 2's rail. */
  marqueeNames: string[]
}

const HOUR = 60 * 60 * 1000

export function useLandingData(): LandingData {
  const offerQ = useLandingOffer()

  const statsQ = useQuery({
    queryKey: ["landing", "public-stats"],
    queryFn: () => publicStats.get(),
    staleTime: HOUR,
    // One hour of identity: do not re-hit /public/stats on every mount/focus.
    // The endpoint is cached server-side, but a tab stampede still burns the
    // shared Free/Nano connection budget before Cache-Control can help.
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    retry: 1,
  })

  const stats = statsQ.data ?? null
  const marqueeNames = useMemo(() => {
    const roles = offerQ.data?.roles ?? []
    const names = new Set<string>()
    for (const role of roles) {
      for (const company of role.top_companies) {
        if (company.name) names.add(company.name)
      }
    }
    return Array.from(names).slice(0, 24)
  }, [offerQ.data])

  return {
    stats,
    companiesMonitored: displayCount(
      stats?.companies_monitored,
      LANDING_FLOORS.companies,
      10,
    ),
    marqueeNames,
  }
}
