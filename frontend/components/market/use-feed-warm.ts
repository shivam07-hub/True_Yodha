"use client"

import { useCallback, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { JobFeedResponse } from "@/lib/api"
import type { FeedScope } from "@/lib/feed-scope"
import { useLaneYields } from "@/store/matchRunStore"
import { jobFeedQueryKey } from "./job-feed-query-key"

const POLL_MS = 15_000
const POLL_CAP = 120

/**
 * Re-reads the `/market` feed while an explicit user-pulled `readMore`
 * ("Evaluate next roles", ADR-0027 amended) batch is draining on the Work Lane,
 * then stops automatically once `reading` finishes. Never auto-fires on mount.
 */
export function useFeedWarm({
  token,
  scope,
}: {
  token: string
  scope: FeedScope
}) {
  const qc = useQueryClient()
  const yieldLane = useLaneYields()
  const [acceptedFor, setAcceptedFor] = useState<string | null>(null)
  const [watching, setWatching] = useState(false)
  const polls = useRef(0)
  const [watchRound, setWatchRound] = useState(0)

  const queryKey = jobFeedQueryKey({ token, scope })
  const signature = JSON.stringify(queryKey)

  useQuery({
    queryKey: ["feed-warm-watch", signature, watchRound],
    enabled: watching && !yieldLane,
    queryFn: async () => {
      polls.current += 1
      await qc.refetchQueries({ queryKey })
      const feed = qc.getQueryData<JobFeedResponse>(queryKey)
      return {
        ranked: feed?.ranked_count ?? 0,
        reading: feed?.judgment?.reading ?? false,
      }
    },
    refetchInterval: (query) => {
      if (polls.current >= POLL_CAP) return false
      const data = query.state.data
      if (data && data.reading) return POLL_MS
      if (data && !data.reading && data.ranked > 0) return false
      return POLL_MS
    },
  })

  const watch = useCallback(() => {
    polls.current = 0
    setAcceptedFor(signature)
    setWatchRound((round) => round + 1)
    setWatching(true)
  }, [signature])

  return { accepted: acceptedFor === signature, watch }
}
