import type { CVStructured, CVVersion } from "@/lib/api"

/** The sections that make a payload a CV. `contact` is excluded: an identity
 *  header alone is what a failed or half-finished write looks like. Mirrors
 *  `_CONTENT_SECTIONS` in backend `cv_structured_shape.py`; both are held to
 *  `structured-contract.json`. */
export const CV_CONTENT_SECTIONS = [
  "summary", "education", "experience", "projects", "skills_line", "achievements", "certs",
] as const satisfies readonly (keyof CVStructured)[]

/** True when a payload is a CV we can show or edit, not an identity header.
 *  The one frontend answer to "do we have a CV?" — never truthiness. */
export function hasCvContent(value: CVStructured | null | undefined): value is CVStructured {
  if (!value) return false
  return CV_CONTENT_SECTIONS.some((key) => {
    const section = value[key]
    if (typeof section === "string") return section.trim().length > 0
    return Array.isArray(section) && section.length > 0
  })
}

export function latestBaseline(versions: CVVersion[] | undefined): CVVersion | null {
  return (versions ?? []).reduce<CVVersion | null>((best, version) => {
    if (version.kind !== "baseline_upload") return best
    if (best == null || version.user_version_number > best.user_version_number) return version
    return best
  }, null)
}
