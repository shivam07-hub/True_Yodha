"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { X } from "lucide-react"

import { users, type TitleFilter } from "@/lib/api"
import { dataKeys } from "@/lib/domain-data"
import { useAuth } from "@/lib/hooks/use-auth"
import {
  addPhrase,
  removePhrase,
  type TitleFilterDraft,
  type TitleFilterGroup,
} from "@/lib/target-role/title-filter"
import "./title-filter-chips.css"

const GROUPS: ReadonlyArray<{
  key: TitleFilterGroup
  label: string
  placeholder: string
}> = [
  { key: "positive", label: "Include titles", placeholder: "Add a role phrase (e.g. partner manager)" },
  { key: "negative", label: "Exclude titles", placeholder: "Exclude a role or company phrase" },
  { key: "seniority_boost", label: "Priority level words", placeholder: "Add level word (e.g. senior, director)" },
]

export function TitleFilterChips({ trackId = null }: { trackId?: number | null }) {
  const { token } = useAuth()
  const qc = useQueryClient()
  const [inputs, setInputs] = useState<Record<TitleFilterGroup, string>>({
    positive: "",
    negative: "",
    seniority_boost: "",
  })
  const [localError, setLocalError] = useState<string | null>(null)

  const queryKey = dataKeys.titleFilter(trackId)
  const filterQ = useQuery({
    queryKey,
    queryFn: () => users.getTitleFilter(token!, trackId),
    enabled: !!token,
    staleTime: 60 * 1000,
    refetchInterval: (q) => (q.state.data?.status === "drafting" ? 4000 : false),
  })

  const save = useMutation({
    mutationFn: (draft: TitleFilterDraft) =>
      users.updateTitleFilter(token!, {
        track_id: trackId,
        positive: draft.positive,
        negative: draft.negative,
        seniority_boost: draft.seniority_boost,
      }),
    onSuccess: (updated: TitleFilter) => {
      setLocalError(null)
      qc.setQueryData(queryKey, updated)
    },
    onError: () => {
      setLocalError("Could not save title filter. Try again.")
    },
  })

  const redraft = useMutation({
    mutationFn: () => users.redraftTitleFilter(token!, trackId),
    onSuccess: () => {
      setLocalError(null)
      qc.invalidateQueries({ queryKey })
    },
    onError: () => {
      setLocalError("Could not refresh filter right now.")
    },
  })

  const data = filterQ.data
  if (!token || !data || data.status === "none") {
    return null
  }

  const currentDraft: TitleFilterDraft = {
    positive: data.positive,
    negative: data.negative,
    seniority_boost: data.seniority_boost,
  }
  const busy = save.isPending || redraft.isPending

  function handleAdd(group: TitleFilterGroup) {
    const res = addPhrase(currentDraft, group, inputs[group])
    if (res.error) {
      setLocalError(res.error)
      return
    }
    setInputs((prev) => ({ ...prev, [group]: "" }))
    if (res.changed) {
      save.mutate(res.next)
    }
  }

  function handleRemove(group: TitleFilterGroup, phrase: string) {
    const res = removePhrase(currentDraft, group, phrase)
    if (res.error) {
      setLocalError(res.error)
      return
    }
    if (res.changed) {
      save.mutate(res.next)
    }
  }

  return (
    <div className="tm-tf-root">
      <div className="tm-tf-header">
        <span className="tm-tf-note">
          {data.status === "drafting"
            ? "Drafting title phrases from your direction…"
            : "Job titles Myro scans for your direction."}
        </span>
        <button
          type="button"
          className="tm-tf-redraft"
          disabled={busy}
          onClick={() => redraft.mutate()}
        >
          Reset to Myro draft
        </button>
      </div>

      {GROUPS.map(({ key, label, placeholder }) => {
        const items = currentDraft[key]
        return (
          <div key={key} className="tm-tf-group">
            <span className="tm-tf-label">{label}</span>
            <div className="tm-tf-chips">
              {items.map((phrase) => (
                <span
                  key={phrase}
                  className={`tm-tf-chip ${key === "negative" ? "is-negative" : ""}`}
                >
                  <span className="tm-tf-chip-text">{phrase}</span>
                  <button
                    type="button"
                    className="tm-tf-remove"
                    disabled={busy || (key === "positive" && items.length <= 1)}
                    aria-label={`Remove ${phrase} from ${label}`}
                    onClick={() => handleRemove(key, phrase)}
                  >
                    <X size={12} aria-hidden />
                  </button>
                </span>
              ))}
            </div>
            <div className="tm-tf-add-row">
              <input
                type="text"
                className="tm-tf-input"
                value={inputs[key]}
                aria-label={label}
                placeholder={placeholder}
                disabled={busy}
                onChange={(e) => {
                  setLocalError(null)
                  setInputs((prev) => ({ ...prev, [key]: e.target.value }))
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    handleAdd(key)
                  }
                }}
              />
              <button
                type="button"
                className="tm-tf-add-btn"
                disabled={busy || !inputs[key].trim()}
                onClick={() => handleAdd(key)}
              >
                Add
              </button>
            </div>
          </div>
        )
      })}

      {localError ? <span className="tm-tf-error">{localError}</span> : null}
    </div>
  )
}
