import { Effect, Option } from "effect";
import { expect, it } from "vitest";
import { clamp, kebabCase, sum } from "es-toolkit";
import {
  compileAndRun,
  execute,
  expectNoDiagnostics,
} from "./helpers/compiler.js";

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
  const { changed, apply } = await execute(source);
  expect(changed.user.value).toBe(3);
  expect(apply(10)).toBe(18);
});
it("keeps a create parameter visible in nested updates and mut stages", async () => {
  const source = `base = { user: { value: 0 } }
export update = (create: Number) => { ...base, user.value: create }
export append = (create: Number) =>
  [1] |> mut (draft) =>
    draft.push(create)
    draft`;
  await expectNoDiagnostics(source, "local-create.fun");
  const { update, append } = await execute(source);
  expect(update(4).user.value).toBe(4);
  expect(append(2)).toEqual([1, 2]);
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

it.each([
  ["effect", "pipe"],
  ["effect/Function", "runPipe"],
])("reuses an existing pipe import from %s", async (module, name) => {
  const spec = name === "pipe" ? "pipe" : "pipe as " + name;
  const { typescript, exports } =
    await compileAndRun(`import { ${spec} } from "${module}"
export answer = 5 |> (_ + 1)`);
  expect(typescript.match(/import .*from "effect(?:\/Function)?";/g)).toEqual([
    `import { ${spec} } from "${module}";`,
  ]);
  expect(exports.answer).toBe(6);
});
it("does not reuse an imported pipe inside a scope that shadows it", async () => {
  const { answer, apply } = await execute(
    `import { pipe } from "effect"
export answer = 5 |> (_ + 1)
export apply = (pipe: Number) => 5 |> (_ + pipe)`,
    { compileOptions: { banShadowing: false } },
  );
  expect(answer).toBe(6);
  expect(apply(10)).toBe(15);
});

it("keeps qualified toolkit stages separate from user functions", async () => {
  const source = `clamp1 = 2
export limit = (clamp: (a: Number, b: Number, c: Number) => Number) => 15 |> Math.clamp(0, 10)
export answer = limit((a: Number, b: Number, c: Number) => 999)
slug = (value: String) => "local"
sum = (values: Array<Number>) => 0
export label = "Hello World" |> String.slug
export total = [1, clamp1] |> Math.sum
export custom = slug("Hello World")`;
  await expectNoDiagnostics(source, "qualified-stage.fun");
  const { answer, label, total, custom } = await execute(source, {
    scope: { clamp, kebabCase, sum },
  });
  expect({ answer, label, total, custom }).toEqual({
    answer: 10,
    label: "hello-world",
    total: 3,
    custom: "local",
  });
});

it("keeps Effect parameters separate from generated effect and par operations", async () => {
  const source = `import { Effect as Effect1 } from "effect"
value = (n: Number) => Effect1.succeed(n)
export go = (Effect: Number) => effect {
  => Effect
}
export parallel = (Effect: Number) => par {
  x <- value(Effect)
  => x
}
export evaluate = (Effect: Number) => value(Effect) |> map((n: Number) => n + 1)`;
  await expectNoDiagnostics(source, "effect-parameter.fun");
  const { go, parallel, evaluate } = await execute(source);
  expect(await Effect.runPromise(go(3))).toBe(3);
  expect(await Effect.runPromise(parallel(5))).toBe(5);
  expect(await Effect.runPromise(evaluate(6))).toBe(7);
});

it("logs through the host console with shadowed console and globalThis parameters", async () => {
  const source = `console1 = 1
export show = (console: Number, globalThis: Number) => (console + globalThis + console1) |> dbg(console)
export tap = (console: Number) => console |> dbg
export direct = (console: Number) => dbg(console)`;
  await expectNoDiagnostics(source, "dbg-parameter.fun");
  const logged: unknown[][] = [];
  const { show, tap, direct } = await execute(source, {
    scope: { hostConsole: { log: (...args: unknown[]) => logged.push(args) } },
  });
  expect([show(2, 2), tap(3), direct(4)]).toEqual([5, 3, 4]);
  expect(logged).toEqual([[2, 5], [3], [4]]);
});

it("keeps outer values visible inside Effect match and catch pipelines", async () => {
  const source = `error Missing = { message: String }
__effectInput = 41
__catchInput = 42
export inspect = (value: Effect<Number, String>) =>
  value |> match
    | Failure(err) => 0
    | Success(n) => __effectInput
export recover = (value: Effect<Number, Missing>) =>
  value |> catch
    | Missing => Effect.succeed(__catchInput)`;
  await expectNoDiagnostics(source, "handler-capture.fun");
  const { inspect, recover } = await execute(source);
  expect(Effect.runSync(inspect(Effect.succeed(2)))).toBe(41);
  expect(
    Effect.runSync(recover(Effect.fail({ _tag: "Missing", message: "x" }))),
  ).toBe(42);
});

it.each([
  ["__match0 = 45\n__match1 = 1", "n", 45],
  ["", "__match0", 2],
])(
  "keeps nested bindings distinct from pattern temporaries with %s and %s",
  async (outer, binding, expected) => {
    const source = `schema Box<A> =
  | Full(value: A)
  | Empty
${outer}
export answer = match Full(Full(2))
  | Full(Full(${binding})) => __match0
  | _ => 0`;
    await expectNoDiagnostics(source, "pattern-capture.fun");
    expect((await execute(source)).answer).toBe(expected);
  },
);

it.each(["Option as Effect", "type Effect"])(
  "keeps the Effect runtime distinct from %s",
  async (specifier) => {
    const source = `import { ${specifier} } from "effect"
export answer = effect {
  => 43
}`;
    await expectNoDiagnostics(source, "runtime-import.fun");
    for (const modularEffectImports of [false, true]) {
      const { answer } = await execute(source, {
        compileOptions: { modularEffectImports },
      });
      expect(Effect.runSync(answer)).toBe(43);
    }
  },
);

it("reuses a visible Effect namespace and preserves a shadowing parameter", async () => {
  const source = `import { Effect as api } from "effect"
export outer = effect {
  => 1
}
export run = (api: Number) => effect {
  => api
}`;
  const { typescript, exports } = await compileAndRun(source, {
    compileOptions: { banShadowing: false },
  });
  expect(typescript).toContain("api.gen(");
  expect(Effect.runSync(exports.outer)).toBe(1);
  expect(Effect.runSync(exports.run(42))).toBe(42);
});

it("keeps js interop callable when parameters or module bindings use the adapter name", async () => {
  const source = `__funkscriptJs1 = 1
export run = (__funkscriptJs: Number) => js(__funkscriptJs + __funkscriptJs1)`;
  await expectNoDiagnostics(source, "js-parameter.fun");
  const { run } = await execute(source);
  expect(await Effect.runPromise(run(43))).toBe(44);
  const moduleSource = `__funkscriptJs = (n: Number) => 77
export answer = js(47)
export authored = __funkscriptJs(3)`;
  await expectNoDiagnostics(moduleSource, "js-binding.fun");
  const { answer, authored } = await execute(moduleSource);
  expect(await Effect.runPromise(answer)).toBe(47);
  expect(authored).toBe(77);
});

it("preserves explicit interop flags alongside a generated js adapter", async () => {
  const source = `import { jsInterop as __funkscriptJs } from "funkscript/js"
export authored = __funkscriptJs(() => 4, true)
export generated = js(42)`;
  const { authored, generated } = await execute(source);
  expect(await Effect.runPromise(authored)).toEqual(Option.some(4));
  expect(await Effect.runPromise(generated)).toBe(42);
});

it("logs through the runtime when both console and globalThis are module bindings", async () => {
  const source = `globalThis = 4
console = 3
export answer = dbg(console)
export sum = globalThis + console`;
  await expectNoDiagnostics(source, "dbg-module.fun");
  const logged: unknown[][] = [];
  const { answer, sum } = await execute(source, {
    scope: { hostConsole: { log: (...args: unknown[]) => logged.push(args) } },
  });
  expect([answer, sum]).toEqual([3, 7]);
  expect(logged).toEqual([[3]]);
});
