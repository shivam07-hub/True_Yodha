import test from "node:test"
import assert from "node:assert/strict"

import { primaryLocation } from "../lib/career-target"

// CONTEXT → Targeting Brief: the lists are the only direction fields.

test("the primary location is the list's first entry", () => {
  assert.equal(primaryLocation({ target_locations: [" Pune ", "Mumbai"] }), "Pune")
  assert.equal(primaryLocation({ target_locations: [] }), "")
  assert.equal(primaryLocation(null), "")
})
