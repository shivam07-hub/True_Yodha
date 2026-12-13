/**
 * CSS no-op loader for Node's `tsx --test` runner (ADR-0028).
 *
 * Next.js bundles `.css` imports automatically, whereas Node's module loader
 * throws ERR_UNKNOWN_FILE_EXTENSION on `import "./foo.css"`. Stubbing CSS
 * imports here lets `frontend/tests/*.test.tsx` import and render any React
 * component directly through its module interface instead of falling back to
 * `fs.readFileSync` source greps.
 */
import * as nodeModule from "node:module"

const CSS_EXT = /\.css(?:\?.*)?$/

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
