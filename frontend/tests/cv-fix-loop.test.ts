import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { runContentChecks } from "../components/cv/builder/content-checks"
import { buildFixes } from "../components/cv/builder/fix-model"
import { didFix, passingVariants } from "../components/cv/builder/fix-verify"
import { buildIssues } from "../components/cv/builder/issue-model"
import { CHECK_EXPLAINERS } from "../components/cv/builder/content-check-explainers"
import type { CVStructured } from "../lib/api"

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

function cvWith(bullets: string[]): CVStructured {
  return {
    contact: { name: "A B", title: "GTM", email: "a@b.com", phone: "1", location: "X", linkedin: "" },
    summary: "",
    experience: [{ role: "BD Manager", company: "Capgemini", dates: "2024", location: "", bullets }],
    projects: [],
    education: [],
    certs: [],
    skills_line: "",
  } as unknown as CVStructured
}

// ── the guard that would have caught the shipped defect ──────────────────────

test("a Cut whose rewrite still contains the phrase is a miss, not a variant", () => {
  const line = "Delivered €500K+ revenue by shaping India Cloud leverage B2B GTM strategy."
  const cv = cvWith([line])
  const fixes = buildFixes(cv, runContentChecks(cv, new Set()))
  const cut = fixes.find(f => f.category === "buzzword")
  assert.ok(cut, "the buzzword check must raise a fix for this line")
  assert.ok(cut.offenders.some(o => o.toLowerCase() === "leverage"))

  // This is verbatim what the server returned on 2026-08-25: the original line.
  assert.equal(didFix(cut, line), false)
  assert.equal(didFix(cut, "Delivered €500K+ revenue by shaping India Cloud B2B GTM strategy."), true)

  const variants = [{ text: line, angle: "impact", label: "Impact" }]
  assert.deepEqual(passingVariants(cut, variants), [], "a no-op must never be offered")
})

test("a weak opener only has to leave the FRONT of the line", () => {
  const cv = cvWith(["Responsible for running 40 weekly demos for finance teams."])
  const fixes = buildFixes(cv, runContentChecks(cv, new Set()))
  const verb = fixes.find(f => f.category === "weak-verb")
  assert.ok(verb)
  assert.equal(didFix(verb, "Ran 40 weekly demos for finance teams."), true)
  assert.equal(didFix(verb, "Responsible for running 40 weekly demos."), false)
  // The words may survive mid-sentence — the check fires on the opener only.
  assert.equal(didFix(verb, "Ran 40 demos while responsible for the finance patch."), true)
})

test("a Quantify is closed only by a real number", () => {
  const cv = cvWith(["Connected with clients to understand their cloud service needs."])
  const fixes = buildFixes(cv, runContentChecks(cv, new Set()))
  const q = fixes.find(f => f.category === "unquantified")
  assert.ok(q)
  assert.equal(didFix(q, "Ran cloud discovery with clients across the region."), false)
  assert.equal(didFix(q, "Ran cloud discovery with 14 accounts, converting 6."), true)
})

// ── the invariant the single-scan refactor had to preserve ───────────────────

test("dismissing a fix hides the card, never the defect on the line", () => {
  const cv = cvWith([
    "Connected with clients to understand their cloud service needs.",
    "Responsible for running weekly demos.",
  ])
  const all = runContentChecks(cv, new Set())
  const dismissed = new Set([all[0].id])
  const open = all.filter(f => !dismissed.has(f.id))

  assert.ok(open.length < all.length, "the dismissal must remove a card")
  // The line tones read everything the scan saw; only the rail reads the
  // dismissal-filtered set.
  const src = read("components/cv/builder/use-cv-diagnosis.ts")
  assert.match(src, /lineVerdicts\(cv, hidden, allFindings/)
  assert.match(src, /buildFixes\(cv, open\)/)
})

// ── every row can explain itself without a network call ──────────────────────

test("every issue carries a free brief", () => {
  const cv = cvWith([
    "Connected with clients to understand their cloud service needs.",
    "Responsible for running weekly demos.",
  ])
  const fixes = buildFixes(cv, runContentChecks(cv, new Set()))
  const issues = buildIssues({
    cv,
    fixes,
    atsChecks: [{ label: "Summary section present", tag: "section headings", pass: false, detail: "Summary is empty", fix: "summary" }],
  })
  assert.ok(issues.length > 0)
  for (const i of issues) {
    assert.ok(i.brief, `${i.title} has no brief`)
    assert.ok(i.brief.reasons.length > 0, `${i.title} explains nothing`)
    // The reasons must not restate the title — three layers, no repetition.
    assert.ok(
      !i.brief.reasons.includes(i.title),
      `${i.title} repeats itself in its own brief`,
    )
  }
  // Content fixes additionally carry the authored before/after.
  for (const i of issues.filter(x => x.kind === "line")) {
    assert.ok(i.brief.example?.before && i.brief.example?.after, `${i.title} has no worked example`)
  }
})

test("every content check has authored copy and a worked example", () => {
  for (const [category, e] of Object.entries(CHECK_EXPLAINERS)) {
    assert.ok(e.reasons.length > 0, `${category} has no reasons`)
    assert.ok(e.example.before.trim(), `${category} has no before`)
    assert.ok(e.example.after.trim(), `${category} has no after`)
    assert.notEqual(e.example.before, e.example.after, `${category}'s example does not change anything`)
  }
})

// ── structural ratchets: these are the ones that rot silently ────────────────

/** Source with comments stripped. A ratchet that greps raw text counts its own
 *  rationale — the mistake ANTI_SLOP item 9 is the record of. */
const code = (path: string) =>
  read(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

test("the CV is scanned exactly once per change, in one place", () => {
  // Four call sites each ran their own full scan before 2026-08-25. Each was
  // individually memoised, which is exactly why nobody noticed.
  const renderPath = [
    "components/cv/builder/fix-model.ts",
    "components/cv/builder/cv-severity.ts",
    "components/cv/builder/issue-model.ts",
    "components/cv/builder/workstation-shell.tsx",
    "components/cv/builder/use-playground-model.ts",
  ]
  for (const path of renderPath) {
    assert.doesNotMatch(
      code(path),
      /runContentChecks/,
      `${path} must derive from the findings it is given, not scan the CV again`,
    )
  }
  assert.match(code("components/cv/builder/use-cv-diagnosis.ts"), /runContentChecks\(cv, hidden\)/)
})

test("the buzzword vocabulary is compiled once, not per bullet", () => {
  const src = code("components/cv/builder/content-checks.ts")
  assert.match(src, /const BUZZWORD_RE = compileVocab\(BUZZWORDS\)/)

  // The bug was O(vocab x units): a fresh pattern per phrase per bullet, 1,620
  // of them per scan. One compile survives inside the scan — recovering the
  // casing of a repeated phrase, which is O(repetition findings) and cannot be
  // hoisted because the phrase is what varies. Pinned at one so it can't regrow.
  const scan = src.slice(src.indexOf("export function runContentChecks"))
  assert.equal(
    (scan.match(/new RegExp/g) ?? []).length,
    1,
    "runContentChecks compiles patterns while scanning — hoist them to module scope",
  )
  // Slice the FUNCTION, not the gap between two names — the gap picked up an
  // unrelated module-scope constant the moment one was added between them.
  const at = src.indexOf("function phraseHits")
  const body = src.slice(at, src.indexOf("\n}", at))
  assert.doesNotMatch(body, /new RegExp/, "phraseHits must use the precompiled vocabulary")
})

test("opening a fix cannot start a model call", () => {
  // CvLineRewrite fires its request in a mount effect, so the ONLY guarantee
  // that expanding a fix is free is that it stays unmounted until asked.
  const src = read("components/cv/builder/cv-line-fix.tsx")
  const beforeAsked = src.slice(0, src.indexOf("if (!asked)"))
  assert.doesNotMatch(beforeAsked, /<CvLineRewrite/)
  assert.match(src, /if \(!asked\)/)
  assert.match(src, /setAsked\(true\)/)

  // And the rail's expand must not reach the rewrite at all.
  const queue = read("components/cv/builder/cv-issue-queue.tsx")
  assert.doesNotMatch(queue, /CvLineRewrite|useLineRewrite|makeFetcher/)
})

test("the rewrite is single-flighted and drops answers after unmount", () => {
  const src = read("components/cv/builder/use-line-rewrite.ts")
  assert.match(src, /if \(inFlight\.current\) return/)
  assert.match(src, /if \(!alive\.current\) return/)

  // The liveness ref must be RE-ARMED on mount. Initialising it at useRef and
  // only clearing it in the cleanup leaves it false forever after StrictMode's
  // mount -> cleanup -> mount, so every answer is discarded and the card sits
  // on "loading" for good. Caught in the browser, not by any of the above.
  assert.match(
    src,
    /useEffect\(\(\) => \{\s*alive\.current = true\s*return \(\) => \{ alive\.current = false \}/,
    "alive must be set true inside the mount effect, not only at useRef init",
  )
})

test("the fix travels with the rewrite request", () => {
  const src = read("components/cv/builder/rewrite-fetchers.ts")
  assert.match(src, /intent: intent \?\? undefined/)
  assert.match(src, /target_phrases: opts\.fix\?\.offenders \?\? \[\]/)
})

// ── 2026-08-26: five faults behind one report ────────────────────────────────
// Shivam opened a fix and the brief said INSTEAD OF "Connected with clients at
// Capgemini…" — a line he had never written. Pulling that thread found five.

test("an authored example never names a real company or a real user's line", () => {
  // The first pass was drafted off the CV open in the test harness, so the
  // "instead of" under a real bullet quoted that user's own employer back at
  // him, mangled. An example is a specimen; it cannot carry anyone's nouns.
  const forbidden = /\b(Capgemini|Zaggle|Accenture|Sanofi|GCC|EMEA|MaaS)\b/
  for (const [category, e] of Object.entries(CHECK_EXPLAINERS)) {
    assert.doesNotMatch(e.example.before, forbidden, `${category}.before names a real employer`)
    assert.doesNotMatch(e.example.after, forbidden, `${category}.after names a real employer`)
  }
})

test("an example that collides with the CV in front of the user is dropped", () => {
  // Belt to the neutral-copy braces: whatever anyone authors next, it can never
  // appear under a line it is a verbatim copy of.
  const stolen = CHECK_EXPLAINERS.unquantified.example.before
  const cv = cvWith([stolen, "Responsible for the handover notes."])
  const issues = buildIssues({
    cv,
    fixes: buildFixes(cv, runContentChecks(cv, new Set())),
    atsChecks: [],
  })
  const onStolenLine = issues.filter(i => i.fix?.bulletText === stolen)
  assert.ok(onStolenLine.length > 0, "the copied line must still raise its own fixes")
  for (const i of onStolenLine.filter(x => x.fix?.category === "unquantified")) {
    assert.equal(i.brief.example, undefined, "an example that quotes this CV must not render")
  }
})

test("a spelled-out number is a number", () => {
  // "Built Capability Maturity Frameworks (with five maturity levels)" was told
  // to put a number on a line that has one. A blocking claim that is visibly
  // wrong costs belief in every other row.
  const withWords = cvWith([
    "Built Capability Maturity Frameworks with five maturity levels to assess the platform.",
  ])
  assert.equal(
    runContentChecks(withWords, new Set()).filter(f => f.category === "unquantified").length,
    0,
  )
  // ...but "one" stays out of the vocabulary: it is an article far more often
  // than a count, and a false negative costs less than a false positive.
  const withOne = cvWith(["Worked as one of the leads on the platform team."])
  assert.equal(
    runContentChecks(withOne, new Set()).filter(f => f.category === "unquantified").length,
    1,
  )
})

test("a line with two fixes opens the one that was clicked, and says so", () => {
  const src = code("components/cv/builder/workstation-shell.tsx")
  // Keying the open card on the LINE meant a specific rail row silently opened
  // whichever fix came first, with no way to reach the other.
  assert.match(src, /const \[openFixId, setOpenFixId\]/)
  assert.match(src, /fixes\.find\(f => f\.id === openFixId\)/)
  assert.doesNotMatch(src, /useState<string \| null>\(null\)\s*\n\s*const openFix = openIid/)
  // And the card names its position, so "2 fixes" and a one-fix card stop
  // contradicting each other.
  assert.match(src, /const siblings = openFix/)
  assert.match(code("components/cv/builder/cv-line-fix.tsx"), /on this line/)
})

test("the mark on the line follows the brief being read", () => {
  const src = code("components/cv/builder/offender-text.tsx")
  assert.match(src, /active\?: readonly string\[\]/)
  assert.match(src, /is-active/)
  assert.match(code("components/cv/builder/cv-line-row.tsx"), /markOffenders\(text, verdict\.offenders, activeOffenders\)/)
})

// ── 2026-08-26 audit: what the fix-keying change quietly broke ───────────────

test("a deep-linked line still opens a rewrite when it has no fix", () => {
  // The score map's "rewrite the line that proves this skill" picks a line for
  // the evidence it CARRIES, not for a defect — so it is often a clean line.
  // Keying the open card on a FIX made that entry point resolve to nothing.
  const src = code("components/cv/builder/workstation-shell.tsx")
  assert.match(src, /openBareIid/)
  assert.match(src, /setOpenBareIid\(named \? null : requestOpenIid\)/)
  assert.match(src, /const openIid = openFix\?\.iid \?\? openBareIid/)
  // ...and that path mounts the rewrite directly: no defect, so no brief.
  assert.match(src, /makeFetcher\(text, null\)/)
})

test("the apply modal's fix count goes to the fixes", () => {
  // "3 fixes left →" closed the modal and left the user wherever they were.
  const src = code("components/cv/builder/playground-view.tsx")
  const at = src.indexOf("onBackToFixes")
  assert.notEqual(at, -1)
  assert.match(src.slice(at, at + 200), /tab: "fixes"/)
})

// MATCH1 (Shivam, 2026-11-30): "Match" is the judge's number, on the card and in
// Apply. The CV page counts asks proved, and no CV issue subtracts from it.
test("the CV page counts asks proved; only the judge's number is called Match", () => {
  const header = code("components/cv/builder/playground-header.tsx")
  assert.match(header, /asks proved/)
  assert.doesNotMatch(header, /\/100 · Match/)
  const model = code("components/cv/builder/use-playground-model.ts")
  assert.match(model, /asksProved\(coverageCounts\)/)
  assert.doesNotMatch(model, /penalty/i)
  const view = code("components/cv/builder/playground-view.tsx")
  assert.match(view, /match=\{m\.application\?\.match_score \?\? null\}/)
  const modal = code("components/cv/builder/apply-modal.tsx")
  assert.doesNotMatch(modal, /match for this job|raised in playground/)
})
