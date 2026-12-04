"use client"

import Link from "next/link"
import { HOME_TABS, type HomeTab } from "@/lib/collections/home-tabs"
import type { CollectionStage } from "@/lib/api"

/**
 * Picked for you · Saved · Tailored · Applied. Each tab is a URL, so a tab is a
 * link, not a button: it can be shared, reopened and walked back.
 *
 * Picked for you carries no count: it is an open feed, not a pile. The other
 * three show their count once the Collection Record lands, and none at zero.
 */
export function HomeRibbon({
  active,
  counts,
  hrefFor,
}: {
  active: HomeTab
  counts: Record<CollectionStage, number> | null
  hrefFor: (tab: HomeTab) => string
}) {
  return (
    <nav className="oh-ribbon" aria-label="Your jobs">
      {HOME_TABS.map((tab) => {
        const count = tab.key === "picked" || !counts ? 0 : counts[tab.key]
        const current = active === tab.key
        return (
          <Link
            key={tab.key}
            href={hrefFor(tab.key)}
            replace
            scroll={false}
            className="oh-tab tm-control-focus"
            aria-current={current ? "page" : undefined}
          >
            {tab.label}
            {count > 0 ? <span className="oh-tab-count">{count}</span> : null}
          </Link>
        )
      })}
    </nav>
  )
}
