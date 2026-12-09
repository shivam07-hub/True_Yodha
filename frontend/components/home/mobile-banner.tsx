"use client"

import Link from "next/link"
import type { NextBestStep } from "@/lib/onboarding/next-best-steps"
import { prepHref } from "@/lib/prep-href"
import "./mobile-banner.css"

/**
 * One Home's left rail on the phone (#73 H5): one line, the score and the one
 * next move. The desktop rail holds greeting, score, target roles and three
 * moves; a phone has room for the first of each, above the feed.
 */
export function MobileBanner({
  score,
  scoreDelta,
  next,
}: {
  score: number
  scoreDelta: number
  next?: NextBestStep
}) {
  return (
    <div className="mb">
      <Link
        href={prepHref({ step: 1 })}
        className="mb-score tm-control-focus"
        aria-label={`Myro Score ${score} of 100${scoreDelta > 0 ? `, up ${scoreDelta}` : ""}`}
      >
        <span className="mb-lab">Score</span>
        <span className="mb-val">{score}</span>
        {scoreDelta > 0 ? <span className="mb-up" aria-hidden>+{scoreDelta}</span> : null}
      </Link>
      {next ? (
        <Link href={next.href} className="mb-next tm-control-focus" aria-label={`${next.short}. ${next.cta}.`}>
          <span className="mb-next-label">{next.short}</span>
          <span aria-hidden>→</span>
        </Link>
      ) : null}
    </div>
  )
}
