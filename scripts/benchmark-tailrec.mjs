// Run after npm run build. Time the generated loop separately from compilation.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { transform } from "esbuild";
import { Effect } from "effect";
import { compileString } from "../dist/index.js";

const source = `export tailrec count = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => count(n - 1, total + 1)`;
const { typescript } = await Effect.runPromise(
  compileString(source, "counter.fun"),
);
const { code } = await transform(typescript, {
  loader: "ts",
  format: "cjs",
  target: "es2022",
});
const module = { exports: {} };
new Function("module", "require", code)(module, createRequire(import.meta.url));
const { count } = module.exports;
const iterations = 1_000_000;
assert.equal(count(10000, 0), 10000);
const timings = [];
for (let run = 0; run < 7; run++) {
  const start = performance.now();
  const result = count(iterations, 0);
  timings.push(performance.now() - start);
  assert.equal(result, iterations);
}
timings.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    iterations,
    runs: timings.length,
    medianMs: timings[3],
    node: process.version,
  }),
);
