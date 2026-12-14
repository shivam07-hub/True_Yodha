import test from "node:test"
import assert from "node:assert/strict"

import { initialDirectionStepIndex } from "../components/onboarding/target-confirm"

test("first-run user with no answers opens on Field (step 0: band)", () => {
  const index = initialDirectionStepIndex({
    band: true,
    work: true,
    level: true,
    where: false,
    about: true,
  })
  assert.equal(index, 0)
})

test("user with Field answered but no role yet opens on The work (step 1: work)", () => {
  const index = initialDirectionStepIndex({
    band: false,
    work: true,
    level: false,
    where: false,
    about: false,
  })
  assert.equal(index, 1)
})

test("returning user after CV replace (all fields pre-filled) opens on The work (step 1: work) rather than About you", () => {
  const index = initialDirectionStepIndex({
    band: false,
    work: false,
    level: false,
    where: false,
    about: false,
  })
  assert.equal(index, 1)
})
