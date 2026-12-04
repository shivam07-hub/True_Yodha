"use client"

import type { ReactNode } from "react"
import "@/app/(authed)/home/mission-control.css"
import "./one-home.css"

/** One Home (#73): you · the feed · the market. The grid lives on `.oh-home`
 *  (design-tokens.css). Drawers stay outside the grid so they cannot become a
 *  fourth track. */
export function MarketFeedFrame({
  you,
  top,
  children,
  rail,
  extras,
}: {
  you: ReactNode
  top?: ReactNode
  children: ReactNode
  rail: ReactNode
  extras?: ReactNode
}) {
  return (
    <>
      <div className="oh-home">
        <aside className="oh-you mc-ws-rail" aria-label="You">
          {you}
        </aside>
        <div className="oh-main mc-ws-main">
          {top}
          {children}
        </div>
        <aside className="oh-market mc-ws-rail tm-market-rail" aria-label="The market">
          {rail}
        </aside>
      </div>
      {extras}
    </>
  )
}
