"use client"

import { useEffect, useRef, useState } from "react"
import type { MarketJudgment } from "@/lib/api"

/**
 * The foot of the judged Pile (#75 T4 — replaces Read more with true infinite scroll).
 *
 * - When more unread roles sit in the cached Pile (`can_read_more` and not `reading`
 *   and not `out_of_coins`), an IntersectionObserver sentinel asks the drain for the
 *   next 15 judged cards as the person scrolls near the bottom.
 * - At 0 Myro Coins (`out_of_coins`), scrolling pauses cleanly and states why.
 * - Once every matching role in the Pile has been checked (`pile_exhausted`),
 *   the foot shows the honest end-of-pile count.
 */
export function PileScrollFoot({
  judgment,
  onLoadMore,
}: {
  judgment: MarketJudgment | null | undefined
  onLoadMore: () => Promise<void>
}) {
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const triggeredWatermark = useRef<string | null>(null)
  const [requesting, setRequesting] = useState(false)

  const canAutoLoad = Boolean(
    judgment &&
      !judgment.reading &&
      !judgment.out_of_coins &&
      judgment.can_read_more &&
      judgment.pending > 0,
  )
  const watermark = judgment ? `${judgment.cleared}:${judgment.read}:${judgment.pending}` : ""

  useEffect(() => {
    if (!canAutoLoad) return
    const node = sentinelRef.current
    if (!node || typeof IntersectionObserver === "undefined") return

    const trigger = () => {
      if (triggeredWatermark.current === watermark) return
      triggeredWatermark.current = watermark
      setRequesting(true)
      void onLoadMore().finally(() => {
        setRequesting(false)
      })
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          trigger()
        }
      },
      { rootMargin: "320px 0px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [canAutoLoad, watermark, onLoadMore])

  if (!judgment || judgment.reading) return null

  if (judgment.out_of_coins) {
    return (
      <div className="tm-feed-listend" role="status" data-pile-scroll="out-of-coins">
        Paused — out of Myro Coins. Add coins to keep reading new roles.
      </div>
    )
  }

  if (canAutoLoad) {
    return (
      <div
        ref={sentinelRef}
        className="tm-feed-listend"
        role="status"
        aria-live="polite"
        data-pile-scroll="more"
      >
        {requesting ? "Loading next roles…" : `${judgment.pending} more matching roles in your pile`}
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
