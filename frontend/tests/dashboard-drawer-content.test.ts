import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const drawer = readFileSync(new URL("../components/market/job-detail-drawer.tsx", import.meta.url), "utf8")

test("the live job panel shows listing liveness and the employer record", () => {
  // One panel on every screen (#73 H5): the phone opens this drawer too.
  assert.match(drawer, /<ListingLiveness/)
  assert.match(drawer, /<EmployerRecordNote/)
})
