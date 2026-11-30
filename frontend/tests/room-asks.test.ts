import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { askHref, carriedAsks, roomAsks } from "../components/preparations/room-asks"
import { roomFromUrl } from "../components/preparations/prep-model"
import type { LevelRow } from "../lib/api"

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8")

function row(key: string, held: number, required: number, has_drill = true): LevelRow {
  return { name: key, key, held, required, has_drill }
}

// ARCHITECTURE_ONE_PREP.md P4: "Skills your rooms ask for" replaces Skill Path
// in the rail — one skill, how many rooms ask it, the highest level asked.

test("a skill asked by several rooms is one row, counting the rooms", () => {
  const asks = roomAsks([
    { id: "j1", levels: [row("KPIs", 1, 3), row("SQL", 0, 2)] },
    { id: "j2", levels: [row("KPIs", 1, 2)] },
    { id: "role", levels: [row("KPIs", 1, 3), row("Excel", 0, 1)] },
  ])
  const kpis = asks.find((a) => a.key === "KPIs")!
  assert.equal(kpis.rooms, 3)
  assert.equal(kpis.required, 3)
  assert.equal(kpis.held, 1)
})

test("only asks that can be practised and are still open", () => {
  const asks = roomAsks([
    { id: "j1", levels: [row("Met", 3, 3), row("No drill", 0, 3, false), row("Open", 1, 2)] },
  ])
  assert.deepEqual(asks.map((a) => a.key), ["Open"])
})

test("deepest gap first, then the most rooms, then the name", () => {
  const asks = roomAsks([
    { id: "j1", levels: [row("A", 2, 3), row("B", 0, 3), row("C", 2, 3)] },
    { id: "j2", levels: [row("C", 2, 3)] },
  ])
  assert.deepEqual(asks.map((a) => a.key), ["B", "C", "A"])
})

test("a row opens the room that asks the most of it, at step 2 on that skill", () => {
  const asks = roomAsks([
    { id: "j1", levels: [row("SQL", 0, 2)] },
    { id: "j2", levels: [row("SQL", 0, 4)] },
    { id: "role", levels: [row("SQL", 0, 3)] },
  ])
  const sql = asks[0]
  assert.equal(sql.roomId, "j2")
  assert.equal(askHref(sql), "/preparations/j2?step=2&skill=SQL")
  assert.deepEqual(roomFromUrl("/preparations/j2", "step=2&skill=SQL"), { jobId: "j2", step: 2, skill: "SQL" })
})

test("a tie on the ask goes to the room listed first", () => {
  const [sql] = roomAsks([
    { id: "j1", levels: [row("SQL", 0, 3)] },
    { id: "role", levels: [row("SQL", 0, 3)] },
  ])
  assert.equal(sql.roomId, "j1")
})

test("a key with spaces and brackets survives the URL", () => {
  const [ask] = roomAsks([{ id: "role", levels: [row("Python (Programming Language)", 0, 2)] }])
  const href = askHref(ask)
  const [path, search] = href.split("?")
  assert.deepEqual(roomFromUrl(path, search), { jobId: "role", step: 2, skill: "Python (Programming Language)" })
})


test("the asked row is marked and its Start focused, never started by the link", () => {
  const rows = read("components/preparations/level-rows.tsx")
  assert.match(rows, /data-focus=\{row\.key === focusRowKey \? "true" : undefined\}/)
  assert.match(rows, /focus\(\{ preventScroll: true \}\)/)
  // A set is a write: only a press on Start draws one.
  const effect = rows.slice(rows.indexOf("const focusRef"), rows.indexOf("if (shown.length === 0)"))
  assert.doesNotMatch(effect, /setPractising|LevelPractice/)
})

test("both rooms take the skill a link names, and the rail feeds on every room", () => {
  const shell = read("components/preparations/prep-shell.tsx")
  assert.match(shell, /focusSkill=\{chosen\.skill\}/g)
  assert.equal(shell.match(/focusSkill=\{chosen\.skill\}/g)?.length, 2)
  assert.match(shell, /\.\.\.\(role \? \[\{ id: ROLE_ROOM_ID, levels: role\.levels \}\] : \[\]\)/)
})

// A listing unloaded after 30 days unseen leaves what it asked on the person
// (Carried Asks, migration 20261130150000): the rail's "From saved jobs".

test("carried skills open in the target-role room and count the jobs that asked", () => {
  const carried = carriedAsks(
    [{ ...row("SQL", 1, 4), jobs: 2 }, { ...row("Excel", 0, 2), jobs: 1 }],
    [],
  )
  assert.deepEqual(carried.map((a) => [a.key, a.rooms, a.required]), [["SQL", 2, 4], ["Excel", 1, 2]])
  assert.equal(askHref(carried[0]), "/preparations/role?step=2&skill=SQL")
})

test("a carried skill a live room already lists is shown once, with the room", () => {
  const shown = roomAsks([{ id: "j1", levels: [row("SQL", 0, 2)] }])
  const carried = carriedAsks([{ ...row("SQL", 0, 4), jobs: 1 }, { ...row("Excel", 0, 2), jobs: 1 }], shown)
  assert.deepEqual(carried.map((a) => a.key), ["Excel"])
})

test("a met or undrillable carried skill is not listed", () => {
  const carried = carriedAsks([{ ...row("Met", 3, 3), jobs: 1 }, { ...row("Soft", 0, 2, false), jobs: 1 }], [])
  assert.deepEqual(carried, [])
})
