/** UX-01: a person with a Main CV can replace it from either CV surface. */
import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const DESK = readFileSync("components/cv/builder/library-view.tsx", "utf8")
const PHONE = readFileSync("components/cv/mobile/mobile-cv-hub.tsx", "utf8")

test("both CV surfaces offer Replace Main CV", () => {
  assert.match(DESK, /actions=\{view === "cv" \?/)
  assert.match(DESK, /cv \? "Replace Main CV" : "Replace"/)
  assert.match(PHONE, /onReplaceCV\(\) \}\}><Icon name="upload" \/> Replace Main CV/)
})
