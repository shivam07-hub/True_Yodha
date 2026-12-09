# MYRO — Gemini

**Read [CLAUDE.md](CLAUDE.md). It is the cockpit for every agent, Gemini included.**
One cockpit, never two copies: `AGENTS.md` is the same pointer for Codex.

## Status comes from the repo, never from a list in chat

A list pasted into a prompt is a snapshot and goes stale. Before any task:

1. Read the task's row in [BACKLOG.md](BACKLOG.md) and the spec it names.
2. Run `git log --oneline -15`.
3. Verify in code before building.

If a chat list disagrees with the repo, the list is stale. Say so, trust the repo,
and do not build from the list. An item the list names that BACKLOG does not: reproduce
it first, write the numbers into a new BACKLOG row, and let Shivam pick it.

## Where Gemini sessions differ from the cockpit

- **Commit, then stop. Do not push to `main`.** Show `git show --stat HEAD` and the
  output of all six gates; Shivam pushes. (`main` is production.)
- **BACKLOG.md moves in the same commit as the code.** Update the item's row, and its
  chunk row in the spec. A commit without BACKLOG.md is not done. Closed work also
  leaves `CLAUDE.md` and gets one line in `ARCHIVE.md`. Absolute dates only.
- **A slice that needs a migration: stop and ask.** Dev and prod share one database;
  test only with the QA account.
- **Skills** are plain files at `.claude/skills/<name>/SKILL.md` (gitignored, so they
  may be missing from your checkout; if so, say so and work from
  [specs/ANTI_SLOP.md](specs/ANTI_SLOP.md)). Read `frontend-design` before any UI,
  `tdd` before logic, `read-path-perf` before a backend read path, `grill-me` when a
  trade-off is unclear. The slash commands named in CLAUDE.md (`/review`,
  `/security-review`, `/caveman`, `/graphify`) do not exist for you.
- **Finish every task with:** what changed · the six gate results verbatim · which
  BACKLOG and spec rows you touched · what is still open and who owns it.
