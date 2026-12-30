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
      .tuple(tie("boolExpr"), tie("numExpr"), tie("numExpr"))
      .map(([cond, t, f]) => `(match ${cond} | true => ${t} | false => ${f})`),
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

const effectProgramArb = fc.tuple(numExpr, intLit, boolExpr).map(
  ([expr, factor, cond]) => `import { Effect } from "effect"

export run = () => effect {
  base <- Effect.succeed(${expr})
  bonus <- match ${cond}
    | true => Effect.succeed(${factor})
    | false => Effect.succeed(0)
  => base + bonus
}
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
          parse(source, "prop.fun", { maxMatchDepth: 10 }),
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

  it("keeps formatter idempotent on generated arithmetic and boolean programs", () => {
    const simpleNum = fc.oneof(
      intLit,
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} + ${b})`),
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} - ${b})`),
      fc.tuple(intLit, intLit).map(([a, b]) => `(${a} * ${b})`),
    );
    const simpleBool = fc.oneof(
      fc.constantFrom("true", "false"),
      fc.tuple(simpleNum, simpleNum).map(([a, b]) => `(${a} < ${b})`),
      fc.tuple(simpleNum, simpleNum).map(([a, b]) => `(${a} #= ${b})`),
    );
    fc.assert(
      fc.property(simpleNum, simpleBool, (n, b) => {
        const source = `export value = ${n}\nexport flag = ${b}\n`;
        const once = format(source);
        const twice = format(once);
        expect(twice).toBe(once);
      }),
      { numRuns: 25 },
    );
  });

  it("preserves runtime behavior across optimize: true vs optimize: false", async () => {
    await fc.assert(
      fc.asyncProperty(effectProgramArb, async (source) => {
        const optMod = await execute(source, {
          optimize: true,
          maxMatchDepth: 10,
        });
        const unoptMod = await execute(source, {
          optimize: false,
          maxMatchDepth: 10,
        });
        const optVal = await Effect.runPromise(optMod.run());
        const unoptVal = await Effect.runPromise(unoptMod.run());
        expect(optVal).toBe(unoptVal);
      }),
      { numRuns: 8 },
    );
  }, 15000);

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
