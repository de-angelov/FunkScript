import * as Effect from "effect/Effect";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parse } from "../src/compiler.js";
import { runCoreExport } from "../src/semantic/interpreter.js";
import { execute } from "./helpers/index.js";

describe("Reference interpreter differential oracle", () => {
  it("matches compiled Effect runtime on schemas, mut, when guards, Option, and error/catch", async () => {
    const source = `
import { Effect, Option } from "effect"

export error BadValue = {
  code: Number
}

export schema Entry =
  | Single(v: Number)
  | Pair(a: Number, b: Number)

export schema Stats = {
  total: Number
  label: String
}

bumpTotal = (s: Stats, amount: Number): Stats =>
  s |> mut (d) =>
    d.total = d.total + amount

scoreEntry = (entry: Entry): Number =>
  match entry
    | Single(v) when v > 10 => v * 2
    | Single(v) => v
    | Pair(a, b) => a + b

export run = (n: Number, usePair: Boolean) => effect {
  _ <- match n < 0
    | true => Effect.fail(BadValue({ code: 42 }))
    | false => Effect.void
  entry = match usePair
    | true => Pair(n, 5)
    | false => Single(n)
  initial: Stats = { total: scoreEntry(entry), label: "ok" }
  updated = bumpTotal(initial, 3)
  tag = Option.some(updated.label)
    |> Option.map((s) => "{s}!")
    |> Option.getOrElse(() => "empty")
  => "{tag}:{updated.total}:{initial.total}"
}
  |> catch
    | BadValue(err) => Effect.succeed("err:{err.code}")
`;

    const parsed = await Effect.runPromise(parse(source, "oracle.fun"));
    const compiledMod = await execute(source);

    for (const [n, usePair] of [
      [-1, false],
      [4, false],
      [15, false],
      [7, true],
    ] as const) {
      const interp = runCoreExport(parsed.ast, "run", [n, usePair]);
      const compiled = await Effect.runPromise(compiledMod.run(n, usePair));
      expect(interp).toBe(compiled);
    }
  });

  it("matches compiled output on Array pipelines and deep tailrec", async () => {
    const source = `
tailrec sumTo = (n: Number, acc: Number): Number =>
  match n <= 0
    | true => acc
    | false => sumTo(n - 1, acc + n)

export pipeline = (xs: Array<Number>) =>
  xs
  |> map((x) => x * 2)
  |> filter((x) => x > 4)
  |> dedupe
  |> join("-")

export deepSum = (n: Number) => sumTo(n, 0)
`;
    const parsed = await Effect.runPromise(parse(source, "tailrec.fun"));
    const compiledMod = await execute(source);

    const xs = [1, 2, 3, 2, 4];
    expect(runCoreExport(parsed.ast, "pipeline", [xs])).toBe(
      compiledMod.pipeline(xs),
    );
    expect(runCoreExport(parsed.ast, "deepSum", [10000])).toBe(
      compiledMod.deepSum(10000),
    );
  });

  it("supports data-first Array.map/Effect.map calls and EffectControlFlowStatement", async () => {
    const source = `
import { Effect, Array as Arr } from "effect"

export run = (flag: Boolean) => effect {
  _ <- match flag
    | true => Effect.void
    | false => Effect.void
  mapped = Arr.map([1, 2, 3], (x) => x + 10)
  v <- Effect.map(Effect.succeed(mapped.length), (n) => n * 2)
  => v
}
`;
    const parsed = await Effect.runPromise(parse(source, "data-first.fun"));
    const compiledMod = await execute(source);
    expect(runCoreExport(parsed.ast, "run", [true])).toBe(
      await Effect.runPromise(compiledMod.run(true)),
    );
  });

  it("matches compiled Effect runtime on services, layers, and provide", async () => {
    const source = `
import { Effect } from "effect"

export service Adder = {
  add: (n: Number) => Effect<Number>
}

export AdderLive = Adder {
  add: (n: Number) => Effect.succeed(n + 10)
}

export main = effect {
  a <- Adder.add(5)
  adder <- Adder
  b <- adder.add(2)
  => a + b
}
  |> provide(AdderLive)
`;
    const parsed = await Effect.runPromise(parse(source, "service.fun"));
    const compiledMod = await execute(source);
    expect(runCoreExport(parsed.ast, "main")).toBe(
      await Effect.runPromise(compiledMod.main),
    );
  });

  it("supports pipeline placeholders (_) in reference interpreter", async () => {
    const source = `
sub = (a: Number, b: Number): Number => a - b

export calc = (x: Number): Number =>
  x |> sub(10, _)
`;
    const parsed = await Effect.runPromise(parse(source, "placeholder.fun"));
    const compiledMod = await execute(source);
    expect(runCoreExport(parsed.ast, "calc", [3])).toBe(compiledMod.calc(3));
  });

  it("supports OrPattern, ArrayPattern rest, IndexExpression, ShorthandEntry, and |>>", async () => {
    const source = `
import { Effect, Option } from "effect"

classify = (n: Number): String =>
  match n
    | 1 | 2 => "small"
    | _ => "other"

headTail = (xs: Array<Number>): Number =>
  match xs
    | [h, ...rest] => h + rest.length + (xs[0] |> Option.getOrElse(() => 0))
    | _ => 0

compute = (n: Number): Number => n + 1

export run = (n: Number, xs: Array<Number>) => effect {
  tag = classify(n)
  score = headTail(xs)
  res <- compute(n) |>> Effect.sync
  obj = { tag, score, res }
  => "{obj.tag}:{obj.score}:{obj.res}"
}
`;
    const parsed = await Effect.runPromise(parse(source, "patterns-extra.fun"));
    const compiledMod = await execute(source);

    for (const [n, xs] of [
      [1, [10, 20, 30]],
      [5, []],
    ] as const) {
      expect(runCoreExport(parsed.ast, "run", [n, [...xs]])).toBe(
        await Effect.runPromise(compiledMod.run(n, [...xs])),
      );
    }
  });

  it("matches compiled Effect runtime across fast-check generated programs", async () => {
    const intLit = fc.integer({ min: -10, max: 30 }).map((n) => String(n));
    const exprArb = fc.oneof(
      intLit,
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} + ${b})`),
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} - ${b})`),
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} * ${b})`),
      fc
        .tuple(intLit, intLit, intLit, intLit)
        .map(
          ([a, b, t, f]) =>
            `(match (${a} < ${b}) | true => ${t} | false => ${f})`,
        ),
    );

    const progArb = fc
      .tuple(
        exprArb,
        fc.array(fc.integer({ min: 0, max: 10 }), {
          minLength: 1,
          maxLength: 5,
        }),
        fc.integer({ min: 1, max: 5 }),
      )
      .map(
        ([expr, arr, factor]) => `import { Effect } from "effect"

export evalProg = () => effect {
  v <- Effect.succeed(${expr})
  xs = [${arr.join(", ")}]
    |> map((x) => x + ${factor})
    |> filter((x) => x >= 3)
  => v + xs.length
}
`,
      );

    await fc.assert(
      fc.asyncProperty(progArb, async (source) => {
        const parsed = await Effect.runPromise(
          parse(source, "prop-oracle.fun"),
        );
        const compiledMod = await execute(source);
        const interpVal = runCoreExport(parsed.ast, "evalProg");
        const compiledVal = await Effect.runPromise(compiledMod.evalProg());
        expect(interpVal).toBe(compiledVal);
      }),
      { numRuns: 10 },
    );
  }, 20000);
});
