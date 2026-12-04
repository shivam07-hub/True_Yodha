"use client"

import * as React from "react"
import Link from "next/link"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import "@/components/dashboard/dashboard.css"
import "@/components/collections/collections.css"
import { VirtualFeed } from "@/components/jobs/virtual-feed"
import { SortMenu } from "@/components/dashboard/sort-menu"
import { useManualAdd, ADD_JOB_LABEL } from "@/components/cv/pipeline/useManualAdd"
import { usePulses } from "@/lib/hooks/use-pulses"
import { useCollection } from "@/lib/collections/use-collection"
import { useCollectionActions } from "@/lib/collections/use-collection-actions"
import { homeHref, type StageTab } from "@/lib/collections/home-tabs"
import { emptyCopy, orderEntries } from "@/lib/collections/model"
import type { SortKey } from "@/lib/dashboard/feed-model"
import type { CollectionEntry } from "@/lib/api"
import { CollectionRow } from "@/components/collections/collection-rows"
import { ReachDueStrip } from "@/components/reach/reach-due-strip"

/**
 * Saved · Tailored · Applied on One Home (#73): the person's own stages from
 * the Collection Record (CONTEXT.md). One read, one stage per job; the server
 * owns the partition and this renders one slice of it. Myro's own picks are not
 * here: they open the Picked for you feed.
 */
export function CollectionStageList({
  token,
  stage,
  initialJobId,
}: {
  token: string
  stage: StageTab
  initialJobId?: string | null
}) {
  const router = useRouter()
  const collection = useCollection(token)
  const actions = useCollectionActions(token)
  const [sort, setSort] = React.useState<SortKey>("fit")
  const [openId, setOpenId] = React.useState<string | null>(initialJobId ?? null)

  const addJob = useManualAdd({
    token,
    onSaved: () => {
      void collection.query.refetch()
      router.replace(homeHref("saved"), { scroll: false })
    },
  })

  const shown = React.useMemo(
    () => orderEntries(collection.byStage(stage), sort),
    [collection, stage, sort],
  )
  // The trust LINE only: liveness itself is server-joined, so a card past the
  // pulse batch's cap still lands in the right stage.
  const pulses = usePulses(token, React.useMemo(() => shown.map((e) => e.job_id), [shown]))

  const rowActions = (entry: CollectionEntry) => ({
    onOpen: () => setOpenId(openId === entry.job_id ? null : entry.job_id),
    onRemove: () => actions.remove(entry),
    onSaveNote: (note: string) => actions.saveNote(entry.job_id, note),
    onAnswerPending: (submitted: boolean) => actions.answerPending(entry.job_id, submitted),
  })

  return (
    <div className="db">
      <div className="oh-stage-head">
        <SortMenu sort={sort} onChange={setSort} />
        <button type="button" className="db-btn db-btn-secondary tm-control-focus" onClick={addJob.open}>
          + {ADD_JOB_LABEL}
        </button>
      </div>

      <ReachDueStrip token={token} />

      {collection.isLoading ? (
        // Nothing may speak about the person's board before the record lands.
        <div className="db-feed" aria-busy="true" aria-live="polite">
          <span className="tm-sr-only">Loading your jobs…</span>
          <div className="mf-skel" />
          <div className="mf-skel" />
          <div className="mf-skel" />
        </div>
      ) : shown.length > 0 ? (
        <VirtualFeed
          items={shown}
          getKey={(e) => e.job_id}
          estimateSize={190}
          gap={8}
          className="db-feed"
          renderItem={(entry) => (
            <CollectionRow
              entry={entry}
              token={token}
              open={openId === entry.job_id}
              pulse={pulses.get(entry.job_id)}
              actions={rowActions(entry)}
            />
          )}
        />
      ) : (
        <div className="db-empty">
          <span>{emptyCopy(stage)}</span>
          {stage === "saved" ? (
            <Link href={homeHref("picked")} replace scroll={false} className="db-btn db-btn-secondary tm-control-focus">
              Browse jobs
            </Link>
          ) : null}
        </div>
      )}

      {addJob.modal}

      {actions.notice && typeof document !== "undefined"
        ? createPortal(
            <div className="db db-undo-toast" role="status" aria-live="polite">
              <span>{actions.notice.kind === "undo" ? "Removed from your jobs" : "Couldn’t remove this job"}</span>
              {actions.notice.kind === "undo" ? (
                <button type="button" onClick={actions.undo}>Undo</button>
              ) : (
                <button type="button" onClick={actions.clearNotice}>Dismiss</button>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
