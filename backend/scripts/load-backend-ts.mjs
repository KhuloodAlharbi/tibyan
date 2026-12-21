// Lets plain Node run the backend's TypeScript the way Next does: it transpiles
// .ts files, resolves imports written without ".ts", and ignores "server-only".
// Used by the report tests and the report integration script.

import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";

const ts = createRequire(new URL("../../frontend/package.json", import.meta.url))("typescript");

/** replacements: import specifier -> JavaScript source to use instead */
export function loadBackendTs(replacements = {}) {
  const stubs = { "server-only": "", ...replacements };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in stubs) return { url: `stub:${specifier}`, shortCircuit: true };
      if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) {
        const url = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(url)) return { url: url.href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith("stub:")) {
        return { format: "module", source: stubs[url.slice("stub:".length)], shortCircuit: true };
      }
      if (!url.endsWith(".ts")) return nextLoad(url, context);
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    },
  });
}
