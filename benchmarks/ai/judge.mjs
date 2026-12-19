import { Effect } from "effect";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { tasks } from "./tasks.mjs";
const [, , file, id] = process.argv;
const [, , cases, kind] = tasks.find((t) => t[0] === id);
const { solve } = await import(pathToFileURL(file));
assert.equal(typeof solve, "function");
for (const [input, expected] of cases) {
  const original = structuredClone(input);
  let actual = solve(input);
  if (kind === "effect") {
    assert.ok(Effect.isEffect(actual), "Expected an Effect");
    actual = await Effect.runPromise(actual);
  }
  if (kind === "jsx") actual = [actual.type, actual.props.children];
  assert.deepStrictEqual(input, original, "input mutated");
  assert.deepStrictEqual(actual, expected);
}
console.log("BENCHMARK_OK");
