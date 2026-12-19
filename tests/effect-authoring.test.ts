import { it, expect } from "vitest";
import { typeCheck } from "./helpers/index.js";

it("detects defect conversion and discarded errors in calls and pipelines", async () => {
  const source = `import { Effect } from "effect"
export first = (v: Effect<Number, String>) => Effect.orDie(v)
export second = (v: Effect<Number, String>) => v |> orDie
export ignored = (v: Effect<Number, String>) => v |> Effect.ignore
export silent = (v: Effect<Number, String>) => v |> Effect.catch((err) => Effect.succeed(0))
export handled = (v: Effect<Number, String>) => v |> Effect.catch((err) => Effect.succeed(err))
export custom = (orDie: (n: Number) => Number) => 1 |> orDie`;
  const r = await typeCheck(source, "rules.fun", {
    ruleSettings: { strict: true, noOrDie: "error" },
  });
  expect(
    r.diagnostics
      .filter((d) => d.diagnosticCode === "FS_NO_OR_DIE")
      .map((d) => [d.line, d.category]),
  ).toEqual([
    [2, "error"],
    [3, "error"],
  ]);
  expect(
    r.diagnostics
      .filter((d) => d.diagnosticCode === "FS_NO_SWALLOWED_ERRORS")
      .map((d) => [d.line, d.category]),
  ).toEqual([
    [4, "warning"],
    [5, "warning"],
  ]);
});
