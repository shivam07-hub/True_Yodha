import { test } from "node:test"
import assert from "node:assert/strict"
import { adaptiveGreeting } from "../lib/mission-control/greeting"

test("sustained streak → momentum verb with glyph", () => {
  const g = adaptiveGreeting({ streak: 7 })
  assert.equal(g.text, "On a roll")
  assert.equal(g.emoji, "🔥")
})

test("streak takes precedence over time", () => {
  assert.equal(adaptiveGreeting({ streak: 3, hour: 9 }).text, "On a roll")
})

test("partial streak (1–2) counts as return, not momentum", () => {
  const g = adaptiveGreeting({ streak: 1 })
  assert.equal(g.text, "Welcome back")
  assert.equal(g.emoji, undefined)
})

test("quiet floor falls back to time of day", () => {
  assert.equal(adaptiveGreeting({ streak: 0, hour: 8 }).text, "Good morning")
  assert.equal(adaptiveGreeting({ streak: 0, hour: 14 }).text, "Good afternoon")
  assert.equal(adaptiveGreeting({ streak: 0, hour: 20 }).text, "Good evening")
})
