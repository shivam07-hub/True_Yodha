import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { basename, join } from "node:path"
import test from "node:test"

import matter from "gray-matter"

// content/newsletter/issues is the only copy of each issue: the site lists a
// file as soon as it is committed, so its frontmatter is checked here.
const issuesDir = join(process.cwd(), "content", "newsletter", "issues")
const REQUIRED = ["title", "slug", "publishedAt", "theme", "primaryKeyword", "ctaRole", "summary"]

const issues = readdirSync(issuesDir)
  .filter((file) => file.endsWith(".mdx") && !file.startsWith("_"))
  .map((file) => ({ file, data: matter(readFileSync(join(issuesDir, file), "utf8")).data }))

test("there are issues to check", () => {
  assert.ok(issues.length > 0)
})

for (const { file, data } of issues) {
  test(`${file} carries every required field and its slug is its filename`, () => {
    for (const field of REQUIRED) {
      assert.ok(data[field], `${file}: missing ${field}`)
    }
    assert.equal(data.slug, basename(file, ".mdx"))
  })
}
