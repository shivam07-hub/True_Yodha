import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const commandRail = readFileSync("components/mission-control/command-rail.tsx", "utf8")
const missionHeroRail = readFileSync("components/mission-control/mission-hero-rail.tsx", "utf8")

test("the Jobs rail owns the next moves", () => {
  assert.match(commandRail, /<CompactMoves steps={moves} \/>/)
  assert.match(missionHeroRail, /deriveNextBestSteps/)
})
