#!/usr/bin/env bash
# Copy lint for drafts (marketing/BRAND.md, "Before anything goes out").
#
# Scans a markdown draft for:
#   1. Banned vocab (Forge, Intel, Mission Control, Ninja Name, etc.)
#   2. AI-slop patterns (rapidly evolving, In conclusion, embark on a journey, …)
#   3. Banned hype words (revolutionize, disrupt, game-changer, …)
#   4. Em-dash count > 2 per paragraph
#
# Usage: bash lint-vocab.sh path/to/draft.md
#
# Exits 0 on clean, 1 on violations.

set -u
FILE="${1:-}"

red()    { printf '\033[0;31m%s\033[0m\n' "$1"; }
yellow() { printf '\033[0;33m%s\033[0m\n' "$1"; }
green()  { printf '\033[0;32m%s\033[0m\n' "$1"; }

if [[ -z "$FILE" ]]; then
  red "Usage: bash lint-vocab.sh path/to/draft.md"
  exit 2
fi

if [[ ! -f "$FILE" ]]; then
  red "File not found: $FILE"
  exit 2
fi

EXIT=0

# ── Banned vocab (post-PR2 vocab swap) ──────────────────────────────────
# Match as whole words, case-insensitive, but allow the file itself to document
# them by skipping lines starting with `>` (block quotes) and headers under
# "## What's banned" type sections.
echo "── Check 5-iv.1: banned vocab ─────────────────────────────────────────"
# Parallel arrays for bash 3.2 compatibility (macOS default).
BANNED_TERMS=("Forge" "Intel" "Mission Control" "Ninja Name")
REPLACEMENTS=("Practice" "Live Job Data" "Tackle Today" "Public Name")

VOCAB_HITS=0
for i in 0 1 2 3; do
  term="${BANNED_TERMS[$i]}"
  replacement="${REPLACEMENTS[$i]}"
  if grep -nEi "\\b${term}\\b" "$FILE" >/dev/null 2>&1; then
    HITS=$(grep -nEi "\\b${term}\\b" "$FILE" | head -3)
    red "  ✗ '$term' → use '$replacement'"
    echo "$HITS" | sed 's/^/    /'
    VOCAB_HITS=$((VOCAB_HITS + 1))
  fi
done

if [[ $VOCAB_HITS -gt 0 ]]; then
  EXIT=1
else
  green "✓ Banned vocab clean"
fi

# ── AI-slop patterns ───────────────────────────────────────────────────
echo ""
echo "── Check 5-iv.2: AI-slop transitions / phrases ────────────────────────"
SLOP_PATTERNS=(
  "In conclusion,"
  "In summary,"
  "To wrap up,"
  "It is worth noting that"
  "It should be noted that"
  "rapidly evolving"
  "ever-changing landscape"
  "embark on a journey"
  "at the end of the day"
  "the bottom line is"
  "hope this finds you well"
  "Just wanted to"
  "we believe"
  "we are committed to"
  "we are thrilled"
  "we are excited to"
  "we are humbled"
  "we are proud"
)
SLOP_HITS=0
for pat in "${SLOP_PATTERNS[@]}"; do
  if grep -nFi "$pat" "$FILE" >/dev/null 2>&1; then
    red "  ✗ AI-slop pattern: '$pat'"
    grep -nFi "$pat" "$FILE" | head -2 | sed 's/^/    /'
    SLOP_HITS=$((SLOP_HITS + 1))
  fi
done

# Sentence-start slop
SLOP_STARTS=("Indeed," "Furthermore," "Moreover," "Buckle up.")
for pat in "${SLOP_STARTS[@]}"; do
  # grep for the pattern after a sentence boundary
  if grep -nE "(^|[.!?]\s+)${pat}" "$FILE" >/dev/null 2>&1; then
    red "  ✗ Sentence-start slop: '$pat'"
    grep -nE "(^|[.!?]\s+)${pat}" "$FILE" | head -2 | sed 's/^/    /'
    SLOP_HITS=$((SLOP_HITS + 1))
  fi
done

if [[ $SLOP_HITS -gt 0 ]]; then
  EXIT=1
else
  green "✓ AI-slop clean"
fi

# ── Hype words (as verbs about the product) ────────────────────────────
echo ""
echo "── Check 5-iv.3: hype words ───────────────────────────────────────────"
HYPE_WORDS=(
  "revolutionize"
  "revolutionary"
  "disrupt"
  "disruptive"
  "game-changer"
  "game-changing"
  "groundbreaking"
  "best-in-class"
  "industry-leading"
  "world-class"
  "cutting-edge"
  "next-generation"
  "first-of-its-kind"
  "synergy"
  "leverage as a verb"
)
HYPE_HITS=0
for word in "${HYPE_WORDS[@]}"; do
  if grep -nEi "\\b${word}\\b" "$FILE" >/dev/null 2>&1; then
    red "  ✗ Hype word: '$word'"
    grep -nEi "\\b${word}\\b" "$FILE" | head -2 | sed 's/^/    /'
    HYPE_HITS=$((HYPE_HITS + 1))
  fi
done

if [[ $HYPE_HITS -gt 0 ]]; then
  EXIT=1
else
  green "✓ Hype words clean"
fi

# ── Em-dash count per paragraph ────────────────────────────────────────
echo ""
echo "── Check 5-iv.4: em-dash density (max 2 per paragraph) ────────────────"
# Split file into paragraphs (blank-line separated), count em-dashes per para.
# Using awk: paragraph ends on blank line, count "—" occurrences.
EMDASH_HITS=$(awk '
  BEGIN { p = 0; line_no = 0 }
  /^[[:space:]]*$/ {
    if (count > 2) print "Paragraph ending at line " prev_line ": " count " em-dashes"
    count = 0; p++; next
  }
  {
    line_no++
    n = gsub(/—/, "—")    # gsub returns count of replacements
    count += n
    prev_line = NR
  }
  END {
    if (count > 2) print "Paragraph ending at line " prev_line ": " count " em-dashes"
  }
' "$FILE")

if [[ -n "$EMDASH_HITS" ]]; then
  red "  ✗ Em-dash overload (>2 per paragraph):"
  echo "$EMDASH_HITS" | sed 's/^/    /'
  EXIT=1
else
  green "✓ Em-dash density OK"
fi

# ── Summary ────────────────────────────────────────────────────────────
echo ""
if [[ $EXIT -eq 0 ]]; then
  green "── All vocab checks PASSED ────────────────────────────────────────────"
else
  red "── Vocab checks FAILED · revise draft and re-run ──────────────────────"
fi

exit $EXIT
