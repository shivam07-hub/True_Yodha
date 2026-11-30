/**
 * A draft the not-worse guard rejected keeps the person's original line. The
 * failed state must offer a way on with it, not only "Try again" (live dead end
 * 2026-12-01: "The rewrite dropped real numbers…" + Try again, forever).
 */
import assert from "node:assert/strict"
import test from "node:test"

import { renderToStaticMarkup } from "react-dom/server"

import { RewriteBody } from "../components/cv/builder/gap-session"

const noop = () => {}

function failed() {
  return renderToStaticMarkup(
    <RewriteBody
      phase="error" proposed="" onProposedChange={noop} rationale={null}
      version={0} reworking={false} streaming={false} applying={false}
      errMsg="The rewrite dropped real numbers from your line — kept your original."
      before="Generated 50+ inbound requirements in 10 months."
      onAccept={noop} onDiscard={noop} onRetry={noop} onSkip={noop} onRefine={noop}
    />,
  )
}

test("a failed draft offers Skip beside Try again", () => {
  const html = failed()
  assert.match(html, />Try again</)
  assert.match(html, />Skip</)
  assert.match(html, /kept your original/)
})
