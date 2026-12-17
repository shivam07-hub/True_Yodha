import assert from "node:assert/strict"
import test from "node:test"
import { renderToStaticMarkup } from "react-dom/server"

import { TailorClaims } from "../components/cv/builder/tailor-claims"
import type { WeaveClaim } from "../lib/api"

const noop = () => {}

const deal: WeaveClaim = {
  key: "k1",
  kind: "deal",
  subject: "$2M+",
  company: "Capgemini GCC Growth",
  line: "Expanded Data & AI capacity by ~200 resources and securing $2M+ multi-year proposals.",
  question: "What happened to $2M+?",
  options: [
    { id: "signed_drove", label: "Signed — I drove it" },
    { id: "proposal", label: "Still a proposal" },
  ],
}

test("a claim is asked with its own CV line and one-tap answers", () => {
  const html = renderToStaticMarkup(
    <TailorClaims claims={[deal]} saving={false} nextLabel="Save & next" onSave={noop} onSkip={noop} onBack={noop} />,
  )
  assert.match(html, /What happened to \$2M\+\?/)
  assert.match(html, /securing \$2M\+ multi-year proposals/)
  assert.match(html, /Signed — I drove it/)
  assert.match(html, /Still a proposal/)
  // Nothing picked yet: an answer is pressed by the person, never pre-chosen for them.
  assert.doesNotMatch(html, /aria-pressed="true"/)
})

test("saving waits for at least one answer", () => {
  const html = renderToStaticMarkup(
    <TailorClaims claims={[deal]} saving={false} nextLabel="Save & tailor CV" onSave={noop} onSkip={noop} onBack={noop} />,
  )
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save &amp; tailor CV<\/button>/)
})
