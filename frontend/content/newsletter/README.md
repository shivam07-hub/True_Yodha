# Newsletter issues

`issues/` holds the only copy of each issue. The site builds from it, so an
issue goes live when its file is committed to `main`.

To write an issue:
1. Agree the angle, chart and heading with Shivam (CLAUDE.md).
2. `cd frontend && npm run new:issue` scaffolds `issues/{slug}.mdx`.
3. Write it to [NEWSLETTER_STANDARD.md](../../../marketing/NEWSLETTER_STANDARD.md).
4. Commit it once Shivam has agreed the text.

There is no draft flag: every file in `issues/` with a title, slug and
`publishedAt` is listed. A draft that is not yet agreed lives in
`~/Myro-local/marketing/drafts/`, never here.
`tests/newsletter-issue-frontmatter.test.ts` holds the frontmatter and slug rules.
