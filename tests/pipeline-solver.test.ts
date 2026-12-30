import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import { compileString } from "../src/compiler.js";

describe("Pipeline fixed-point constraint solver", () => {
  it("converges across chains longer than 4 dependent pipeline bindings", async () => {
    const source = `
export run = (items: Array<String>) =>
  a = items |> map((s) => s |> trim)
  b = a |> filter((s) => s #! "")
  c = b |> map((s) => s |> toLowerCase)
  d = c |> dedupe
  e = d |> map((s) => "{s}!")
  f = e |> join(", ")
  => f
`;
    const result = await Effect.runPromise(
      compileString(source, "chain.fun", { sourcemap: false }),
    );
    expect(result.typescript).toContain("Array.map");
    expect(result.typescript).toContain("String.trim");
    expect(result.typescript).toContain("Array.filter");
    expect(result.typescript).toContain("String.toLowerCase");
    expect(result.typescript).toContain("Array.dedupe");
    expect(result.typescript).toContain("Array.join");
  });

  it("reports ambiguity diagnostics without silent unresolved results", async () => {
    const source = `
export bad = (x: Unknown) => x |> map((v) => v)
`;
    await expect(
      Effect.runPromise(compileString(source, "ambiguous.fun")),
    ).rejects.toThrow(/ambiguous|qualify|map/i);
  });
});
