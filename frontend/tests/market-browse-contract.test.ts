import assert from "node:assert/strict"
import test from "node:test"
import { interleaveStories } from "../components/market/feed-rows"
import { unreadBoundary } from "../lib/jobs/track-sections"
import type { JobFeedItem } from "../lib/api"

const jobs = ["exact", "remote", "country"].map((job_id) => ({ job_id } as JobFeedItem))

test("location expansion dividers sit before their first broader job", () => {
  const rows = interleaveStories(jobs, [], [
    { beforeJobId: "remote", label: "More remote roles in India" },
    { beforeJobId: "country", label: "More roles in India" },
  ])
  assert.deepEqual(rows.map((row) => row.t), ["job", "divider", "job", "divider", "job"])
  assert.equal(rows[1]?.t === "divider" && rows[1].label, "More remote roles in India")
})

test("a spliced row shifts every position below it, and no key moves with them", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ job_id: `id-${i}` } as JobFeedItem))
  const story = { kind: "company" as const, company: "Genpact", openCount: 199, location: "Gurugram", followed: false }
  const keyOf = (row: ReturnType<typeof interleaveStories>[number]) => (row.t === "job" ? row.job.job_id : row.id)

  const before = interleaveStories(many, [], [])
  const after = interleaveStories(many, [story], [{ beforeJobId: "id-2", label: "More roles in Gurugram" }])

  assert.equal(before.length + 2, after.length)
  assert.equal(before.findIndex((r) => keyOf(r) === "id-7"), 7)
  assert.equal(after.findIndex((r) => keyOf(r) === "id-7"), 9)

  assert.deepEqual(before.filter((r) => r.t === "job").map(keyOf), after.filter((r) => r.t === "job").map(keyOf))
  const keys = after.map(keyOf)
  assert.equal(new Set(keys).size, keys.length)
})

test("a list never presents unread rows as ranked", () => {
  const unread = ["a", "b"].map((job_id) => ({ job_id } as JobFeedItem))
  assert.deepEqual(unreadBoundary(unread, 0), [
    { beforeJobId: "a", label: "Not read yet", kind: "tier" },
  ])
  assert.deepEqual(unreadBoundary(unread, 1), [])
  assert.deepEqual(unreadBoundary([], 0), [])
})
