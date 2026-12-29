import { setImmediate as nextTurn } from "node:timers/promises";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { execute, expectNoDiagnostics } from "./helpers/compiler.js";

it("runs discarded tasks and hides their results for implicit, explicit and empty returns", async () => {
  const calls: string[] = [];
  const task = (name: string) =>
    Effect.sync(() => {
      calls.push(name);
      return name;
    });
  const tasks = `  _ <- task("first")
  _ <- task("second")`;
  const runs = await execute(
    `export implicit = par {
${tasks}
  x <- task("value")
}
export explicit = par {
${tasks}
  x <- task("value")
  => { x }
}
export empty = par {
${tasks}
}`,
    { scope: { task } },
  );
  for (const name of ["implicit", "explicit", "empty"]) {
    calls.length = 0;
    expect(await Effect.runPromise(runs[name]), name).toEqual(
      name === "empty" ? {} : { x: "value" },
    );
    expect(calls.sort(), name).toEqual(
      name === "empty" ? ["first", "second"] : ["first", "second", "value"],
    );
  }
});

it("propagates failures from discarded effects in both block kinds", async () => {
  const runs = await execute(`export sequential = effect {
  _ <- Effect.fail("discard failed")
  => 42
}
export parallel = par {
  _ <- Effect.fail("discard failed")
  answer <- Effect.succeed(42)
}`);
  for (const name of ["sequential", "parallel"])
    expect(await Effect.runPromise(Effect.flip(runs[name])), name).toBe(
      "discard failed",
    );
});

it("makes parallel locals available to tasks and the result once per run", async () => {
  let runs = 0;
  const result = await execute(
    `export run = par {
  x = next()
  y <- Effect.succeed(x)
  => { x, y }
}`,
    { scope: { next: () => ++runs } },
  );
  expect(runs).toBe(0);
  expect(await Effect.runPromise(result.run)).toEqual({ x: 1, y: 1 });
  expect(await Effect.runPromise(result.run)).toEqual({ x: 2, y: 2 });
});

it("keeps local declarations out of implicit parallel results", async () => {
  const result = await execute(`export run = effect {
  values <- par {
    x = 1
    y <- Effect.succeed(x)
  }
  => values
}`);
  expect(await Effect.runPromise(result.run)).toEqual({ y: 1 });
});

it("handles discards and destructured binds in effect and par", async () => {
  const body = `{
  _ <- Effect.succeed(0)
  { value } <- Effect.succeed({ value: 42 })
  => value
}`;
  const runs = await execute(`export sequential = effect ${body}
export parallel = par ${body}`);
  for (const name of ["sequential", "parallel"])
    expect(await Effect.runPromise(runs[name]), name).toBe(42);
});

it("type-checks default parallel execution with locals and discarded tasks", async () => {
  await expectNoDiagnostics(
    `import { Effect } from "effect"
export run = par {
  x = 1
  _ <- Effect.succeed(2)
  _ <- Effect.succeed(3)
  y <- Effect.succeed(x)
  => { x, y }
}`,
    "parallel-scope.fun",
  );
});

it("honors serial, bounded, oversized and default parallel limits", async () => {
  const cases = [
    ["", 3],
    [" (1)", 1],
    [" (2)", 2],
    [" (5)", 3],
  ] as const;
  let active = 0,
    peak = 0,
    completed = 0;
  const task = () =>
    Effect.promise(async () => {
      peak = Math.max(peak, ++active);
      await nextTurn();
      active--;
      completed++;
    });
  const source = cases
    .map(
      ([limit], i) => `export run${i} = par${limit} {
  _ <- task()
  _ <- task()
  _ <- task()
}`,
    )
    .join("\n");
  const runs = await execute(source, { scope: { task } });
  for (const [i, [limit, expected]] of cases.entries()) {
    peak = completed = 0;
    await Effect.runPromise(runs["run" + i]);
    expect({ peak, active, completed }, "par" + limit).toEqual({
      peak: expected,
      active: 0,
      completed: 3,
    });
  }
});

it.each(["", "  __funkscriptParResult = 99\n"])(
  "preserves captured names in destructured parallel results with local %j",
  async (local) => {
    const result =
      await execute(`${local ? "" : "__funkscriptParResult = 99\n"}export run = par {
${local}  { x } <- Effect.succeed({ x: 1 })
  => __funkscriptParResult
}`);
    expect(await Effect.runPromise(result.run)).toBe(99);
  },
);

it("preserves __proto__ as an own field on records and parallel results", async () => {
  const { plain, run } = await execute(`export plain = { __proto__: 42 }
export run = par {
  __proto__ <- Effect.succeed(42)
}`);
  for (const value of [plain, await Effect.runPromise(run)]) {
    expect(Object.keys(value)).toEqual(["__proto__"]);
    expect(value["__proto__"]).toBe(42);
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  }
});

it("keeps implicit parallel results independent of task order and synthetic keys", async () => {
  const tasks = [
    "__funkscriptPar0 <- Effect.succeed(11)",
    "{ __funkscriptPar1 } <- Effect.succeed({ __funkscriptPar1: 22 })",
    "_ <- tick()",
  ];
  const cases = tasks.flatMap((first) => {
    const rest = tasks.filter((t) => t !== first);
    return [
      [first, ...rest],
      [first, ...rest.reverse()],
    ];
  });
  let ticks = 0;
  const source = cases
    .map(
      (steps, i) => `export run${i} = par {
  ${steps.join("\n  ")}
}`,
    )
    .join("\n");
  const runs = await execute(source, {
    scope: { tick: () => Effect.sync(() => ++ticks) },
  });
  for (const [i, steps] of cases.entries()) {
    expect(await Effect.runPromise(runs["run" + i]), steps.join("\n")).toEqual({
      __funkscriptPar0: 11,
      __funkscriptPar1: 22,
    });
  }
  expect(ticks).toBe(cases.length);
});
