import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"

// ADR-0028 + spec #77 C1: both the CommonJS seam (used by tsx on Node 20 CI)
// and the ESM seam must stub `.css` imports cleanly without syntax errors.

test("css-noop-loader adapts the CommonJS require() seam for real stylesheets", () => {
  const req = createRequire(import.meta.url)
  const loaded = req("../components/cv/builder/mentor-thinking.css")
  assert.deepEqual(loaded, {})
})

test("css-noop-loader adapts the ESM import() seam for real stylesheets", async () => {
  const loaded = await import("../components/cv/builder/mentor-thinking.css")
  assert.equal(typeof loaded.default, "object")
})
