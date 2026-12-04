"use client"

import { Suspense, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/lib/hooks/use-auth"
import { useViewport } from "@/mobile"
import { CollectionsSurface } from "@/mobile/redesign/collections-surface"
import { FirstSuccessChecklist } from "@/components/onboarding/first-success-checklist"
import { SetupNudge } from "@/components/common/setup-nudge"
import { DashboardSkeleton } from "@/components/loading/page-skeletons"
import { useCollection } from "@/lib/collections/use-collection"
import { homeHref, homeTabForStage } from "@/lib/collections/home-tabs"

/**
 * /collections: the saved-job worklist. On desktop it is now a tab of One Home
 * (/market, #73), so this page forwards every link (bell prompts, emails, the
 * 30-odd in-app links) to the tab that holds the job. The phone keeps its own
 * surface until H5 brings the phone onto the same page.
 *
 * It is also a post-auth LANDING (postAuthDestination Exception 2): someone who
 * saved a job while logged out arrives here straight from signup.
 */
function CollectionsInner() {
  const { token, ready } = useAuth()
  const { mode } = useViewport()
  const searchParams = useSearchParams()
  const jobId = searchParams.get("jobId")
  // Deep link from the bell's "N new" signal: open the Myro Search gate.
  const openSearch = searchParams.get("search") === "1"

  if (!ready) return <DashboardSkeleton />
  if (mode === "mobile")
    return (
      <>
        <div className="px-4 pt-4"><SetupNudge token={token} /></div>
        {token ? <div className="px-4 pt-4"><FirstSuccessChecklist token={token} /></div> : null}
        <CollectionsSurface token={token ?? ""} initialJobId={jobId} openSearch={openSearch} />
      </>
    )
  return <ForwardToHome token={token} jobId={jobId} openSearch={openSearch} />
}

/**
 * The right tab is the one the record puts the job in, or, with no job named,
 * the first stage that still needs the person (the record's `landing`). Myro's
 * own picks live in the Picked for you feed, which also hosts Myro Search.
 */
function ForwardToHome({ token, jobId, openSearch }: { token: string | null; jobId: string | null; openSearch: boolean }) {
  const router = useRouter()
  const collection = useCollection(token)

  const target = openSearch
    ? "/market?search=1"
    : collection.query.isError
      ? homeHref("saved", jobId)
      : collection.landing === null
        ? null
        : (() => {
            const entry = jobId ? collection.byId.get(jobId) : undefined
            return homeHref(homeTabForStage(entry?.stage ?? collection.landing), entry ? jobId : null)
          })()

  useEffect(() => {
    if (target) router.replace(target)
  }, [target, router])

  return <DashboardSkeleton />
}

export default function CollectionsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <CollectionsInner />
    </Suspense>
  )
}
