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

it("avoids create and pipe bindings across module and parameter scopes", async () => {
  const source = `create = (n: Number) => n + 1
create1 = 2
pipe1 = 3
base = { user: { value: 0 } }
export changed = { ...base, user.value: create(create1) }
export apply = (pipe: Number) => 5 |> (_ + pipe + pipe1)`;
  await expectNoDiagnostics(source, "helper-names.fun");
});
it("keeps a create parameter visible in nested updates and mut stages", async () => {
  const source = `base = { user: { value: 0 } }
export update = (create: Number) => { ...base, user.value: create }
export append = (create: Number) =>
  [1] |> mut (draft) =>
    draft.push(create)
    draft`;
  await expectNoDiagnostics(source, "local-create.fun");
});

it("preserves outer dbg labels in direct calls and pipelines", async () => {
  const logged: unknown[][] = [];
  const { direct, piped } = await execute(
    `__v = "score"
__v1 = "!"
export direct = dbg(__v, 3)
export piped = 5 |> dbg(__v + __v1)`,
    { scope: { console: { log: (...args: unknown[]) => logged.push(args) } } },
  );
  expect([direct, piped]).toEqual([3, 5]);
  expect(logged).toEqual([
    ["score", 3],
    ["score!", 5],
  ]);
});
