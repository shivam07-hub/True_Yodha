import Link from "next/link"

import type { CoinHistoryItem } from "@/lib/api"
import { formatCount, formatDateTime } from "@/lib/format"
import { Button } from "@/components/ui/button"

export function formatCoinDelta(delta: number): string {
  if (delta > 0) return `+${formatCount(delta)}`
  if (delta < 0) return `−${formatCount(Math.abs(delta))}`
  return "0"
}

export function CoinHistoryList({ items }: { items: CoinHistoryItem[] }) {
  if (items.length === 0) {
    return (
      <div className="ch-empty">
        <h2 className="ch-empty-title">No coin activity yet</h2>
        <p className="ch-empty-body">
          Every credit, job pass, and deduction appears here as you use Myro.
        </p>
        <Button render={<Link href="/market" />} variant="solid" size="md">
          Browse jobs
        </Button>
      </div>
    )
  }

  return (
    <ul className="ch-list" aria-label="Coin history">
      {items.map((item) => {
        const isCredit = item.delta > 0
        return (
          <li key={item.id} className="ch-row">
            <div className="ch-row-main">
              <div className="ch-row-label">{item.label}</div>
              <div className="ch-row-time">{formatDateTime(item.created_at)}</div>
            </div>
            <div className="ch-row-amounts">
              <div className="ch-row-delta" data-sign={isCredit ? "credit" : "debit"}>
                {formatCoinDelta(item.delta)}
              </div>
              <div className="ch-row-after">{formatCount(item.balance_after)} left</div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
