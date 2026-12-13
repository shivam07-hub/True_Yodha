/**
 * UX-01: desktop /cv always offers a door to replace the Main CV when on the
 * CV tab — whether a structured CV already exists ("Replace Main CV") or not
 * ("Replace" alongside "Add points") — and hides it on Stories / Memory tabs.
 */
import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import { DesktopCvFlowRibbon } from "../components/cv/builder/flow-ribbon"

test("desktop CV tab offers Replace Main CV once a Main CV exists", () => {
  const html = renderToStaticMarkup(
    <DesktopCvFlowRibbon view="cv" hasCv={true} onReplaceCV={() => {}} />,
  )
  assert.match(html, /Replace Main CV/)
  assert.doesNotMatch(html, /Add points/)
})

test("desktop CV tab offers Add points and Replace before a structured CV exists", () => {
  const html = renderToStaticMarkup(
    <DesktopCvFlowRibbon view="cv" hasCv={false} onReplaceCV={() => {}} />,
  )
  assert.match(html, /Add points/)
  assert.match(html, /Replace/)
  assert.doesNotMatch(html, /Replace Main CV/)
})

test("Stories and Memory tabs omit the CV Replace action", () => {
  for (const view of ["stories", "memory"] as const) {
    const html = renderToStaticMarkup(
      <DesktopCvFlowRibbon view={view} hasCv={true} onReplaceCV={() => {}} />,
    )
    assert.doesNotMatch(html, /Replace Main CV/)
    assert.doesNotMatch(html, /tm-flow-actions/)
  }
})
