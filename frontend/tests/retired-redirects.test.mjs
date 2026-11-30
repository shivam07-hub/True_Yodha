import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"

import nextConfig from "../next.config.mjs"

test("retired URLs redirect at the edge, before a 200 document", async () => {
  const rules = await nextConfig.redirects()
  const homeJob = rules.find((rule) => rule.source === "/home" && rule.has)
  const home = rules.find((rule) => rule.source === "/home" && !rule.has)

  assert.ok(homeJob, "/home?jobId= must be its own rule")
  assert.equal(homeJob.destination, "/collections?jobId=:jobId")
  assert.equal(homeJob.permanent, true)
  assert.ok(rules.indexOf(homeJob) < rules.indexOf(home), "jobId rule must win over bare /home")

  assert.equal(home.destination, "/market")
  assert.equal(home.permanent, true)

  const dest = new Map(
    rules.filter((rule) => !rule.has).map((rule) => [rule.source, rule.destination]),
  )
  assert.equal(dest.get("/welcome"), "/")
  assert.equal(dest.get("/dashboard"), "/preparations/role")
  assert.equal(dest.get("/myro"), "/market")
  assert.equal(dest.get("/xp"), "/tokens")
  for (const source of ["/welcome", "/dashboard", "/myro", "/xp"]) {
    assert.equal(rules.find((rule) => rule.source === source).permanent, true)
  }
})

/** First rule whose source and `has` queries match, as Next applies them. */
async function land(url) {
  const rules = await nextConfig.redirects()
  const { pathname, searchParams } = new URL(url, "https://www.himyro.com")
  for (const rule of rules) {
    if (rule.source !== pathname) continue
    const captured = {}
    const hit = (rule.has ?? []).every((cond) => {
      const value = searchParams.get(cond.key)
      if (value == null) return false
      const match = new RegExp(`^${cond.value}$`).exec(value)
      if (!match) return false
      Object.assign(captured, match.groups ?? {})
      return true
    })
    if (!hit) continue
    return {
      to: rule.destination.replace(/:(\w+)/g, (_, name) => captured[name]),
      permanent: rule.permanent,
    }
  }
  return null
}

// ARCHITECTURE_ONE_PREP.md P7: every old practice and score-map URL lands on
// the matching room and step.
test("an old practice link lands on the room and step it meant", async () => {
  assert.deepEqual(await land("/practice?skill=SQL&jobId=35047"), {
    to: "/preparations/35047?step=2&skill=SQL", permanent: true,
  })
  assert.equal((await land("/practice?skill=SQL")).to, "/preparations/role?step=2&skill=SQL")
  assert.equal((await land("/practice?jobId=35047")).to, "/preparations/35047?step=2")
  assert.equal((await land("/practice?gap=35047")).to, "/preparations/35047?step=2")
  assert.equal((await land("/practice")).to, "/preparations/role")
  assert.equal((await land("/practice?view=map")).to, "/preparations/role")
})

test("forge and diary, old aliases of practice, take the same rules in one hop", async () => {
  for (const alias of ["/forge", "/diary"]) {
    assert.equal((await land(`${alias}?skill=SQL`)).to, "/preparations/role?step=2&skill=SQL")
    assert.equal((await land(`${alias}?skill=SQL&jobId=9`)).to, "/preparations/9?step=2&skill=SQL")
    assert.equal((await land(alias)).to, "/preparations/role")
  }
})

test("the score map lands on the role room: the map at step 1, a skill at step 2", async () => {
  assert.equal((await land("/skills")).to, "/preparations/role?step=1")
  assert.equal((await land("/skills?panel=why")).to, "/preparations/role?step=1")
  assert.equal((await land("/skills?skill=SQL&domain=DE")).to, "/preparations/role?step=2&skill=SQL")
})

test("no page answers at a retired practice or score-map path", () => {
  for (const page of ["app/(authed)/practice/page.tsx", "app/(authed)/skills/page.tsx", "app/diary/page.tsx"]) {
    assert.equal(existsSync(new URL(`../${page}`, import.meta.url)), false, page)
  }
})
