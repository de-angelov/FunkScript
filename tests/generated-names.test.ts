import { expect, it } from "vitest";
import { clamp } from "es-toolkit";
import { execute, expectNoDiagnostics } from "./helpers/compiler.js";

it("keeps explicit placeholders and data-last calls distinct from outer bindings", async () => {
  const source = `__p = 10
__p1 = 2
export sumValue = 5 |> (_ + __p)
export bounded = 20 |> clamp(0, __p)
export chained = 5 |> (_ + __p) |> (_ * __p1)`;
  const result = await execute(source, { scope: { clamp } });
  expect(result).toEqual({ sumValue: 15, bounded: 10, chained: 30 });
  await expectNoDiagnostics(source, "placeholder-names.fun");
});
