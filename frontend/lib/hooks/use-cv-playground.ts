/**
 * useCVPlayground — owns the CV Builder playground state machine for one Company CV Thread.
 *
 * Deepening of the inline state previously scattered across app/cv/page.tsx (parked Q #10).
 * See CONTEXT.md ("Company CV Thread") for the read model and the hydration rules below.
 *
 * State invariants:
 *   - Hydration of hiddenItems happens on initial load OR after an explicit user pick.
 *     Background refetches never overwrite the user's playground state. This kills the
 *     race that made saved versions appear to vanish during the post-save refetch.
 *   - selectedVersionId points to the row the user is editing AGAINST. After a save/edit,
 *     it advances to the new child. After a manual pick, it tracks the picked id.
 *   - isDirty compares the current hiddenItems against the selected version's hidden_items.
 *     A freshly-saved version has matching items → isDirty=false → CVCommitPane renders saved.
 */
"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { cv } from "@/lib/api"
import type { CVStructured, CVVersion } from "@/lib/api"
import { renderDeterministic } from "@/lib/cv-compose"
import {
  CV_LAYOUT_WAIT_TIMEOUT_MS,
  hasCvContent,
  latestBaseline,
  nextLayoutPollInterval,
} from "@/lib/cv/durable-answer"
import { dataKeys } from "@/lib/domain-data"
import { normalizeSectionOrder, type SectionKey } from "@/lib/cv/section-order"
import { projectionChanged } from "@/lib/cv/projection-save"

interface PatchJobCvVars {
  mut: (draft: CVStructured) => CVStructured
  /** The one line a reword changed — mirrored into the reservoir as an alternate. */
  phrasing?: { old_text: string; new_text: string }
}

interface UseCVPlaygroundArgs {
  token: string | null
  jobId: string | null
  enabled: boolean
}

export interface CVPlaygroundState {
  // Queries
  structured: CVStructured | null
  versionsLoading: boolean
  versionsFetching: boolean
  versionsError: boolean
  refetchVersions: () => void
  /** Baseline exists, structured layout is still missing inside the wait window. */
  layoutPending: boolean
  /** Baseline exists, structured layout stayed empty past the wait window. */
  layoutTimedOut: boolean
  /** Elapsed milliseconds waited when `layoutTimedOut` flipped true. */
  layoutWaitedMs: number
  /** Reset the wait window and refetch GET /cv/versions. */
  retryLayout: () => void

  // Derived collections
  allVersions: CVVersion[]
  baselines: CVVersion[]
  currentBaseline: CVVersion | null
  threadVersions: CVVersion[]          // baselines + Company CV Thread (one display order)

  // Selection
  selectedVersionId: number | null
  selectedVersion: CVVersion | null
  selectVersion: (id: number) => void  // explicit user pick — hydrates hiddenItems

  // Editing
  hiddenItems: Set<string>
  toggleItem: (iid: string) => void
  setItemsHidden: (iids: string[], hide: boolean) => void
  sectionOrder: SectionKey[]
  setSectionOrder: (order: SectionKey[]) => void
  /** Patch THIS job's working draft. `phrasing` names the one line a reword
   *  changed, so the reservoir can keep that text as an alternate. */
  patchJobCv: (
    mut: (draft: CVStructured) => CVStructured,
    phrasing?: { old_text: string; new_text: string },
  ) => void
  /** A paper write to the job draft is in flight. */
  patchJobCvPending: boolean
  /** Replace this job's paper with `next`. Does not write the Main CV. */
  saveJobCv: (next: CVStructured) => Promise<void>
  livePreviewText: string
  isDirty: boolean
  canSave: boolean
  lastWrite: CVWriteReceipt | null
  clearLastWrite: () => void

  // Option C auto-save: hide/show edits persist as the user works (no Save button).
  autosaving: boolean
  autosaved: boolean
  /** Persist any pending (debounced) hide/show toggles NOW. Await before
   *  navigating to a surface that re-hydrates from the saved version
   *  (/cv/export) — otherwise unmount cancels the debounce and the toggles
   *  silently die. Rejects on save failure (error is surfaced via `error`). */
  flushHidden: () => Promise<void>

  // Mutations
  saveVersion: ReturnType<typeof useMutation<CVVersion, Error, void>>
  editVersion: ReturnType<typeof useMutation<
    CVVersion,
    Error,
    { versionId: number; edits: Record<string, string> }
  >>

  // Errors surfaced for the page to render
  error: string | null
}

export type CVWriteAction = "save" | "edit"

export interface CVWriteReceipt {
  action: CVWriteAction
  versionId: number
  userVersionNumber: number
  createdAt: string
  atMs: number
}

function chooseDefault(thread: CVVersion[], baseline: CVVersion | null): CVVersion | null {
  return thread[0] ?? baseline ?? null
}

export interface PlaygroundScope {
  baselines: CVVersion[]
  currentBaseline: CVVersion | null
  companyVersions: CVVersion[]
  threadVersions: CVVersion[]
  selectedVersion: CVVersion | null
  structured: CVStructured | null
}

export function resolvePlaygroundScope({
  allVersions,
  jobId,
  selectedVersionId,
}: {
  allVersions: CVVersion[]
  jobId: string | null
  selectedVersionId: number | null
}): PlaygroundScope {
  const baselines = allVersions.filter(v => v.kind === "baseline_upload")
  const currentBaseline = latestBaseline(allVersions)
  // Company CV Thread exists ONLY on a job (`jobId != null`). On `/cv` (`jobId == null`),
  // GET /cv/versions returns every derivative across every job; including them here made
  // Main CV render the newest tailored CV instead of the Main CV (#363).
  const companyVersions = jobId ? allVersions.filter(v => v.kind !== "baseline_upload") : []
  const threadVersions = currentBaseline ? [currentBaseline, ...companyVersions] : companyVersions

  const selectedVersion = !jobId
    ? currentBaseline
    : selectedVersionId == null
      ? chooseDefault(companyVersions, currentBaseline)
      : (threadVersions.find(v => v.id === selectedVersionId) ?? chooseDefault(companyVersions, currentBaseline))

  const fromSelected = selectedVersion?.cv_structured
  const structured = hasCvContent(fromSelected)
    ? fromSelected
    : jobId && hasCvContent(currentBaseline?.cv_structured)
      ? currentBaseline.cv_structured
      : null

  return {
    baselines,
    currentBaseline,
    companyVersions,
    threadVersions,
    selectedVersion,
    structured,
  }
}

export function useCVPlayground({ token, jobId, enabled }: UseCVPlaygroundArgs): CVPlaygroundState {
  const queryClient = useQueryClient()
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null)
  const [hiddenItems, setHiddenItems] = useState<Set<string>>(new Set())
  const [sectionOrder, setSectionOrderState] = useState<SectionKey[]>(() => normalizeSectionOrder(null))
  const [error, setError] = useState<string | null>(null)
  const [lastWrite, setLastWrite] = useState<CVWriteReceipt | null>(null)

  // Tracks the last id we hydrated FROM. If a refetch arrives with the same selection,
  // we skip the redundant setHiddenItems write — preserves user toggles in-flight.
  const lastHydratedRef = useRef<number | null>(null)
  // The projection of the version last hydrated from or written: what the
  // server holds. Guards every persist from re-saving a saved state (incl. the
  // post-save refetch). null until the first hydration, so a page still
  // loading writes nothing (projectionChanged, #62 R0).
  const lastSavedRef = useRef<string | null>(null)
  const prevJobIdRef = useRef<string | null>(jobId)
  const [autosaved, setAutosaved] = useState(false)
  const layoutWaitStartRef = useRef<number | null>(null)
  const prevLayoutBaselineIdRef = useRef<number | null>(null)
  const [layoutTimedOut, setLayoutTimedOut] = useState(false)
  const [layoutWaitedMs, setLayoutWaitedMs] = useState(0)
  const [layoutRetryNonce, setLayoutRetryNonce] = useState(0)

  const serializeProjection = (hidden: Iterable<string>, order: SectionKey[]) =>
    `${Array.from(hidden).sort().join(",")}|${order.join(",")}`

  const versionsQuery = useQuery({
    queryKey: dataKeys.cvVersions(jobId),
    queryFn: () => cv.versions.list(token!, jobId),
    enabled: enabled && !!token,
    staleTime: 30 * 1000,
    refetchInterval: (query) => {
      const versions = query.state.data?.versions
      const baseline = latestBaseline(versions)
      if (baseline && !hasCvContent(baseline.cv_structured) && layoutWaitStartRef.current == null) {
        layoutWaitStartRef.current = Date.now()
      }
      return nextLayoutPollInterval(versions, layoutWaitStartRef.current)
    },
  })

  const allVersions = useMemo(
    () => versionsQuery.data?.versions ?? [],
    [versionsQuery.data],
  )
  const scope = useMemo(
    () => resolvePlaygroundScope({ allVersions, jobId, selectedVersionId }),
    [allVersions, jobId, selectedVersionId],
  )
  const {
    baselines,
    currentBaseline,
    companyVersions,
    threadVersions,
    selectedVersion,
    structured,
  } = scope

  const baselineId = currentBaseline?.id ?? null
  const needsLayout = baselineId != null && !structured

  useEffect(() => {
    if (!enabled || !needsLayout) {
      layoutWaitStartRef.current = null
      prevLayoutBaselineIdRef.current = baselineId
      setLayoutTimedOut(false)
      setLayoutWaitedMs(0)
      return
    }
    if (prevLayoutBaselineIdRef.current !== baselineId) {
      prevLayoutBaselineIdRef.current = baselineId
      layoutWaitStartRef.current = Date.now()
    } else if (layoutWaitStartRef.current == null) {
      layoutWaitStartRef.current = Date.now()
    }
    const startedAt = layoutWaitStartRef.current
    const elapsed = Date.now() - startedAt
    const remaining = CV_LAYOUT_WAIT_TIMEOUT_MS - elapsed
    if (remaining <= 0) {
      setLayoutWaitedMs(elapsed)
      setLayoutTimedOut(true)
      return
    }
    setLayoutTimedOut(false)
    const timer = setTimeout(() => {
      setLayoutWaitedMs(Date.now() - startedAt)
      setLayoutTimedOut(true)
    }, remaining)
    return () => clearTimeout(timer)
  }, [enabled, needsLayout, baselineId, layoutRetryNonce])

  const refetchVersionsQuery = versionsQuery.refetch
  const retryLayout = useCallback(() => {
    layoutWaitStartRef.current = Date.now()
    setLayoutTimedOut(false)
    setLayoutWaitedMs(0)
    setLayoutRetryNonce((n) => n + 1)
    void refetchVersionsQuery()
  }, [refetchVersionsQuery])

  // Reset scope selection whenever the route switches between Main CV (`jobId=null`)
  // and a per-job thread (`jobId="…"`), or between two jobs, without unmounting CVPage.
  useEffect(() => {
    if (prevJobIdRef.current === jobId) return
    prevJobIdRef.current = jobId
    setSelectedVersionId(null)
    lastHydratedRef.current = null
  }, [jobId])

  // Hydration rule (see file header):
  //   - On Main CV (`!jobId`), always track `currentBaseline` when a new baseline upload lands.
  //   - On per-job playground (`jobId`), hydrate default once on initial arrival (or if
  //     current selection is outside this thread); leave in-flight toggles alone on refetch.
  useEffect(() => {
    if (!jobId) {
      if (!currentBaseline || selectedVersionId === currentBaseline.id) return
      setSelectedVersionId(currentBaseline.id)
      setHiddenItems(new Set(currentBaseline.hidden_items))
      setSectionOrderState(normalizeSectionOrder(currentBaseline.section_order))
      lastHydratedRef.current = currentBaseline.id
      lastSavedRef.current = serializeProjection(
        currentBaseline.hidden_items,
        normalizeSectionOrder(currentBaseline.section_order),
      )
      return
    }
    if (selectedVersionId != null && threadVersions.some(v => v.id === selectedVersionId)) return
    const defaultVersion = chooseDefault(companyVersions, currentBaseline)
    if (!defaultVersion) return
    setSelectedVersionId(defaultVersion.id)
    setHiddenItems(new Set(defaultVersion.hidden_items))
    setSectionOrderState(normalizeSectionOrder(defaultVersion.section_order))
    lastHydratedRef.current = defaultVersion.id
    lastSavedRef.current = serializeProjection(
      defaultVersion.hidden_items,
      normalizeSectionOrder(defaultVersion.section_order),
    )
  }, [companyVersions, currentBaseline, jobId, selectedVersionId, threadVersions])

  // A pick of a row the list does not hold yet. The weave's apply hands back
  // only the new id, before the refetch brings its row: dropping the pick left
  // Take all's CV off the paper until a reload (U4, 2026-10-22). It waits for
  // the row instead.
  const pendingPickRef = useRef<number | null>(null)

  const hydrateFrom = useCallback((target: CVVersion) => {
    setSelectedVersionId(target.id)
    setHiddenItems(new Set(target.hidden_items))
    setSectionOrderState(normalizeSectionOrder(target.section_order))
    lastHydratedRef.current = target.id
    lastSavedRef.current = serializeProjection(
      target.hidden_items,
      normalizeSectionOrder(target.section_order),
    )
  }, [])

  const selectVersion = useCallback((id: number) => {
    const target = threadVersions.find(v => v.id === id)
    pendingPickRef.current = target ? null : id
    if (target) hydrateFrom(target)
  }, [hydrateFrom, threadVersions])

  useEffect(() => {
    const id = pendingPickRef.current
    const target = id == null ? undefined : threadVersions.find(v => v.id === id)
    if (!target) return
    pendingPickRef.current = null
    hydrateFrom(target)
  }, [hydrateFrom, threadVersions])

  const toggleItem = useCallback((iid: string) => {
    setHiddenItems(prev => {
      const next = new Set(prev)
      if (next.has(iid)) next.delete(iid)
      else next.add(iid)
      return next
    })
  }, [])

  const setItemsHidden = useCallback((iids: string[], hide: boolean) => {
    if (iids.length === 0) return
    setHiddenItems(prev => {
      const next = new Set(prev)
      for (const iid of iids) {
        if (hide) next.add(iid)
        else next.delete(iid)
      }
      return next
    })
  }, [])

  const livePreviewText = useMemo(() => {
    if (structured) return renderDeterministic(structured, hiddenItems)
    return currentBaseline?.body_text?.trim() ?? ""
  }, [currentBaseline, hiddenItems, structured])

  const isDirty = useMemo(() => {
    if (!selectedVersion) return companyVersions.length === 0
    if (selectedVersion.kind === "baseline_upload" && companyVersions.length === 0) return true
    const userHidden = Array.from(hiddenItems).sort().join(",")
    const versionHidden = [...selectedVersion.hidden_items].sort().join(",")
    const userOrder = sectionOrder.join(",")
    const versionOrder = normalizeSectionOrder(selectedVersion.section_order).join(",")
    return userHidden !== versionHidden || userOrder !== versionOrder
  }, [companyVersions.length, hiddenItems, sectionOrder, selectedVersion])

  const canSave = isDirty || companyVersions.length === 0

  const onMutationSuccess = useCallback((action: CVWriteAction, v: CVVersion) => {
    // Patch the cache with the new row BEFORE the invalidate refetch lands, so
    // a surface that mounts right after a write (e.g. /cv/export after a
    // flushed save) hydrates from the fresh version, not the stale list.
    queryClient.setQueryData<{ versions: CVVersion[] }>(
      dataKeys.cvVersions(jobId),
      (old) => old
        ? { versions: [v, ...old.versions.filter(row => row.id !== v.id)] }
        : old,
    )
    queryClient.invalidateQueries({ queryKey: dataKeys.cvVersions(jobId) })
    setSelectedVersionId(v.id)
    setHiddenItems(new Set(v.hidden_items))
    setSectionOrderState(normalizeSectionOrder(v.section_order))
    lastHydratedRef.current = v.id
    lastSavedRef.current = serializeProjection(v.hidden_items, normalizeSectionOrder(v.section_order))
    setLastWrite({
      action,
      versionId: v.id,
      userVersionNumber: v.user_version_number,
      createdAt: v.created_at,
      atMs: Date.now(),
    })
    setError(null)  // clear any prior mutation error now that we have a successful write
  }, [jobId, queryClient])

  const saveVersion = useMutation({
    mutationFn: () => cv.versions.create(token!, jobId!, Array.from(hiddenItems), undefined, sectionOrder),
    onSuccess: (v) => onMutationSuccess("save", v),
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save version."),
  })

  const editVersion = useMutation({
    mutationFn: ({ versionId, edits }: { versionId: number; edits: Record<string, string> }) =>
      cv.versions.edit(token!, versionId, edits),
    onSuccess: (v) => onMutationSuccess("edit", v),
    onError: (err) => setError(err instanceof Error ? err.message : "Could not save edits."),
  })

  const structuredRef = useRef(structured)
  structuredRef.current = structured
  const selectedRef = useRef(selectedVersion)
  selectedRef.current = selectedVersion

  const patchJobCvMut = useMutation({
    mutationFn: async ({ mut, phrasing }: PatchJobCvVars) => {
      const base = structuredRef.current
      if (!token || !jobId || !base) throw new Error("No CV to patch.")
      const next = mut(structuredClone(base))
      const sel = selectedRef.current
      // Any kind, so long as it is this job's paper — ADR-0025, one document
      // per job. The kind check used to send a polished tailored CV down the
      // create path, minting a rival copy seeded from the master.
      if (sel && sel.job_id) {
        return cv.versions.patchJobDraft(token, sel.id, next, phrasing)
      }
      // No document selected yet: create returns this job's document, patching
      // it when one already exists rather than seeding a sibling.
      const created = await cv.versions.create(
        token, jobId, Array.from(hiddenItems), undefined, sectionOrder,
      )
      return cv.versions.patchJobDraft(token, created.id, next, phrasing)
    },
    onSuccess: (v) => {
      queryClient.setQueryData<{ versions: CVVersion[] }>(
        dataKeys.cvVersions(jobId),
        (old) => old
          ? { versions: old.versions.map(row => (row.id === v.id ? v : row)) }
          : { versions: [v] },
      )
      setSelectedVersionId(v.id)
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not update this CV."),
  })

  const patchJobCv = useCallback(
    (
      mut: (draft: CVStructured) => CVStructured,
      phrasing?: { old_text: string; new_text: string },
    ) => { patchJobCvMut.mutate({ mut, phrasing }) },
    [patchJobCvMut],
  )

  const saveJobCv = useCallback(async (next: CVStructured) => {
    await patchJobCvMut.mutateAsync({ mut: () => next })
  }, [patchJobCvMut])

  const setSectionOrder = useCallback((order: SectionKey[]) => {
    setSectionOrderState(normalizeSectionOrder(order))
  }, [])

  // Auto-save the projection in place on the job's deterministic working draft.
  // Patches the cached row on success so selectedVersion.hidden_items matches the
  // user's state → isDirty settles false without a refetch flicker.
  const autosave = useMutation({
    mutationFn: ({ versionId, hidden, order }: { versionId: number; hidden: string[]; order: SectionKey[] }) =>
      cv.versions.updateHiddenItems(token!, versionId, hidden, order),
    onSuccess: (v) => {
      queryClient.setQueryData<{ versions: CVVersion[] }>(
        dataKeys.cvVersions(jobId),
        (old) => old
          ? { versions: old.versions.map(row => (row.id === v.id ? v : row)) }
          : old,
      )
      lastSavedRef.current = serializeProjection(v.hidden_items, normalizeSectionOrder(v.section_order))
      setAutosaved(true)
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not auto-save."),
  })

  // Debounced auto-save: 1.2s after the user stops toggling, persist the
  // projection. The first edit on a job with no working draft creates one
  // (saveVersion); subsequent edits patch it in place (no snapshot pile-up).
  // Opening the page is not an edit: nothing runs until hydration.
  // The timer lives in a ref so flushHidden can cancel it and persist NOW.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!enabled || !token || !jobId || lastHydratedRef.current == null) return
    if (!projectionChanged(lastSavedRef.current, serializeProjection(hiddenItems, sectionOrder))) return
    setAutosaved(false)
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      const sel = selectedVersion
      if (sel && sel.job_id) {
        autosave.mutate({ versionId: sel.id, hidden: Array.from(hiddenItems), order: sectionOrder })
      } else {
        saveVersion.mutate()
      }
    }, 1200)
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hiddenItems, sectionOrder, enabled, token, jobId, selectedVersion])

  // Persist pending toggles immediately (cancel the debounce, run the same
  // save path, await it). Callers navigating to a re-hydrating surface MUST
  // await this — otherwise the export renders the last SAVED projection and
  // deselected lines resurrect in the artifact (ADR-0020: render what the
  // user sees).
  const flushHidden = useCallback(async (): Promise<void> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    if (!enabled || !token || !jobId) return
    if (!projectionChanged(lastSavedRef.current, serializeProjection(hiddenItems, sectionOrder))) return
    const sel = selectedVersion
    if (sel && sel.job_id) {
      await autosave.mutateAsync({ versionId: sel.id, hidden: Array.from(hiddenItems), order: sectionOrder })
    } else {
      await saveVersion.mutateAsync()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, token, jobId, hiddenItems, sectionOrder, selectedVersion])

  // Unmount safety net: any exit (back to library, top-nav away, tab route
  // change) with an un-flushed debounce would otherwise drop the user's
  // toggles on the floor. Fire-and-forget the same persist with raw API
  // calls — the component (and its mutation observers) is gone by then.
  const unmountRef = useRef({ enabled, token, jobId, hiddenItems, sectionOrder, selectedVersion })
  unmountRef.current = { enabled, token, jobId, hiddenItems, sectionOrder, selectedVersion }
  useEffect(() => () => {
    const { enabled: en, token: tk, jobId: jid, hiddenItems: hid, sectionOrder: ord, selectedVersion: sel } = unmountRef.current
    if (!en || !tk || !jid) return
    if (!projectionChanged(lastSavedRef.current, serializeProjection(hid, ord))) return
    const hidden = Array.from(hid)
    const persist = sel && sel.job_id
      ? cv.versions.updateHiddenItems(tk, sel.id, hidden, ord)
      : cv.versions.create(tk, jid, hidden, undefined, ord)
    persist
      .then(() => queryClient.invalidateQueries({ queryKey: dataKeys.cvVersions(jid) }))
      // Degradation: the user already left this surface — nothing to render an
      // error into. The projection stays at its last saved state; log for triage.
      .catch(() => console.warn("metric cv.hidden_flush_unmount_failed"))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const clearLastWrite = useCallback(() => setLastWrite(null), [])

  return {
    structured,
    versionsLoading: versionsQuery.isLoading,
    versionsFetching: versionsQuery.isFetching,
    versionsError: versionsQuery.isError,
    refetchVersions: () => { void versionsQuery.refetch() },
    layoutPending: needsLayout && !layoutTimedOut,
    layoutTimedOut: needsLayout && layoutTimedOut,
    layoutWaitedMs: needsLayout && layoutTimedOut ? layoutWaitedMs : 0,
    retryLayout,
    allVersions,
    baselines,
    currentBaseline,
    threadVersions,
    selectedVersionId,
    selectedVersion,
    selectVersion,
    hiddenItems,
    toggleItem,
    setItemsHidden,
    sectionOrder,
    setSectionOrder,
    patchJobCv,
    patchJobCvPending: patchJobCvMut.isPending,
    saveJobCv,
    livePreviewText,
    isDirty,
    canSave,
    lastWrite,
    clearLastWrite,
    autosaving: autosave.isPending || saveVersion.isPending,
    autosaved,
    flushHidden,
    saveVersion,
    editVersion,
    error,
  }
}
