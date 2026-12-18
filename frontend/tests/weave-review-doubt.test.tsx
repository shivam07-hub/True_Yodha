import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import { WeaveReview } from "../components/cv/builder/weave-review"
import type { WeaveStep } from "../lib/cv/weave-steps"

const noop = () => {}
const steps: WeaveStep[] = [
  { kind: "extras", summary: "GTM manager at Capgemini.", skillsLine: null },
  { kind: "extras", summary: "Second card.", skillsLine: null },
]

function render(idx: number, doubt: string, pitch: string) {
  return renderToStaticMarkup(
    <WeaveReview
      doubt={doubt}
      pitch={pitch}
      steps={steps}
      idx={idx}
      originals={new Set()}
      currentSummary=""
      currentSkillsLine=""
      error={null}
      saving={false}
      onToggleOriginal={noop}
      onDecide={noop}
      onTakeAll={noop}
      onBack={noop}
      onDone={noop}
    />,
  )
}

test("the first card names the hiring manager's doubt and the candidate's answer", () => {
  const html = render(0, "Wants 7 years carrying a quota; the CV shows about 1.5.", "The person who co-sells Data & AI.")
  assert.match(html, /Their doubt/)
  assert.match(html, /Wants 7 years carrying a quota/)
  assert.match(html, /Your answer/)
  assert.match(html, /The person who co-sells Data &amp; AI\./)
})

test("the frame shows once, and never without an answer", () => {
  assert.doesNotMatch(render(1, "A doubt.", "An answer."), /Their doubt/)
  assert.doesNotMatch(render(0, "A doubt.", ""), /Their doubt/)
})
