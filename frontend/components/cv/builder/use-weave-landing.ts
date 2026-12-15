/**
 * useWeaveLanding — the Accept half of Tailor with Mentor: which card the user
 * is on, and what a Keep/Take writes.
 *
 * The page turns on the click. Each landing is a Google Docs save, so the card
 * advances in `onMutate` and rolls back only if the write actually failed —
 * nobody watches a spinner to see the next role. Landings are queued because
 * each one is a read-modify-write on the same draft row.
 */
"use client"

import { useCallback, useRef, useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { cv as cvApi } from "@/lib/api"
import { firstUndecidedStep, type WeaveStep } from "@/lib/cv/weave-steps"

interface RoleOverridePayload {
  original_indexes?: number[]
  edited_bullets?: Record<number, string>
  kept_dropped?: number[]
}

/** One Keep/Take, as sent. `extras` decides the CV-wide summary / skills line;
 *  an `undo` with no role is that same card stepping back. */
interface Landing {
  accepted: number[]
  decided: number[]
  roleIndex: number | null
  /** "all" is Take all: every card in one write (sent with no action). */
  action: "take" | "keep" | "undo" | "extras" | "all"
  originalPointers: number[]
  editedBullets: Record<number, string>
  keptDropped: number[]
  roleOverrides?: Record<number, RoleOverridePayload>
  acceptSummary: boolean
  acceptSkillsLine: boolean
  editedSummary: string | null
  editedSkillsLine: string | null
  hiddenItems?: string[]
}

/** What the optimistic advance puts back when a landing fails. */
interface Rollback {
  accepted: number[]
  decided: number[]
  extras: boolean
  idx: number
}

export interface WeaveLandingSeed {
  steps: WeaveStep[]
  acceptedRoles: number[]
  decidedRoles: number[]
  extrasDecided: boolean
}

export function useWeaveLanding({
  token, jobId, steps, hiddenItems, onApplied,
}: {
  token: string
  jobId: string
  steps: WeaveStep[]
  hiddenItems?: Set<string>
  onApplied: (versionId: number) => void
}) {
  const [idx, setIdx] = useState(0)
  const [accepted, setAccepted] = useState<number[]>([])
  const [decided, setDecided] = useState<number[]>([])
  const [extrasDecided, setExtrasDecided] = useState(false)
  const [originals, setOriginals] = useState<Set<number>>(() => new Set())
  const [editedByRole, setEditedByRole] = useState<Record<number, Record<number, string>>>({})
  const [keptDroppedByRole, setKeptDroppedByRole] = useState<Record<number, number[]>>({})
  const [editedSummary, setEditedSummary] = useState<string | null>(null)
  const [editedSkillsLine, setEditedSkillsLine] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const apply = useMutation({
    mutationFn: (land: Landing) => {
      const next = queue.current
        .catch(() => {})
        .then(() => cvApi.weave.apply(token, jobId, land.accepted, {
          decidedRoles: land.decided,
          roleIndex: land.roleIndex,
          action: land.action === "all" ? undefined : land.action,
          originalPointers: land.originalPointers,
          editedBullets: land.editedBullets,
          keptDropped: land.keptDropped,
          roleOverrides: land.roleOverrides,
          acceptSummary: land.acceptSummary,
          acceptSkillsLine: land.acceptSkillsLine,
          editedSummary: land.editedSummary,
          editedSkillsLine: land.editedSkillsLine,
          hiddenItems: land.hiddenItems,
        }))
      queue.current = next
      return next
    },
    onMutate: (land: Landing): Rollback => {
      const before: Rollback = { accepted, decided, extras: extrasDecided, idx }
      setError(null)
      setAccepted(land.accepted)
      setDecided(land.decided)
      if (land.action === "extras" || land.action === "all") setExtrasDecided(true)
      if (land.action === "undo" && land.roleIndex === null) setExtrasDecided(false)
      setOriginals(new Set())
      setIdx(i => (
        land.action === "all" ? steps.length
          : land.action === "undo" ? Math.max(0, i - 1) : i + 1
      ))
      return before
    },
    onSuccess: (res, land) => {
      void land
      onApplied(res.version_id)
    },
    onError: (e: Error, _land, before) => {
      if (before) {
        setAccepted(before.accepted)
        setDecided(before.decided)
        setExtrasDecided(before.extras)
        setIdx(before.idx)
      }
      setError(e.message)
    },
  })

  const seed = useCallback((s: WeaveLandingSeed) => {
    setAccepted(s.acceptedRoles)
    setDecided(s.decidedRoles)
    setExtrasDecided(s.extrasDecided)
    setIdx(firstUndecidedStep(s.steps, {
      decidedRoles: s.decidedRoles, extrasDecided: s.extrasDecided,
    }))
  }, [])

  const reset = useCallback(() => {
    setAccepted([]); setDecided([]); setExtrasDecided(false)
    setIdx(0); setOriginals(new Set()); setError(null)
    setEditedByRole({}); setKeptDroppedByRole({})
    setEditedSummary(null); setEditedSkillsLine(null)
  }, [])

  const toggleOriginal = useCallback((i: number) => {
    setOriginals(prev => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }, [])

  const editBullet = useCallback((roleIndex: number, bulletIdx: number, text: string | null) => {
    setEditedByRole(prev => {
      const roleEdits = { ...(prev[roleIndex] ?? {}) }
      if (text == null || !text.trim()) delete roleEdits[bulletIdx]
      else roleEdits[bulletIdx] = text.trim()
      return { ...prev, [roleIndex]: roleEdits }
    })
  }, [])

  const toggleKeepDropped = useCallback((roleIndex: number, droppedIdx: number) => {
    setKeptDroppedByRole(prev => {
      const current = new Set(prev[roleIndex] ?? [])
      if (current.has(droppedIdx)) current.delete(droppedIdx)
      else current.add(droppedIdx)
      return { ...prev, [roleIndex]: Array.from(current).sort((a, b) => a - b) }
    })
  }, [])

  const serializedHidden = hiddenItems ? Array.from(hiddenItems) : undefined

  function decide(action: "take" | "keep") {
    const step = steps[idx]
    if (!step) return
    if (step.kind === "extras") {
      apply.mutate({
        accepted, decided, roleIndex: null, action: "extras",
        originalPointers: [], editedBullets: {}, keptDropped: [],
        acceptSummary: action === "take" && Boolean(step.summary),
        acceptSkillsLine: action === "take" && Boolean(step.skillsLine),
        editedSummary: action === "take" ? editedSummary : null,
        editedSkillsLine: action === "take" ? editedSkillsLine : null,
        hiddenItems: serializedHidden,
      })
      return
    }
    const at = step.role.role_index
    apply.mutate({
      accepted: action === "take"
        ? [...accepted.filter(i => i !== at), at]
        : accepted.filter(i => i !== at),
      decided: [...decided.filter(i => i !== at), at],
      roleIndex: at,
      action,
      originalPointers: action === "take" ? Array.from(originals) : [],
      editedBullets: action === "take" ? (editedByRole[at] ?? {}) : {},
      keptDropped: action === "take" ? (keptDroppedByRole[at] ?? []) : [],
      acceptSummary: false,
      acceptSkillsLine: false,
      editedSummary: null,
      editedSkillsLine: null,
      hiddenItems: serializedHidden,
    })
  }

  /** Take all: every changed role and the CV-wide lines, one write. Preserves
   *  any inline edits or rescued lines the user already made on visible cards. */
  function takeAll() {
    const roles = steps.flatMap(s => (s.kind === "role" ? [s.role.role_index] : []))
    const extras = steps.find(s => s.kind === "extras")
    const currentStep = steps[idx]
    const roleOverrides: Record<number, RoleOverridePayload> = {}
    for (const ri of roles) {
      const edits = editedByRole[ri]
      const kept = keptDroppedByRole[ri]
      const orig = currentStep?.kind === "role" && currentStep.role.role_index === ri
        ? Array.from(originals)
        : []
      if ((edits && Object.keys(edits).length > 0) || (kept && kept.length > 0) || orig.length > 0) {
        roleOverrides[ri] = {
          original_indexes: orig,
          edited_bullets: edits ?? {},
          kept_dropped: kept ?? [],
        }
      }
    }
    apply.mutate({
      accepted: roles,
      decided: roles,
      roleIndex: null,
      action: "all",
      originalPointers: [],
      editedBullets: {},
      keptDropped: [],
      roleOverrides: Object.keys(roleOverrides).length > 0 ? roleOverrides : undefined,
      acceptSummary: extras?.kind === "extras" && Boolean(extras.summary),
      acceptSkillsLine: extras?.kind === "extras" && Boolean(extras.skillsLine),
      editedSummary,
      editedSkillsLine,
      hiddenItems: serializedHidden,
    })
  }

  function undoLast() {
    const prev = steps[idx - 1]
    if (!prev) return
    if (prev.kind === "extras") {
      apply.mutate({
        accepted, decided, roleIndex: null, action: "undo",
        originalPointers: [], editedBullets: {}, keptDropped: [],
        acceptSummary: false, acceptSkillsLine: false,
        editedSummary: null, editedSkillsLine: null,
        hiddenItems: serializedHidden,
      })
      return
    }
    apply.mutate({
      accepted: accepted.filter(i => i !== prev.role.role_index),
      decided: decided.filter(i => i !== prev.role.role_index),
      roleIndex: prev.role.role_index,
      action: "undo",
      originalPointers: [],
      editedBullets: {},
      keptDropped: [],
      acceptSummary: false,
      acceptSkillsLine: false,
      editedSummary: null,
      editedSkillsLine: null,
      hiddenItems: serializedHidden,
    })
  }

  return {
    idx,
    originals,
    editedByRole,
    keptDroppedByRole,
    editedSummary,
    editedSkillsLine,
    setEditedSummary,
    setEditedSkillsLine,
    editBullet,
    toggleKeepDropped,
    error,
    saving: apply.isPending,
    toggleOriginal,
    decide,
    takeAll,
    undoLast,
    seed,
    reset,
  }
}
