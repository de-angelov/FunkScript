import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  analyze,
  compileString,
  CompilerError,
  emit,
  parse,
} from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { format } from "../src/formatter/index.js";
import { execute } from "./helpers/index.js";

const intLit = fc.integer({ min: 0, max: 50 }).map((n) => String(n));

const { numExpr, boolExpr } = fc.letrec((tie) => ({
  numExpr: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    intLit,
    fc.tuple(tie("numExpr"), tie("numExpr")).map(([a, b]) => `(${a} + ${b})`),
    fc.tuple(tie("numExpr"), tie("numExpr")).map(([a, b]) => `(${a} - ${b})`),
    fc.tuple(tie("numExpr"), tie("numExpr")).map(([a, b]) => `(${a} * ${b})`),
    fc
      .tuple(tie("numExpr"), tie("numExpr"), tie("numExpr"), tie("numExpr"))
      .map(
        ([a, b, t, f]) =>
          `(match (${a} < ${b}) | true => ${t} | false => ${f})`,
      ),
  ),
  boolExpr: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    fc.constantFrom("true", "false"),
    fc.tuple(tie("numExpr"), tie("numExpr")).map(([a, b]) => `(${a} < ${b})`),
    fc.tuple(tie("numExpr"), tie("numExpr")).map(([a, b]) => `(${a} #= ${b})`),
    fc
      .tuple(tie("boolExpr"), tie("boolExpr"))
      .map(([a, b]) => `(${a} and ${b})`),
    fc
      .tuple(tie("boolExpr"), tie("boolExpr"))
      .map(([a, b]) => `(${a} or ${b})`),
    tie("boolExpr").map((a) => `(not ${a})`),
  ),
}));

const arrayPipelineProgramArb = fc
  .tuple(
    fc.array(fc.integer({ min: -10, max: 25 }), { minLength: 1, maxLength: 6 }),
    fc.integer({ min: 1, max: 5 }),
    fc.integer({ min: 0, max: 10 }),
  )
  .map(
    ([nums, mul, threshold]) => `export transform = () =>
  [${nums.join(", ")}]
  |> map((x) => x * ${mul})
  |> filter((x) => x >= ${threshold})
  |> dedupe
`,
  );

const simpleNum = fc.oneof(
  intLit,
  fc.tuple(intLit, intLit).map(([a, b]) => `(${a} + ${b})`),
  fc.tuple(intLit, intLit).map(([a, b]) => `(${a} - ${b})`),
  fc.tuple(intLit, intLit).map(([a, b]) => `(${a} * ${b})`),
  fc
    .tuple(intLit, intLit, intLit, intLit)
    .map(
      ([a, b, t, f]) => `(match (${a} < ${b}) | true => ${t} | false => ${f})`,
    ),
);

const simpleBool = fc.oneof(
  fc.constantFrom("true", "false"),
  fc.tuple(simpleNum, simpleNum).map(([a, b]) => `(${a} < ${b})`),
  fc.tuple(simpleNum, simpleNum).map(([a, b]) => `((${a} + 0) #= (${b} + 0))`),
);

const richProgramArb = fc
  .tuple(
    simpleNum,
    intLit,
    simpleBool,
    fc.integer({ min: 1, max: 20 }),
    fc.integer({ min: 1, max: 10 }),
  )
  .map(
    ([
      expr,
      factor,
      cond,
      delta,
      guardLimit,
    ]) => `import { Effect, Option } from "effect"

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

asBool = (b: Boolean): Boolean => b

bumpTotal = (s: Stats, amount: Number): Stats =>
  s |> mut (d) =>
    d.total = d.total + amount

scoreEntry = (entry: Entry): Number =>
  match entry
    | Single(v) when v > ${guardLimit} => v * 2
    | Single(v) => v
    | Pair(a, b) => a + b

export run = (usePair: Boolean) => effect {
  base <- Effect.succeed(${expr})
  _ <- match base < 0
    | true => Effect.fail(BadValue({ code: 1 }))
    | false => Effect.void
  entry = match usePair
    | true => Pair(base, ${factor})
    | false => Single(base)
  initial: Stats = { total: scoreEntry(entry), label: "  ok  " }
  updated = bumpTotal(initial, ${delta})
  bonus <- match asBool(${cond})
    | true => Effect.succeed(${factor})
    | false => Effect.succeed(0)
  optTag = Option.some(updated.label) |> Option.map((s) => "{s}!")
  tag = optTag |> Option.getOrElse(() => "empty")
  => "{tag}:{updated.total + bonus}"
}
  |> catch
    | BadValue(err) => Effect.succeed("err:{err.code}")
`,
  );

describe("Compiler conformance properties (fast-check)", () => {
  it("establishes frozen CheckedProgram contracts for generated expressions", async () => {
    await fc.assert(
      fc.asyncProperty(numExpr, boolExpr, async (n, b) => {
        const source = `
export value: Number = ${n}
export flag: Boolean = ${b}
`;
        const parsed = await Effect.runPromise(
          parse(source, "prop.fun", { maxMatchDepth: 50 }),
        );
        const checked = await Effect.runPromise(analyze(parsed));
        expect(Object.isFrozen(checked)).toBe(true);
        expect(Object.isFrozen(checked.bindings)).toBe(true);
        expect(Object.isFrozen(checked.facts)).toBe(true);

        const generated = emit(checked);
        expect(generated.typescript).toContain("export const value");
        expect(generated.typescript).toContain("export const flag");
      }),
      { numRuns: 25 },
    );
  });

  it("type-checks and executes generated pipeline programs", async () => {
    await fc.assert(
      fc.asyncProperty(arrayPipelineProgramArb, async (source) => {
        const check = await Effect.runPromise(
          typeCheckSource(source, "pipeline.fun"),
        );
        expect(check.success).toBe(true);
        expect(check.errorCount).toBe(0);

        const optMod = await execute(source, { optimize: true });
        const unoptMod = await execute(source, { optimize: false });
        expect(optMod.transform()).toEqual(unoptMod.transform());
      }),
      { numRuns: 8 },
    );
  }, 20000);

  it("keeps formatter idempotent on generated programs including nested match", () => {
    fc.assert(
      fc.property(numExpr, boolExpr, (n, b) => {
        const source = `export value = ${n}\nexport flag = ${b}\n`;
        const once = format(source);
        const twice = format(once);
        expect(twice).toBe(once);
      }),
      { numRuns: 25 },
    );
  });

  it("type-checks and executes generated tailrec and service layer programs", async () => {
    const tailrecServiceArb = fc
      .tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 1, max: 10 }))
      .map(
        ([n, step]) => `import { Effect } from "effect"

export service Counter = {
  step: () => Effect<Number>
}

export CounterLive = Counter {
  step: () => Effect.succeed(${step})
}

tailrec sumSteps = (rem: Number, inc: Number, acc: Number): Number =>
  match rem <= 0
    | true => acc
    | false => sumSteps(rem - 1, inc, acc + inc)

export main = effect {
  inc <- Counter.step()
  => sumSteps(${n}, inc, 0)
}
  |> provide(CounterLive)
`,
      );

    await fc.assert(
      fc.asyncProperty(tailrecServiceArb, async (source) => {
        const check = await Effect.runPromise(
          typeCheckSource(source, "service-tailrec.fun"),
        );
        expect(check.success).toBe(true);
        expect(check.errorCount).toBe(0);

        const optMod = await execute(source, { optimize: true });
        const unoptMod = await execute(source, { optimize: false });
        const optVal = await Effect.runPromise(optMod.main);
        const unoptVal = await Effect.runPromise(unoptMod.main);
        expect(optVal).toBe(unoptVal);
      }),
      { numRuns: 5 },
    );
  }, 20000);

  it("type-checks and preserves runtime behavior across schemas, mut, catch, and effect optimizations", async () => {
    await fc.assert(
      fc.asyncProperty(
        richProgramArb,
        fc.boolean(),
        async (source, usePair) => {
          const check = await Effect.runPromise(
            typeCheckSource(source, "rich.fun", { maxMatchDepth: 50 }),
          );
          expect(check.success).toBe(true);
          expect(check.errorCount).toBe(0);

          const optMod = await execute(source, {
            optimize: true,
            maxMatchDepth: 50,
          });
          const unoptMod = await execute(source, {
            optimize: false,
            maxMatchDepth: 50,
          });
          const optVal = await Effect.runPromise(optMod.run(usePair));
          const unoptVal = await Effect.runPromise(unoptMod.run(usePair));
          expect(optVal).toBe(unoptVal);
        },
      ),
      { numRuns: 8 },
    );
  }, 30000);

  it("rejects malformed fuzz inputs with structured CompilerError diagnostics", async () => {
    const fuzzArb = fc.oneof(
      fc.string({ maxLength: 80 }),
      fc
        .array(
          fc.constantFrom(
            "x",
            "=",
            "1",
            "|>",
            "match",
            "|",
            "=>",
            "effect",
            "{",
            "}",
            "(",
            ")",
            "\n",
            "  ",
            "<-",
            "schema",
            ":",
          ),
          { minLength: 1, maxLength: 20 },
        )
        .map((tokens) => tokens.join(" ")),
    );

    await fc.assert(
      fc.asyncProperty(fuzzArb, async (input) => {
        const exit = await Effect.runPromiseExit(
          compileString(input, "fuzz.fun", { sourcemap: false }),
        );
        if (Exit.isFailure(exit)) {
          const squashed = Cause.squash(exit.cause);
          expect(squashed).toBeInstanceOf(CompilerError);
        }
      }),
      { numRuns: 40 },
    );
  });
});
