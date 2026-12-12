"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useInfiniteQuery } from "@tanstack/react-query"
import { Coins } from "lucide-react"

import { xp } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { formatCount } from "@/lib/format"
import { useAuth } from "@/lib/hooks/use-auth"
import { useIsAndroidApp } from "@/lib/platform/use-android-app"
import { useXPStore } from "@/store/xpStore"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { SectionGate } from "@/components/loading/section-gate"
import { CoinHistoryList } from "@/components/xp/coin-history-list"
import "./coin-history.css"

function CoinHistorySkeleton() {
  return (
    <div className="ch-skeleton" aria-hidden="true">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="ch-skeleton-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <Skeleton style={{ height: 15, width: "58%", marginBottom: 8 }} />
            <Skeleton style={{ height: 12, width: "26%" }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <Skeleton style={{ height: 15, width: 44, marginBottom: 6 }} />
            <Skeleton style={{ height: 12, width: 58 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function CoinHistoryView() {
  const { token, ready } = useAuth()
  const inApp = useIsAndroidApp()
  const storeBalance = useXPStore((s) => s.balance)
  const setBalance = useXPStore((s) => s.setBalance)

  const query = useInfiniteQuery({
    queryKey: dataKeys.coinHistory(),
    queryFn: ({ pageParam }) =>
      xp.history(token!, { limit: 50, beforeId: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? (lastPage.next_before_id ?? undefined) : undefined,
    enabled: !!token,
  })

  const serverBalance = query.data?.pages[0]?.balance
  useEffect(() => {
    if (typeof serverBalance === "number") {
      setBalance(serverBalance)
    }
  }, [serverBalance, setBalance])

  const balance = typeof serverBalance === "number" ? serverBalance : storeBalance
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const loading = !ready || (!!token && query.isLoading)

  return (
    <div className="ch-page">
      <header className="ch-header">
        <div>
          <h1 className="ch-title">Coin history</h1>
          <p className="ch-subtitle">Every credit and charge on your account, newest first.</p>
        </div>
        <div className="ch-balance-block">
          <span className="ch-balance-caption">Current balance</span>
          <div className="ch-balance-row" aria-label={`Current balance: ${formatCount(balance)} Myro Coins`}>
            <Coins size={20} strokeWidth={1.5} aria-hidden className="ch-balance-icon" />
            <span>{formatCount(balance)}</span>
          </div>
        </div>
      </header>

      <nav className="ch-links" aria-label="Coin links">
        {!inApp && (
          <Link href="/apply-pack" className="tm-link">
            Get more coins
          </Link>
        )}
        <Link href="/tokens" className="tm-link">
          How Myro Coins work
        </Link>
      </nav>

      <SectionGate
        loading={loading}
        error={query.error}
        onRetry={() => void query.refetch()}
        errorLabel="Coin history"
        fallback={<CoinHistorySkeleton />}
        slowText="Still loading your coin history…"
      >
        <CoinHistoryList items={items} />
        {query.hasNextPage && (
          <div className="ch-more">
            <Button
              variant="neutral"
              size="md"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? "Loading…" : "Load older activity"}
            </Button>
          </div>
        )}
      </SectionGate>
    </div>
  )
}
