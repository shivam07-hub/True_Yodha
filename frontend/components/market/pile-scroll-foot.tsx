"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { MarketJudgment } from "@/lib/api"

/**
 * The foot of the judged Pile (ADR-0027 amended — strictly user-pulled).
 *
 * - Scrolling `/market` never auto-fires background LLM evaluations. When more
 *   unread roles sit in the cached Pile (`can_read_more` and not `reading` and
 *   not `out_of_coins`), an explicit button lets the seeker ask Myro to evaluate
 *   the next batch.
 * - At 0 Myro Coins (`out_of_coins`), states why cleanly.
 * - Once every matching role in the Pile has been checked (`pile_exhausted`),
 *   shows the honest end-of-pile count.
 */
export function PileScrollFoot({
  judgment,
  onLoadMore,
}: {
  judgment: MarketJudgment | null | undefined
  onLoadMore: () => Promise<void>
}) {
  const [requesting, setRequesting] = useState(false)

  const canLoadMore = Boolean(
    judgment &&
      !judgment.reading &&
      !judgment.out_of_coins &&
      judgment.can_read_more &&
      judgment.pending > 0,
  )

  if (!judgment || judgment.reading) return null

  if (judgment.out_of_coins) {
    return (
      <div className="tm-feed-listend" role="status" data-pile-scroll="out-of-coins">
        Paused — out of Myro Coins. Add coins to keep reading new roles.
      </div>
    )
  }

  if (canLoadMore) {
    return (
      <div
        className="tm-feed-listend"
        role="status"
        aria-live="polite"
        data-pile-scroll="more"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
      >
        <span>{judgment.pending} more matching roles in your pile</span>
        <Button
          variant="neutral"
          size="sm"
          loading={requesting}
          onClick={() => {
            if (requesting) return
            setRequesting(true)
            void onLoadMore().finally(() => setRequesting(false))
          }}
        >
          {requesting ? "Evaluating…" : "Evaluate next roles"}
        </Button>
      </div>
    )
  }

  if (judgment.pile_exhausted && judgment.read > 0) {
    return (
      <div className="tm-feed-listend" data-pile-scroll="end">
        End of your pile · {judgment.read} matching {judgment.read === 1 ? "role" : "roles"} checked
      </div>
    )
  }

  return null
}
