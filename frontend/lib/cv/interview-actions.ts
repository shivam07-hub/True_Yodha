/**
 * The interview's way out, per question (FD2, 2026-10-20).
 *
 * Every question before the last offers "Weave now", so a person who wants the
 * tailored CV is one click from it on question 1, not five skips. The last
 * question keeps a single button: skipping it IS weaving. No price on either:
 * the weave is a press on the job's pass (DECISIONS ENG8), and no button
 * carries a price (#68 Q5, 2026-12-03).
 */
export interface InterviewActions {
  skipLabel: string
  /** null on the last question. */
  weaveNowLabel: string | null
}

/** The one label for starting a tailored CV draft. */
export function startLabel(): string {
  return "Tailor CV now"
}

export function interviewActions(index: number, total: number): InterviewActions {
  const last = index >= total - 1
  return {
    skipLabel: last ? "Skip & tailor CV" : "Skip",
    weaveNowLabel: last ? null : startLabel(),
  }
}

/** What the overlay does once it knows the interview and the draft. */
export type OpeningRun = "interview" | "run" | "refresh" | "start"

/**
 * A weave run can open the job's pass, so the overlay starts one by itself
 * only when the person pressed for it: the header's "Tailor with Mentor"
 * (Shivam, 2026-11-17). An auto-open, a `?mentor=1` link or the hand-over from
 * an empty gap deck lands on "start": one button to press. Questions are asked
 * either way.
 */
export function openingRun(opts: {
  questions: number
  staleDraft: boolean
  pricedPress: boolean
}): OpeningRun {
  if (opts.staleDraft) return opts.pricedPress ? "refresh" : "start"
  if (opts.questions > 0) return "interview"
  return opts.pricedPress ? "run" : "start"
}
