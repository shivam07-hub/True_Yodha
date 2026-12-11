import assert from "node:assert/strict"
import test from "node:test"

import { inferredSource } from "../components/cv/builder/use-playground-model"

test("a title-only job's description says where it was read from", () => {
  assert.equal(inferredSource({ inferred_from: 0, inferred_same_company: 0 }, "Kotak"),
    "Posted with only a title. Read from the title alone.")
  assert.equal(inferredSource({ inferred_from: 3, inferred_same_company: 3 }, "Accenture"),
    "Posted with only a title. Read from 3 postings Accenture wrote for this role.")
  assert.equal(inferredSource({ inferred_from: 2, inferred_same_company: 0 }, "Kotak"),
    "Posted with only a title. Read from 2 postings for this role at other employers.")
  assert.equal(inferredSource({ inferred_from: 4, inferred_same_company: 1 }, "Kotak"),
    "Posted with only a title. Read from 4 postings for this role, 1 of them Kotak's.")
})
