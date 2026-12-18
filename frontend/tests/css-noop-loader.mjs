/**
 * CSS no-op loader for Node's `tsx --test` runner (ADR-0028, spec #77 C1).
 *
 * Next.js bundles `.css` imports automatically, whereas Node's module loader
 * throws ERR_UNKNOWN_FILE_EXTENSION or SyntaxError on `import "./foo.css"`.
 *
 * Two runtime seams must be adapted because `frontend/package.json` is CJS by
 * default and `tsx` compiles `.ts`/`.tsx` imports into CommonJS `require()`:
 *   1. CommonJS seam (`createRequire().extensions[".css"]`): required on Node
 *      20 (GitHub Actions) where `module.registerHooks` is absent and
 *      `module.register` only intercepts ESM `import`.
 *   2. ESM seam (`registerHooks` on Node >=22.15, `register` on Node 20.6–22.14).
 */
import * as nodeModule from "node:module"

const CSS_EXT = /\.css(?:\?.*)?$/

// CommonJS seam — prevents Node 20's CJS loader from falling back to `.js`
// parsing when `tsx` compiles `import "./foo.css"` to `require("./foo.css")`.
const cjsRequire = nodeModule.createRequire(import.meta.url)
if (cjsRequire.extensions && !cjsRequire.extensions[".css"]) {
  cjsRequire.extensions[".css"] = (mod) => {
    mod.exports = {}
  }
}

if (typeof nodeModule.registerHooks === "function") {
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (CSS_EXT.test(specifier)) {
        return {
          url: new URL(specifier, context.parentURL).href,
          shortCircuit: true,
        }
      }
      return nextResolve(specifier, context)
    },
    load(url, context, nextLoad) {
      if (CSS_EXT.test(url)) {
        return {
          format: "module",
          source: "export default {}",
          shortCircuit: true,
        }
      }
      return nextLoad(url, context)
    },
  })
} else if (typeof nodeModule.register === "function") {
  // Fallback for Node 20.6–22.14 where synchronous `registerHooks` is absent.
  const hookSource = `
    const CSS_EXT = /\\.css(?:\\?.*)?$/
    export async function resolve(specifier, context, nextResolve) {
      if (CSS_EXT.test(specifier)) {
        return { url: new URL(specifier, context.parentURL).href, shortCircuit: true }
      }
      return nextResolve(specifier, context)
    }
    export async function load(url, context, nextLoad) {
      if (CSS_EXT.test(url)) {
        return { format: "module", source: "export default {}", shortCircuit: true }
      }
      return nextLoad(url, context)
    }
  `
  nodeModule.register(`data:text/javascript,${encodeURIComponent(hookSource)}`)
}
