import { compileString } from "../../dist/compiler.js";
import { Effect } from "effect";
import {
  typeCheckVirtualFiles,
  createTypeCheckCache,
} from "../../dist/compiler/check.js";
import { auditEscapeHatches } from "../../dist/compiler/escape-audit.js";
import { transformSync } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const [, , input, output] = process.argv;
const source = readFileSync(input, "utf8");
const jsx = input.endsWith(".funx");
const file = resolve(jsx ? "answer.funx" : "answer.fun");
const cache = createTypeCheckCache();
const result = await Effect.runPromise(
  typeCheckVirtualFiles({ [file]: source }, { cache }),
);
const errors = result.diagnostics
  .filter((d) => d.category === "error")
  .map((d) => ({
    code: d.diagnosticCode ?? d.code,
    line: d.line,
    message: d.message,
  }));
// Some modules (including JSX) can be checked without a cache entry.
let compiled = cache.compiledFiles.get(file)?.compiled;
if (!compiled && result.success) {
  compiled = await Effect.runPromise(compileString(source, file));
}
let escapes = null;
if (compiled) escapes = auditEscapeHatches(source, file).counts;
if (result.success) {
  const ts = compiled.typescript;
  writeFileSync(
    output,
    transformSync(ts, {
      loader: jsx ? "tsx" : "ts",
      jsx: "automatic",
      format: "esm",
    }).code,
  );
}
console.log(
  JSON.stringify({
    compiled: !!compiled,
    checked: result.success,
    errors,
    escapes,
  }),
);
