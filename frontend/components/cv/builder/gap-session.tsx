/**
 * GapSession — Tailor Order Gaps step. Remaining missing/partial JD rows,
 * inserted on a host bullet. A Skills-map row opens just that card, or Mentor
 * when the CV has no line to rewrite for it.
 *
 * A gap is one of three things and gets the one honest move:
 *   • latent  — you did it, your words don't show it → surface it on its bullet
 *   • shallow — JD wants L4, your CV shows L2 → surface ONE notch (if you can
 *               evidence it), earn the rest in practice
 *   • absent  — you've never done it → practice, never fabricate
 * Plus the flywheel: once practice proves a level the CV doesn't show yet, the
 * session offers to claim it.
 *
 * Stateless + free: surfacing reuses cv.rewriteBullet (propose) → cv.rewriteApply
 * (write a new baseline; SE1–SE17). The no-fabrication guard governs every
 * rewrite — Mentor surfaces what's true, it never invents.
 */
"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  cv as cvApi,
  users as usersApi,
  type BelowLevelCard,
  type GapPlanResponse,
  type HostBulletCard,
  type UpgradeOffer,
} from "@/lib/api"
import { useStreamingText, type StreamEvent } from "@/lib/hooks/use-streaming-text"
import { Button } from "@/components/ui/button"
import { Icon } from "./icons"
import { MyroMark } from "@/components/myro-mark"
import { gapCardMatches } from "@/lib/cv/gap-focus"
import { prepHref } from "@/lib/prep-href"
import type { AsksProved } from "./match-score"

/** One line a surfacing rewrote: the CV bullet before, and Mentor's version. */
export interface SurfacedLine {
  oldText: string
  newText: string
}

interface GapSessionProps {
  token: string
  jobId: string
  /** The job's asks this CV proves, owned by the playground; climbs as
   *  surfacings land. Null until coverage lands: no meter then. */
  proof: AsksProved | null
  /** Called after each accepted surfacing so the parent refetches the count. */
  /** The surfaced line, so the caller can put it on the paper the user is
   *  looking at — a surfacing writes the master, and on a job the paper is
   *  that job's draft. */
  onApplied: (surfaced?: SurfacedLine) => void
  onClose: () => void
  /** Skills-map row: close this requirement only. Header landing walks the deck. */
  focusRequirement?: string | null
  /** null while the versions read is out. True when this job has no document yet. */
  firstLanding: boolean | null
  /** Nothing on the CV to rewrite: a first landing with an empty deck, or a
   *  clicked row with no card. Opens the weave offer. */
  onNothingToWalk?: () => void
  /** A plan already in hand. Omitted, the session reads it. */
  plan?: GapPlanResponse
  /** Climb floor (asks proved). Omitted, the count at the first read. */
  startProved?: number
  /** Accepts already counted. The live session starts at 0 and counts from Accept. */
  accepted?: number
}

type DeckCard =
  | ({ kind: "latent" } & HostBulletCard)
  | ({ kind: "shallow" } & BelowLevelCard)

type CardPhase = "intro" | "asking" | "proposing" | "diff" | "resolved" | "error"

/** The skill's row in this job's room — or, if the job has no room, the
 *  target-role room's (ONE_PREP P7). */
function forgeHref(skill: string, jobId: string): string {
  return prepHref({ jobId, skill })
}

// Cards walked in one sitting before the checkpoint offers to continue. Mirrors
// the backend's gap-priority top-N; the deck is already ordered by it.
const SESSION_BATCH = 5
// A first landing walks a short deck. Latent cards lead; the rest wait.
const FIRST_LANDING_CARDS = 3

export function GapSession({
  token, jobId, proof, onApplied, onClose, focusRequirement = null,
  firstLanding, onNothingToWalk, plan: givenPlan, startProved: givenStart, accepted = 0,
}: GapSessionProps) {
  const [plan, setPlan] = useState<GapPlanResponse | null>(givenPlan ?? null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [idx, setIdx] = useState<number | null>(null)
  // Per-deck outcome so the bar shows surfaced work (loud) vs skipped (faint) —
  // a "done" tick used to conflate both, so accepted work read as walked-past.
  const [outcomes, setOutcomes] = useState<Record<number, "surfaced" | "skipped">>(() => {
    const seed: Record<number, "surfaced" | "skipped"> = {}
    for (let i = 0; i < accepted; i += 1) seed[i] = "surfaced"
    return seed
  })
  // Asks proved when the session opened — the floor the header climbs from. A
  // caller can name the floor when the count is already the later number.
  const [startProved, setStartProved] = useState<number | null>(givenStart ?? proof?.proved ?? null)
  useEffect(() => {
    if (startProved == null && proof) setStartProved(proof.proved)
  }, [proof, startProved])
  const [revealed, setRevealed] = useState(SESSION_BATCH)
  // Latched at the first settled read. An Accept creates the job document
  // mid-session; that must not grow this sitting's deck.
  const openedFirst = useRef<boolean | null>(null)
  if (openedFirst.current === null && firstLanding !== null) openedFirst.current = firstLanding
  const isFirst = openedFirst.current
  const handed = useRef(false)
  const surfaced = useMemo(
    () => Object.values(outcomes).filter(o => o === "surfaced").length,
    [outcomes],
  )

  const load = useCallback(async () => {
    setLoadErr(null)
    try {
      setPlan(await cvApi.gapPlan(token, jobId))
    } catch {
      setLoadErr("Couldn't read your gaps. Try again.")
    }
  }, [token, jobId])

  useEffect(() => {
    if (givenPlan) return
    void load()
  }, [load, givenPlan])

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Walkable deck = latent host-bullet cards + shallow cards that have a located
  // host (so they can offer the surface). Everything else routes to practice in
  // the closing panel. Ordered by the backend's gap-priority `order`.
  // A first landing slices it to three, latent first.
  const deck = useMemo<DeckCard[]>(() => {
    if (!plan) return []
    const latent: DeckCard[] = plan.host_bullet_cards.map(c => ({ kind: "latent", ...c }))
    const shallow: DeckCard[] = plan.below_level_cards
      .filter(c => c.host)
      .map(c => ({ kind: "shallow", ...c }))
    const ordered = [...latent, ...shallow].sort((a, b) => a.order - b.order)
    // A focused skill stays on the full deck so the row the person opened is still there.
    if (isFirst !== true || focusRequirement) return ordered
    return [
      ...ordered.filter(c => c.kind === "latent"),
      ...ordered.filter(c => c.kind === "shallow"),
    ].slice(0, FIRST_LANDING_CARDS)
  }, [plan, isFirst, focusRequirement])

  // Reached only at the end of an unfocused walk: a clicked row either opens
  // its CV card or hands off to Mentor, so practice never comes before the CV.
  const practiceSkills = useMemo(() => {
    if (!plan) return []
    const below = plan.below_level_cards.filter(c => !c.host)
    return [...plan.absent_skills.map(a => ({
      skill: a.skill, display_name: a.display_name, is_primary: a.is_primary,
      reason: "absent" as const, ladder: a.ladder_max_level,
    })), ...below.map(b => ({
      skill: b.skill, display_name: b.display_name, is_primary: b.is_primary,
      reason: "shallow" as const, ladder: b.ladder_max_level,
    }))]
  }, [plan])

  const deckMatch = useMemo(() => {
    if (!focusRequirement) return -1
    return deck.findIndex(c => gapCardMatches(
      focusRequirement,
      c.kind === "latent"
        ? c.skills.flatMap(s => [s.display_name, s.skill])
        : [c.display_name, c.skill],
    ))
  }, [deck, focusRequirement])
  const startIdx = deckMatch >= 0 ? deckMatch : 0
  const focusOnly = deckMatch >= 0
  const pos = idx ?? startIdx
  // The meter stays down until a later visit, or until an Accept moves it.
  const showMeter = (isFirst === false || surfaced > 0) && proof != null && startProved != null

  if (loadErr) {
    return (
      <Backdrop onClose={onClose}>
        <div className="cvb-modal cvb-gs-modal">
          <Header proof={proof} startProved={startProved} plan={null} onClose={onClose} showMeter={showMeter} />
          <div className="cvb-gs-body">
            <p className="cvb-rs-error" role="alert">{loadErr}</p>
            <div className="cvb-gs-foot">
              <Button variant="neutral" size="sm" onClick={onClose}>Close</Button>
              <Button size="sm" onClick={() => void load()}>Try again</Button>
            </div>
          </div>
        </div>
      </Backdrop>
    )
  }

  if (!plan || isFirst === null) {
    return (
      <Backdrop onClose={onClose}>
        <div className="cvb-modal cvb-gs-modal">
          <Header proof={proof} startProved={startProved} plan={null} onClose={onClose} showMeter={showMeter} />
          <div className="cvb-gs-body"><div className="cvb-rw-status" role="status">Reading your gaps…</div></div>
        </div>
      </Backdrop>
    )
  }

  // Nothing to accept on a first landing. The weave offer is the next door;
  // the closing panel would be a dead end. Once, and not during this render's
  // parent update.
  // A clicked Skills-map row with no CV line to rewrite goes there too: Mentor
  // asks what you did and writes it onto the CV. The CV comes before practice —
  // practice stays at the end of the walk and in the Prep room.
  // With no door to hand to (a finished weave), a focused row walks the deck.
  const handingOff = onNothingToWalk != null &&
    ((isFirst && deck.length === 0) || (focusRequirement != null && deckMatch < 0))
  if (handingOff && !handed.current) {
    handed.current = true
    queueMicrotask(() => onNothingToWalk())
  }
  if (handingOff) return null

  // Pagination: walk the deck in SESSION_BATCH chunks. At a batch boundary with
  // more cards left, the checkpoint lets the user keep going or wrap up early.
  const walkedAll = pos >= deck.length
  const atCheckpoint = !focusOnly && !walkedAll && pos >= revealed
  const onDeck = !walkedAll && !atCheckpoint
  const card = onDeck ? deck[pos] : null
  const ticks = Math.min(revealed, deck.length)

  function advance() {
    if (focusOnly) { onClose(); return }
    setIdx(pos + 1)
  }
  function skip() { setOutcomes(o => ({ ...o, [pos]: "skipped" })); advance() }
  function onResolved(surfaced: SurfacedLine) {
    setOutcomes(o => ({ ...o, [pos]: "surfaced" }))
    onApplied(surfaced)
    advance()
  }
  function continueBatch() { setRevealed(r => r + SESSION_BATCH) }
  function wrapUp() { setIdx(deck.length) }

  return (
    <Backdrop onClose={onClose}>
      <div className="cvb-modal cvb-gs-modal" onClick={e => e.stopPropagation()}>
        <Header proof={proof} startProved={startProved} plan={plan} onClose={onClose} showMeter={showMeter} />

        {!focusOnly && deck.length > 1 && (
          <div className="cvb-gs-progress" aria-hidden>
            {Array.from({ length: ticks }, (_, i) => {
              const o = outcomes[i]
              const cls = o === "surfaced" ? "surfaced" : o === "skipped" ? "skipped" : i === pos ? "active" : ""
              return <span key={i} className={`cvb-gs-tick${cls ? ` ${cls}` : ""}`} />
            })}
            {deck.length > revealed && <span className="cvb-gs-tick-more">+{deck.length - revealed}</span>}
          </div>
        )}

        {surfaced > 0 && (
          <div className="cvb-gs-livetally" role="status">
            <Icon name="check" size={12} stroke={3}/> {surfaced} surfaced
          </div>
        )}

        <div className="cvb-gs-body">
          {card?.kind === "latent" && (
            <SurfaceCard
              key={`latent-${pos}`} token={token} jobId={jobId} card={card}
              onResolved={onResolved} onSkip={skip}
            />
          )}
          {card?.kind === "shallow" && (
            <ShallowCard
              key={`shallow-${pos}`} token={token} jobId={jobId} card={card}
              onResolved={onResolved} onSkip={skip}
            />
          )}
          {atCheckpoint && (
            <Checkpoint
              resolved={surfaced}
              remaining={deck.length - pos}
              onContinue={continueBatch}
              onWrap={wrapUp}
            />
          )}
          {walkedAll && (
            <ClosingPanel
              token={token}
              jobId={jobId}
              resolved={surfaced}
              startProved={startProved}
              proof={proof}
              practiceSkills={practiceSkills}
              upgrades={plan.upgrade_offers}
              unmatched={focusRequirement != null && deckMatch < 0}
              onApplied={onApplied}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </Backdrop>
  )
}

// ── Header: the live match number is the climbing anchor ─────────────────────

function Header({ proof, startProved, plan, onClose, showMeter }: {
  proof: AsksProved | null
  startProved: number | null
  plan: GapPlanResponse | null
  onClose: () => void
  showMeter: boolean
}) {
  return (
    <div className="cvb-modal-head cvb-gs-head">
      <div className="cvb-gs-title">
        <div className="cvb-gs-eyebrow"><MyroMark size={12}/> Tailor with Mentor</div>
        {plan && <div className="cvb-gs-sub">{plan.company ?? "This role"} · {plan.job_title}</div>}
      </div>
      {showMeter && proof && startProved != null && <LiveMeter proof={proof} startProved={startProved} />}
      <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
        <Icon name="x" size={16}/>
      </Button>
    </div>
  )
}

// The asks-proved count is the climbing anchor — it counts up + pulses when an
// accepted surfacing lands, and shows the gain since the session opened so the
// payoff accumulates in view instead of jumping silently on a late refetch.
function LiveMeter({ proof, startProved }: { proof: AsksProved; startProved: number }) {
  const proved = proof.proved
  const [display, setDisplay] = useState(proved)
  const [bumped, setBumped] = useState(false)
  const prev = useRef(proved)

  useEffect(() => {
    const from = prev.current
    const to = proved
    prev.current = to
    if (from === to) { setDisplay(to); return }

    let bumpTimer: ReturnType<typeof setTimeout> | undefined
    if (to > from) {
      setBumped(true)
      bumpTimer = setTimeout(() => setBumped(false), 600)
    }

    let raf = 0
    let startTs: number | null = null
    const dur = 500
    const step = (ts: number) => {
      if (startTs === null) startTs = ts
      const p = Math.min(1, (ts - startTs) / dur)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(Math.round(from + (to - from) * eased))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); if (bumpTimer) clearTimeout(bumpTimer) }
  }, [proved])

  const gain = proved - startProved
  return (
    <div className={`cvb-gs-meter${bumped ? " bumped" : ""}`} aria-label={`${proved} of ${proof.total} asks proved`}>
      <span className="cvb-gs-meter-num tabnum">{display}<span>/{proof.total}</span></span>
      <span className="cvb-gs-meter-cap">
        asks proved{gain > 0 && <span className="cvb-gs-meter-gain"> ↑ {gain}</span>}
      </span>
    </div>
  )
}

// ── Latent: surface a hidden skill onto its host bullet ──────────────────────

function SurfaceCard({ token, jobId, card, onResolved, onSkip }: {
  token: string; jobId: string; card: HostBulletCard; onResolved: (surfaced: SurfacedLine) => void; onSkip: () => void
}) {
  const keywords = card.skills.map(s => s.display_name)
  // Surfacing names a term the line already implies — the minimal weave edit, not a
  // reframe (a reframe drops the user's numbers and the guard rejects every draft).
  const { phase, proposed, setProposed, rationale, version, reworking, streaming, applying, propose, refine, accept, reset, errMsg } =
    useRewrite(token, jobId, card.bullet_text, keywords, card, "weave")

  return (
    <article className="cvb-gs-card">
      <div className="cvb-gs-card-eyebrow surface">Surface a hidden skill</div>
      <h3 className="cvb-gs-card-h">
        This role looks for {keywords.map((k, i) => (
          <span key={k}><strong>{k}</strong>{i < keywords.length - 1 ? ", " : ""}</span>
        ))}.
      </h3>
      <p className="cvb-gs-card-lede">You may already show this here — let&apos;s make it unmistakable.</p>
      {phase !== "diff" && <pre className="cvb-gs-bullet">{card.bullet_text}</pre>}

      {phase === "intro" && (
        <div className="cvb-gs-actions">
          <Button variant="ghost" size="sm" onClick={onSkip}>Not really</Button>
          <Button size="sm" onClick={() => void propose()}>
            <Icon name="check" size={12} stroke={3}/> Yes, I did this
          </Button>
        </div>
      )}

      <RewriteBody
        phase={phase} proposed={proposed} onProposedChange={setProposed} rationale={rationale}
        version={version} reworking={reworking} streaming={streaming} applying={applying} errMsg={errMsg}
        before={card.bullet_text}
        onAccept={() => void accept(onResolved)} onDiscard={reset} onRetry={() => void propose()} onSkip={onSkip}
        onRefine={note => void refine(note)}
      />
    </article>
  )
}

// ── Shallow: surface one notch + earn the rest in practice ───────────────────

function ShallowCard({ token, jobId, card, onResolved, onSkip }: {
  token: string; jobId: string; card: BelowLevelCard; onResolved: (surfaced: SurfacedLine) => void; onSkip: () => void
}) {
  const [anecdote, setAnecdote] = useState("")
  const anecRef = useRef<HTMLTextAreaElement>(null)
  const autoGrow = (el: HTMLTextAreaElement | null) => {
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }
  const host = card.host!
  const { phase, proposed, setProposed, rationale, version, reworking, streaming, applying, propose, refine, accept, reset, errMsg } =
    useRewrite(token, jobId, host.bullet_text, [card.display_name], host)

  return (
    <article className="cvb-gs-card">
      <div className="cvb-gs-card-eyebrow deepen">Deepen a skill</div>
      <h3 className="cvb-gs-card-h">
        This role wants <strong>L{card.required_level} {card.display_name}</strong>. Your CV shows <strong>L{card.current_level}</strong>.
      </h3>
      <p className="cvb-gs-card-lede">
        Surface what you&apos;ve really done up to <strong>L{card.surface_to}</strong> — then prove the rest in practice.
      </p>
      {phase !== "diff" && <pre className="cvb-gs-bullet">{host.bullet_text}</pre>}

      {phase === "intro" && (
        <div className="cvb-gs-ask">
          <label className="cvb-gs-ask-q" htmlFor={`anec-${card.skill}`}>
            What&apos;s the most advanced {card.display_name} thing you actually did here?
          </label>
          <textarea
            id={`anec-${card.skill}`}
            ref={anecRef}
            rows={1}
            className="cvb-rw-input cvb-rw-area"
            value={anecdote}
            onChange={e => { setAnecdote(e.target.value); autoGrow(e.target) }}
            placeholder={`e.g. owned the ${card.display_name.toLowerCase()} for a 4-person team`}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && anecdote.trim()) { e.preventDefault(); void propose(anecdote.trim()) }
            }}
          />
          <div className="cvb-gs-actions">
            {card.ladder_max_level > 0 && (
              <Button variant="neutral" size="sm" render={<Link href={forgeHref(card.skill, jobId)} target="_blank" rel="noopener noreferrer" />}>
                Earn L{card.required_level} in practice
              </Button>
            )}
            <Button
              size="sm"
              disabled={!anecdote.trim()} onClick={() => void propose(anecdote.trim())}
            >
              Surface to L{card.surface_to}
            </Button>
          </div>
          <div className="cvb-gs-nofab">Myro surfaces what&apos;s true — it never inflates your level.</div>
          <button type="button" className="cvb-rw-skip" onClick={onSkip}>Skip this gap</button>
        </div>
      )}

      <RewriteBody
        phase={phase} proposed={proposed} onProposedChange={setProposed} rationale={rationale}
        version={version} reworking={reworking} streaming={streaming} applying={applying} errMsg={errMsg}
        before={host.bullet_text}
        onAccept={() => void accept(onResolved)} onDiscard={reset} onRetry={() => void propose(anecdote.trim())} onSkip={onSkip}
        onRefine={note => void refine(note)}
      />
    </article>
  )
}

// ── Shared rewrite hook (propose via rewriteBullet, accept via rewriteApply) ──

function useRewrite(
  token: string,
  /** The job whose CV this line is on: the rewrite counts on that job's pass. */
  jobId: string,
  bullet: string,
  keywords: string[],
  host: { section: string; item_index: number; bullet_index: number },
  intent?: "weave",
) {
  const [phase, setPhase] = useState<CardPhase>("intro")
  const [proposed, setProposed] = useState("")
  const [rationale, setRationale] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  // Draft lineage: v1 = Mentor's first draft, bumped per accepted refine.
  const [version, setVersion] = useState(0)
  const [reworking, setReworking] = useState(false)

  // ADR-0009: the rewrite STREAMS — Mentor types the surfaced bullet instead of
  // showing a dead "surfacing…" spinner. A first draft (propose) live-binds the
  // stream into `proposed` so the diff view types it; a refine swaps on done so
  // the standing draft stays put while Mentor reworks it.
  const stream = useStreamingText()
  const [streaming, setStreaming] = useState(false)
  const modeRef = useRef<"propose" | "refine">("propose")
  const retriedNoFabRef = useRef(false)
  const lastBodyRef = useRef<Record<string, unknown>>({})

  // Live-bind the first-draft stream into the diff as it types (propose only).
  useEffect(() => {
    if (streaming && modeRef.current === "propose" && stream.text) {
      setProposed(stream.text)
      setPhase(p => (p === "proposing" ? "diff" : p))
    }
  }, [streaming, stream.text])

  function startStream(body: Record<string, unknown>, mode: "propose" | "refine") {
    const sent = { ...body, job_id: jobId }
    modeRef.current = mode
    lastBodyRef.current = sent
    setStreaming(true); setErrMsg(null)
    stream.start(cvApi.rewriteBulletStreamPath, token, onStreamDone, sent)
  }

  function onStreamDone(ev: StreamEvent) {
    if (ev.type === "error") {
      setStreaming(false)
      setErrMsg((ev.message as string) ?? "Mentor is unavailable. Try again.")
      // A refine failure keeps the standing draft in view; a first-draft failure
      // has nothing to show, so surface the error card.
      setPhase(modeRef.current === "propose" ? "error" : "diff")
      return
    }
    if (ev.mode === "question" && !retriedNoFabRef.current) {
      // The no-fab metric question — fold the keyword in qualitatively instead of
      // forcing a number; the session already asked for the user's anecdote.
      retriedNoFabRef.current = true
      startStream({ ...lastBodyRef.current, metric: undefined, allow_no_metric: true }, modeRef.current)
      return
    }
    setStreaming(false)
    setProposed((ev.rewritten_text as string) ?? "")
    setRationale((ev.rationale as string) ?? null)
    setVersion(v => (modeRef.current === "propose" ? 1 : v + 1))
    setPhase("diff")
  }

  const propose = useCallback((metric?: string) => {
    retriedNoFabRef.current = false
    setReworking(false); setProposed(""); setPhase("proposing")
    startStream({ bullet, missing_keywords: keywords, metric, allow_no_metric: !!metric, intent }, "propose")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, bullet, keywords, intent])

  const accept = useCallback(async (done: (surfaced: SurfacedLine) => void) => {
    if (!proposed.trim()) return
    setApplying(true); setErrMsg(null)
    try {
      const newText = proposed.trim()
      await cvApi.rewriteApply(token, {
        old_text: bullet, new_text: newText,
        section_hint: host.section, item_index: host.item_index, bullet_index: host.bullet_index,
      })
      setPhase("resolved")
      done({ oldText: bullet, newText })
    } catch {
      setErrMsg("Couldn't save this change. Try again.")
      setApplying(false)
    }
  }, [token, bullet, proposed, host])

  // Iterate on the *current* proposal instead of starting over: Myro's last
  // draft becomes the base, the user's note is the context it missed. The draft
  // stays on screen (phase holds at "diff") while Mentor reworks it in place, so
  // a refine reads as building on top — not a fresh start. Failure keeps the
  // standing draft in view.
  const refine = useCallback((note: string) => {
    const base = proposed.trim()
    if (!base || !note.trim()) return
    retriedNoFabRef.current = false
    setReworking(true)
    // Streams under the hood but holds the standing draft (no live-bind on
    // refine) until the reworked version lands on `done`.
    startStream({ bullet: base, missing_keywords: keywords, metric: note.trim(), allow_no_metric: true }, "refine")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, proposed, keywords])

  // refine ends on done/error inside onStreamDone; clear the reworking flag there.
  useEffect(() => {
    if (!streaming) setReworking(false)
  }, [streaming])

  const reset = useCallback(() => {
    stream.reset()
    setStreaming(false)
    setPhase("intro"); setProposed(""); setRationale(null)
    setVersion(0); setReworking(false); setErrMsg(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { phase, proposed, setProposed, rationale, version, reworking, streaming, applying, propose, refine, accept, reset, errMsg }
}

// ── Shared rewrite UI (status / diff / error), reusing cvb-rw-* vocabulary ────

export function RewriteBody({ phase, proposed, onProposedChange, rationale, version, reworking, streaming, applying, errMsg, before, onAccept, onDiscard, onRetry, onSkip, onRefine }: {
  phase: CardPhase; proposed: string; onProposedChange: (v: string) => void
  rationale: string | null
  version: number; reworking: boolean; streaming: boolean
  applying: boolean; errMsg: string | null; before: string
  onAccept: () => void; onDiscard: () => void; onRetry: () => void
  // A failed draft keeps the original line; Skip moves on with it instead of
  // leaving "Try again" as the only way out.
  onSkip: () => void
  onRefine: (note: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState("")

  function submitRefine() {
    if (!note.trim()) return
    onRefine(note.trim())
    setNote("")
  }

  if (phase === "proposing") return <div className="cvb-rw-status" role="status">Surfacing it…</div>
  if (phase === "resolved") return <div className="cvb-gs-resolved" role="status"><Icon name="check" size={14} stroke={3}/> Surfaced</div>
  if (phase === "error") {
    return (
      <div className="cvb-rw-error" role="alert">
        <span>{errMsg}</span>
        <button type="button" className="cvb-rw-skip" onClick={onRetry}>Try again</button>
        <button type="button" className="cvb-rw-skip" onClick={onSkip}>Skip</button>
      </div>
    )
  }
  if (phase === "diff") {
    const busy = applying || reworking || streaming
    return (
      <div className={`cvb-rw-diff${reworking ? " reworking" : ""}`} aria-busy={reworking || streaming}>
        <div className="cvb-rw-diff-tag">before</div>
        <div className="cvb-rw-diff-old">{before}</div>
        <div className="cvb-rw-diff-afterhead">
          <span className="cvb-rw-diff-tag">
            Mentor&apos;s draft{version > 1 ? ` · v${version}` : ""}
          </span>
          {reworking ? (
            <span className="cvb-rw-reworking" role="status"><Icon name="history" size={11}/> reworking…</span>
          ) : streaming ? null : (
            <button
              type="button" className="cvb-rw-edit"
              onClick={() => setEditing(e => !e)}
              aria-label={editing ? "Done editing" : "Edit this draft"}
              title={editing ? "Done editing" : "Edit"}
            >
              <Icon name={editing ? "check" : "edit"} size={12}/>
            </button>
          )}
        </div>
        {editing && !reworking && !streaming ? (
          <textarea
            className="cvb-rw-input cvb-rw-diff-edit"
            value={proposed}
            onChange={e => onProposedChange(e.target.value)}
            rows={3}
            autoFocus
          />
        ) : (
          <div className="cvb-rw-diff-new">
            {proposed}
            {streaming && <span className="cvb-rw-caret" aria-hidden>▍</span>}
          </div>
        )}
        {rationale && <div className="cvb-rw-rationale">{rationale}</div>}

        <div className="cvb-rw-refine">
          <label className="cvb-rw-refine-q" htmlFor="rw-refine">Not quite? Tell Myro what it missed — it&apos;ll build on this version.</label>
          <div className="cvb-rw-refine-row">
            <input
              id="rw-refine"
              className="cvb-rw-input"
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="e.g. it was cross-border, ₹2Cr budget, I owned the strategy"
              disabled={busy}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); submitRefine() } }}
            />
            <Button variant="ghost" size="sm" disabled={busy || !note.trim()} onClick={submitRefine}>
              <Icon name="edit" size={12}/> Refine
            </Button>
          </div>
          {errMsg && <div className="cvb-rw-refine-err" role="alert">{errMsg}</div>}
        </div>

        <div className="cvb-rw-actions">
          <Button variant="dismiss" size="sm" onClick={onDiscard} disabled={busy}>Discard</Button>
          <Button size="sm" disabled={busy || !proposed.trim()} onClick={onAccept}>
            <Icon name="check" size={12}/> {applying ? "Saving…" : "Accept"}
          </Button>
        </div>
      </div>
    )
  }
  return null
}

// ── Batch checkpoint: keep going through more gaps, or wrap up here ───────────

function Checkpoint({ resolved, remaining, onContinue, onWrap }: {
  resolved: number; remaining: number; onContinue: () => void; onWrap: () => void
}) {
  return (
    <div className="cvb-gs-checkpoint">
      <div className="cvb-gs-checkpoint-h">
        <Icon name="check" size={14} stroke={3}/>
        {resolved > 0
          ? `Surfaced ${resolved} skill${resolved === 1 ? "" : "s"} so far.`
          : "Paused here."}
      </div>
      <p className="cvb-gs-checkpoint-lede">
        {remaining} more {remaining === 1 ? "gap is" : "gaps are"} ready when you are.
        Keep going, or wrap up and review what you&apos;ve surfaced.
      </p>
      <div className="cvb-gs-actions">
        <Button variant="ghost" size="sm" onClick={onWrap}>Wrap up</Button>
        <Button size="sm" onClick={onContinue}>
          <Icon name="arrow-right" size={12}/> Keep going · {Math.min(SESSION_BATCH, remaining)} more
        </Button>
      </div>
    </div>
  )
}

// ── Flywheel upgrade: claim a practice-proven level onto its host bullet ──────

function UpgradeRow({ token, jobId, upgrade, onApplied }: {
  token: string; jobId: string; upgrade: UpgradeOffer; onApplied: (surfaced?: SurfacedLine) => void
}) {
  const host = upgrade.host
  const meta = (
    <>L{upgrade.from_level} → <strong>L{upgrade.to_level}</strong> proven</>
  )

  // No CV evidence to surface onto yet — the proof lives in practice. Route there
  // only if there is a ladder to route to; otherwise state it and stop.
  if (!host) {
    if (upgrade.ladder_max_level === 0) {
      return (
        <div className="cvb-gs-row proven">
          <span className="cvb-gs-row-name">{upgrade.display_name}</span>
          <span className="cvb-gs-row-meta">{meta}</span>
        </div>
      )
    }
    return (
      <Link href={forgeHref(upgrade.skill, jobId)} target="_blank" rel="noopener noreferrer" className="cvb-gs-row proven">
        <span className="cvb-gs-row-name">{upgrade.display_name}</span>
        <span className="cvb-gs-row-meta">{meta}</span>
      </Link>
    )
  }

  return (
    <ClaimableUpgrade token={token} jobId={jobId} upgrade={upgrade} host={host} meta={meta} onApplied={onApplied} />
  )
}

function ClaimableUpgrade({ token, jobId, upgrade, host, meta, onApplied }: {
  token: string
  jobId: string
  upgrade: UpgradeOffer
  host: NonNullable<UpgradeOffer["host"]>
  meta: React.ReactNode
  onApplied: (surfaced?: SurfacedLine) => void
}) {
  const { phase, proposed, setProposed, rationale, version, reworking, streaming, applying, propose, refine, accept, reset, errMsg } =
    useRewrite(token, jobId, host.bullet_text, [upgrade.display_name], host)

  if (phase === "intro") {
    return (
      <div className="cvb-gs-row proven">
        <span className="cvb-gs-row-name">{upgrade.display_name}</span>
        <span className="cvb-gs-row-meta">{meta}</span>
        <Button size="sm" className="cvb-gs-claim" onClick={() => void propose()}>
          <Icon name="check" size={12} stroke={3}/> Claim on CV
        </Button>
      </div>
    )
  }

  // Once claiming, the row opens the same propose → diff → accept flow as a card.
  return (
    <div className="cvb-gs-row proven claiming">
      <div className="cvb-gs-claim-head">
        <span className="cvb-gs-row-name">{upgrade.display_name}</span>
        <span className="cvb-gs-row-meta">{meta}</span>
      </div>
      <RewriteBody
        phase={phase} proposed={proposed} onProposedChange={setProposed} rationale={rationale}
        version={version} reworking={reworking} streaming={streaming} applying={applying} errMsg={errMsg} before={host.bullet_text}
        onAccept={() => void accept(onApplied)} onDiscard={reset} onRetry={() => void propose()} onSkip={reset}
        onRefine={note => void refine(note)}
      />
    </div>
  )
}

// ── Practice row: save the skill to your Forge queue, or open it now ─────────

function PracticeRow({ jobId, skill, saved, busy, onToggle }: {
  jobId: string
  skill: { skill: string; display_name: string; is_primary: boolean; reason: "absent" | "shallow"; ladder: number }
  saved: boolean
  busy: boolean
  onToggle: () => void
}) {
  return (
    <div className="cvb-gs-row build">
      <span className="cvb-gs-row-name">{skill.display_name}</span>
      <span className="cvb-gs-row-meta">
        {skill.is_primary && skill.reason === "absent" && <span className="cvb-gs-primary-tag">primary requirement</span>}
        <button
          type="button"
          className={`cvb-gs-save${saved ? " on" : ""}`}
          onClick={onToggle}
          disabled={busy}
          aria-pressed={saved}
          title={saved ? "Saved to your practice queue" : "Save for practice"}
        >
          <Icon name={saved ? "check" : "save"} size={12}/> {saved ? "Saved" : "Save"}
        </button>
        {skill.ladder > 0 && (
          <Link href={forgeHref(skill.skill, jobId)} target="_blank" rel="noopener noreferrer" className="cvb-gs-practice">
            Practice ↗
          </Link>
        )}
      </span>
    </div>
  )
}

// ── Closing panel: build in practice + claim what you've proven ──────────────

function ClosingPanel({ token, jobId, resolved, startProved, proof, practiceSkills, upgrades, unmatched, onApplied, onClose }: {
  token: string
  jobId: string
  resolved: number
  startProved: number | null
  proof: AsksProved | null
  practiceSkills: { skill: string; display_name: string; is_primary: boolean; reason: "absent" | "shallow"; ladder: number }[]
  upgrades: GapPlanResponse["upgrade_offers"]
  /** A row was asked for and no CV line holds it: "your CV already speaks this
   *  role" would answer the row with its opposite. */
  unmatched: boolean
  onApplied: (surfaced?: SurfacedLine) => void
  onClose: () => void
}) {
  // Hydrate the save pips from the user's existing Forge queue so a skill saved
  // in a past session shows "Saved", not "Save". Toggles stay optimistic; the
  // POST is an idempotent upsert and DELETE is safe on a missing row, so a
  // failed call just rolls its pip back.
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set())
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set())

  useEffect(() => {
    let alive = true
    void usersApi.practiceSaves(token)
      .then(res => { if (alive) setSavedKeys(new Set(res.skills.map(s => s.skill_key))) })
      .catch(() => {})
    return () => { alive = false }
  }, [token])

  const withKey = (set: Set<string>, key: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(key); else next.delete(key)
    return next
  }

  async function toggleSave(s: { skill: string; display_name: string }) {
    if (busyKeys.has(s.skill)) return
    const next = !savedKeys.has(s.skill)
    setSavedKeys(prev => withKey(prev, s.skill, next))
    setBusyKeys(prev => withKey(prev, s.skill, true))
    try {
      if (next) {
        await usersApi.savePracticeSkill(token, {
          skill_key: s.skill, display_name: s.display_name, source: "gap_session",
        })
      } else {
        await usersApi.unsavePracticeSkill(token, s.skill)
      }
    } catch {
      setSavedKeys(prev => withKey(prev, s.skill, !next))
    } finally {
      setBusyKeys(prev => withKey(prev, s.skill, false))
    }
  }

  return (
    <div className="cvb-gs-closing">
      {resolved > 0 && proof && startProved != null && proof.proved > startProved && (
        <div className="cvb-gs-climb" role="status">
          <span className="cvb-gs-climb-from">{startProved}</span>
          <span className="cvb-gs-climb-arrow" aria-hidden>→</span>
          <span className="cvb-gs-climb-to tabnum">{proof.proved}<span>/{proof.total}</span></span>
          <span className="cvb-gs-climb-cap">asks proved, this session</span>
        </div>
      )}

      {resolved > 0 && (
        <div className="cvb-gs-tally" role="status">
          <Icon name="check" size={14} stroke={3}/> Surfaced {resolved} skill{resolved === 1 ? "" : "s"} on your CV
        </div>
      )}

      {upgrades.length > 0 && (
        <section className="cvb-gs-section">
          <div className="cvb-gs-section-h proven">You&apos;ve already proven these</div>
          {upgrades.map(u => (
            <UpgradeRow key={u.skill} token={token} jobId={jobId} upgrade={u} onApplied={onApplied} />
          ))}
        </section>
      )}

      {practiceSkills.length > 0 && (
        <section className="cvb-gs-section">
          <div className="cvb-gs-section-h build">Build these in practice</div>
          {practiceSkills.map(s => (
            <PracticeRow
              key={s.skill}
              jobId={jobId}
              skill={s}
              saved={savedKeys.has(s.skill)}
              busy={busyKeys.has(s.skill)}
              onToggle={() => void toggleSave(s)}
            />
          ))}
        </section>
      )}

      {resolved === 0 && upgrades.length === 0 && practiceSkills.length === 0 && (
        unmatched ? (
          <div className="cvb-gs-tally open" role="status">Nothing on your CV says this yet.</div>
        ) : (
          <div className="cvb-gs-tally"><Icon name="check" size={14} stroke={3}/> No gaps to close — your CV already speaks this role.</div>
        )
      )}

      <div className="cvb-gs-foot">
        <Button size="sm" onClick={onClose}>Done</Button>
      </div>
    </div>
  )
}

function Backdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="cvb-modal-backdrop" role="dialog" aria-modal="true" aria-label="Tailor with Mentor" onClick={onClose}>
      {children}
    </div>
  )
}
