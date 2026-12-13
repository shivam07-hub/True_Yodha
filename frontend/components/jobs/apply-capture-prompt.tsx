"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import type { ApplyCapture } from "./use-apply-capture"
import { POSTING_CLOSED_NOTICE } from "@/lib/jobs/detail-model"

/**
 * Apply Transport (presentation half, web) — renders the capture band off the
 * headless `ApplyCapture.state`. Styled with `--tm-*`; the mobile design system
 * has its own `.mm-*` adapter. Render it near a drawer/card footer.
 *
 * The user, not an outbound click, owns the application truth.
 */
export function ApplyCapturePrompt({
  capture,
  copyJob,
}: {
  capture: ApplyCapture
  /** Optional role/ID context so seekers landing on a careers search page can
   *  copy-paste the job title or Job ID in one click. */
  copyJob?: { jobId: string; jobTitle: string; company?: string | null }
}) {
  const [copied, setCopied] = React.useState<"id" | "title" | null>(null)
  function copyText(kind: "id" | "title", value: string) {
    if (!value || typeof navigator === "undefined" || !navigator.clipboard) return
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(kind)
      setTimeout(() => setCopied(prev => (prev === kind ? null : prev)), 1800)
    }).catch(() => {})
  }
  const showCopyControls = Boolean(copyJob && (copyJob.jobId || copyJob.jobTitle))
  const copyControls = showCopyControls && copyJob ? (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: "auto", flexWrap: "wrap" }}>
      {copyJob.jobTitle && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => copyText("title", copyJob.jobTitle)}
          title={`Copy "${copyJob.jobTitle}"`}
        >
          {copied === "title" ? "✓ Copied title" : "Copy role title"}
        </Button>
      )}
      {copyJob.jobId && !copyJob.jobId.startsWith("ext_") && (
        <Button
          variant="neutral"
          size="sm"
          onClick={() => copyText("id", copyJob.jobId)}
          title={`Copy Job ID ${copyJob.jobId}`}
        >
          {copied === "id" ? "✓ Copied ID" : `Copy ID · ${copyJob.jobId}`}
        </Button>
      )}
    </span>
  ) : null
  if (capture.state === "checking") {
    return (
      <div style={bandStyle} role="status">
        <span style={{ color: "var(--tm-text-muted)" }}>
          Checking whether this listing is still open…
        </span>
      </div>
    )
  }
  if (capture.state === "closed") {
    return (
      <div style={{ ...bandStyle, justifyContent: "space-between" }} role="status">
        <span style={{ color: "var(--tm-danger)", fontWeight: 600 }}>
          {POSTING_CLOSED_NOTICE}
        </span>
        <button type="button" onClick={capture.findSimilar} style={linkStyle}>
          Find live alternatives →
        </button>
      </div>
    )
  }
  if (capture.state === "asking") {
    return (
      <div
        style={{
          display: "flex", alignItems: "center", gap: 10, padding: "10px 24px",
          borderTop: "1px solid var(--tm-border-soft)", background: "var(--tm-int-bg-wash)",
          fontSize: "var(--tm-fs-caption)", flexWrap: "wrap",
        }}
      >
        <span style={{ color: "var(--tm-text)", fontWeight: 600 }}>Did you submit?</span>
        <button type="button" disabled={capture.pending} onClick={() => capture.answer("submitted")} style={pillStyle()}>
          Yes
        </button>
        <button type="button" disabled={capture.pending} onClick={() => capture.answer("not_yet")} style={pillStyle()}>
          Not yet
        </button>
        <button type="button" disabled={capture.pending} onClick={() => capture.answer("couldnt")} style={pillStyle(true)}>
          Couldn&rsquo;t apply
        </button>
        {copyControls}
      </div>
    )
  }
  if (capture.state === "issue") {
    return (
      <div style={bandStyle}>
        <span style={{ color: "var(--tm-text)", fontWeight: 600 }}>What blocked you?</span>
        <button type="button" disabled={capture.pending} onClick={() => capture.reportIssue("link_gone")} style={pillStyle(true)}>Link gone</button>
        <button type="button" disabled={capture.pending} onClick={() => capture.reportIssue("wrong_page")} style={pillStyle(true)}>Wrong page</button>
        <button type="button" disabled={capture.pending} onClick={() => capture.reportIssue("wrong_role")} style={pillStyle(true)}>Wrong role</button>
        <button type="button" disabled={capture.pending} onClick={() => capture.reportIssue("technical")} style={pillStyle(true)}>Technical issue</button>
      </div>
    )
  }
  const message = capture.state === "saved"
    ? "Kept in Saved"
    : capture.state === "submitted"
      ? "Marked applied"
      : capture.state === "reported"
        ? "Thanks — flagged"
        : null
  // Terminal states say what happened and stop. "What next" is the topbar Next
  // chip's one job — it knows the whole pipeline, where this band only knows one
  // job, and it was the affordance already wired on every surface. The inline
  // "Find similar roles" here answered nothing on the CV surfaces, which never
  // passed an onFindSimilar at all.
  if (message) {
    return (
      <div style={bandStyle}>
        <span style={{ color: "var(--tm-text-muted)" }}>{message}</span>
      </div>
    )
  }
  if (capture.state === "error") {
    return (
      <div style={{ ...bandStyle, justifyContent: "space-between" }} role="alert">
        <span style={{ color: "var(--tm-danger)" }}>Couldn&rsquo;t save that update</span>
        <button type="button" disabled={capture.pending} onClick={capture.retry} style={linkStyle}>
          {capture.pending ? "Saving…" : "Retry"}
        </button>
      </div>
    )
  }
  return null
}

const bandStyle: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 10, padding: "10px 24px",
  borderTop: "1px solid var(--tm-border-soft)", background: "var(--tm-int-bg-wash)",
  fontSize: "var(--tm-fs-caption)", flexWrap: "wrap",
}

const linkStyle: React.CSSProperties = {
  background: "none", border: "none", padding: 0, color: "var(--tm-interactive)",
  fontSize: "var(--tm-fs-caption)", fontWeight: 600, cursor: "pointer",
}

function pillStyle(danger = false): React.CSSProperties {
  return {
    padding: "5px 12px", borderRadius: 10,
    border: `1px solid ${danger ? "var(--tm-danger)" : "var(--tm-border-soft)"}`,
    background: "transparent", color: danger ? "var(--tm-danger)" : "var(--tm-text)",
    fontSize: "var(--tm-fs-caption)", cursor: "pointer",
  }
}
