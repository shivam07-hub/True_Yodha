import Link from "next/link"
import { ArrowLeft, ExternalLink, FileUp, Loader2, RefreshCw } from "lucide-react"

import { Button } from "@/components/ui/button"

export type CvRecoveryMode = "preparing" | "stalled"
export type CvRecoveryContext = "library" | "tailor" | "edit" | "export"

interface CvStructuredRecoveryProps {
  mode?: CvRecoveryMode
  context?: CvRecoveryContext
  isRetrying: boolean
  onRetry: () => void
  onReplaceCV?: () => void
  backHref?: string
  backLabel?: string
}

const PREPARING_COPY: Record<CvRecoveryContext, { title: string; body: string }> = {
  tailor: {
    title: "Preparing your CV for this job",
    body: "Myro is formatting your saved CV so you can tailor it for this role. This usually takes a few seconds.",
  },
  edit: {
    title: "Preparing your CV editor",
    body: "Myro is formatting your saved CV so you can edit every section. This usually takes a few seconds.",
  },
  export: {
    title: "Preparing your CV for download",
    body: "Myro is formatting your saved CV so you can download it as a clean PDF. This usually takes a few seconds.",
  },
  library: {
    title: "Preparing your formatted CV",
    body: "Myro is formatting your saved CV into an interactive document view. This usually takes a few seconds.",
  },
}

const STALLED_TITLES: Record<CvRecoveryContext, string> = {
  tailor: "Your CV is taking too long to prepare",
  edit: "Your CV editor isn't ready yet",
  export: "Your CV isn't ready to download yet",
  library: "Your CV review isn't ready yet",
}

export function CvStructuredRecovery({
  mode = "stalled",
  context = "library",
  isRetrying,
  onRetry,
  onReplaceCV,
  backHref,
  backLabel,
}: CvStructuredRecoveryProps) {
  if (mode === "preparing") {
    const copy = PREPARING_COPY[context]
    return (
      <section
        role="status"
        aria-live="polite"
        aria-labelledby="cv-structured-recovery-title"
        className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-[var(--tm-border)] bg-[var(--tm-surface)] px-6 py-10 text-center shadow-sm"
      >
        <Loader2 aria-hidden="true" className="size-6 animate-spin text-[var(--tm-interactive)]" />
        <h2
          id="cv-structured-recovery-title"
          className="mt-4 text-balance text-xl font-semibold text-[var(--tm-text)]"
        >
          {copy.title}
        </h2>
        <p className="mt-2 max-w-md text-pretty text-sm text-[var(--tm-text-muted)]">
          {copy.body}
        </p>
        {onReplaceCV ? (
          <Button variant="outline" size="sm" className="mt-5" onClick={onReplaceCV}>
            <FileUp aria-hidden="true" className="size-4" />
            Upload a fresh CV instead
          </Button>
        ) : null}
        {backHref && backLabel ? (
          <Link
            href={backHref}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--tm-interactive)] underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tm-int-border)]"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            {backLabel}
          </Link>
        ) : null}
      </section>
    )
  }

  return (
    <section
      role="alert"
      aria-labelledby="cv-structured-recovery-title"
      className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-[var(--tm-border)] bg-[var(--tm-surface)] px-6 py-10 text-center shadow-sm"
    >
      <RefreshCw aria-hidden="true" className="size-6 text-[var(--tm-interactive)]" />
      <h2
        id="cv-structured-recovery-title"
        className="mt-4 text-balance text-xl font-semibold text-[var(--tm-text)]"
      >
        {STALLED_TITLES[context]}
      </h2>
      <p className="mt-2 max-w-md text-pretty text-sm text-[var(--tm-text-muted)]">
        {onReplaceCV
          ? "Myro couldn't finish formatting your saved CV automatically. Upload a fresh copy to continue right away, or try loading it again."
          : "Myro couldn't prepare the document view. Your uploaded CV is saved, so try loading it again."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onReplaceCV ? (
          <Button onClick={onReplaceCV}>
            <FileUp aria-hidden="true" className="size-4" />
            Upload fresh CV
          </Button>
        ) : null}
        <Button
          variant={onReplaceCV ? "outline" : "solid"}
          loading={isRetrying}
          onClick={onRetry}
        >
          <RefreshCw aria-hidden="true" className="size-4" />
          {isRetrying ? "Loading the CV" : "Try loading again"}
        </Button>
      </div>
      {backHref && backLabel ? (
        <Link
          href={backHref}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--tm-interactive)] underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tm-int-border)]"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          {backLabel}
        </Link>
      ) : (
        <a
          href="/market"
          target="_blank"
          rel="opener"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--tm-interactive)] underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tm-int-border)]"
        >
          Browse jobs while Myro works
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      )}
    </section>
  )
}

interface CvLayoutStatusBannerProps {
  mode: CvRecoveryMode
  isRetrying: boolean
  onRetry: () => void
  onReplaceCV?: () => void
}

/**
 * Compact banner placed above plain-text CV fallback (`body_text`) so the user
 * immediately understands why they are seeing plain text and has a 1-click door
 * to upload a fresh CV or retry if background formatting stalls.
 */
export function CvLayoutStatusBanner({
  mode,
  isRetrying,
  onRetry,
  onReplaceCV,
}: CvLayoutStatusBannerProps) {
  if (mode === "preparing") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tm-border)] bg-[var(--tm-surface-2)] px-4 py-3 text-sm text-[var(--tm-text)]"
      >
        <div className="flex items-center gap-2.5">
          <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-[var(--tm-interactive)]" />
          <p className="text-pretty">
            Formatting your CV into the interactive editor — your saved text is shown below while this finishes.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tm-border)] bg-[var(--tm-surface)] px-4 py-3 text-sm text-[var(--tm-text)]"
    >
      <p className="max-w-xl text-pretty text-[var(--tm-text-muted)]">
        Myro couldn&apos;t finish formatting this CV automatically, so you&apos;re viewing the saved plain text. Upload a fresh CV to unlock tailoring and section editing, or try again.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onReplaceCV ? (
          <Button size="sm" onClick={onReplaceCV}>
            <FileUp aria-hidden="true" className="size-3.5" />
            Upload fresh CV
          </Button>
        ) : null}
        <Button size="sm" variant="outline" loading={isRetrying} onClick={onRetry}>
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {isRetrying ? "Trying again" : "Try again"}
        </Button>
      </div>
    </div>
  )
}
