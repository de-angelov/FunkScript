import { typeCheckSource } from "../src/compiler/check.js";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { execute } from "./helpers/compiler.js";

it.each(["", "  => { x }\n"])(
  "runs every discarded parallel task and hides its result with return %j",
  async (tail) => {
    const calls: string[] = [];
    const task = (name: string) =>
      Effect.sync(() => {
        calls.push(name);
        return name;
      });
    const result = await execute(
      `export run = par {
  _ <- task("first")
  _ <- task("second")
  x <- task("value")
${tail}}`,
      { scope: { task } },
    );
    expect(await Effect.runPromise(result.run)).toEqual({ x: "value" });
    expect(calls.sort()).toEqual(["first", "second", "value"]);
  },
);

it("returns an empty record when all parallel effects are discarded", async () => {
  const result = await execute(
    "export run = par {\n  _ <- Effect.succeed(1)\n}",
  );
  expect(await Effect.runPromise(result.run)).toEqual({});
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

it.each(["effect", "par"])(
  "handles discards and destructured binds in %s",
  async (block) => {
    const result = await execute(`export run = ${block} {
  _ <- Effect.succeed(0)
  { value } <- Effect.succeed({ value: 42 })
  => value
}`);
    expect(await Effect.runPromise(result.run)).toBe(42);
  },
);

it("type-checks default parallel execution with locals and discarded tasks", async () => {
  const result = await Effect.runPromise(
    typeCheckSource(
      `import { Effect } from "effect"
export run = par {
  x = 1
  _ <- Effect.succeed(2)
  _ <- Effect.succeed(3)
  y <- Effect.succeed(x)
  => { x, y }
}`,
      "parallel-scope.fun",
    ),
  );
  expect(result.diagnostics).toEqual([]);
});

it.each([
  ["", 3],
  [" (2)", 2],
] as const)(
  "limits parallel tasks according to par%s",
  async (limit, expected) => {
    let active = 0,
      peak = 0;
    const task = () =>
      Effect.promise(async () => {
        peak = Math.max(peak, ++active);
        await new Promise((resolve) => setTimeout(resolve, 25));
        active--;
      });
    const result = await execute(
      `export run = par${limit} {
  _ <- task()
  _ <- task()
  _ <- task()
}`,
      { scope: { task } },
    );
    await Effect.runPromise(result.run);
    expect(peak).toBe(expected);
  },
);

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
