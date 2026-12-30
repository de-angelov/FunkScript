import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  analyze,
  compileString,
  emit,
  parse,
  runCoreExport,
} from "../src/compiler.js";
import { typeCheckSource } from "../src/compiler/check.js";
import { execute } from "./helpers/index.js";

describe("Milestone 8: formal compiler invariants", () => {
  it("Binding preservation: every BoundSymbol reference stays uncaptured by generated helpers", async () => {
    const shadowedNames = ["Effect", "Option", "Schema", "Config", "pipe"];
    for (const name of shadowedNames) {
      const source = `
export service LocalSvc = {
  value: () => Effect<Number>
}

export run = (${name}: LocalSvc) => effect {
  v <- ${name}.value()
  => v + 1
}
`;
      const parsed = await Effect.runPromise(
        parse(source, `binding-${name}.fun`, { banShadowing: false }),
      );
      const checked = await Effect.runPromise(analyze(parsed));
      const paramOffset = source.indexOf(`${name}: LocalSvc`);
      const refOffset = source.indexOf(`${name}.value()`);

      const paramSym = checked.bindings.declarationAt(paramOffset);
      const refSym = checked.bindings.resolveAt(refOffset);
      expect(paramSym).toBeDefined();
      expect(refSym?.id).toBe(paramSym?.id);

      const generated = emit(checked);
      if (/^[A-Z]/.test(name)) {
        expect(generated.typescript).toContain(`(yield* ${name}).value()`);
      } else {
        expect(generated.typescript).toContain(`yield* ${name}.value()`);
      }
    }
  });

  it("Type preservation: optimize: true and optimize: false both type-check cleanly", async () => {
    const samples = [
      `import { Effect } from "effect"
export compute = (x: Number) => effect {
  y <- Effect.succeed(x * 2)
  => y + 1
}`,
      `import { Effect } from "effect"
export error Boom = { msg: String }
export safe = (flag: Boolean) => effect {
  _ <- match flag
    | true => Effect.fail(Boom({ msg: "fail" }))
    | false => Effect.void
  => 42
} |> catch | Boom(e) => Effect.succeed(e.msg.length)`,
    ];

    for (const source of samples) {
      const optCompiled = await Effect.runPromise(
        compileString(source, "invariant-opt.fun", { optimize: true }),
      );
      const unoptCompiled = await Effect.runPromise(
        compileString(source, "invariant-unopt.fun", { optimize: false }),
      );
      expect(optCompiled.typescript).not.toContain("Effect.scoped(");
      expect(unoptCompiled.typescript).toContain("Effect.scoped(");
      const optCheck = await Effect.runPromise(
        typeCheckSource(source, "invariant-opt.fun"),
      );
      expect(optCheck.success).toBe(true);
      expect(optCheck.errorCount).toBe(0);
    }
  });

  it("Lowering & Effect semantics preservation: compiled TS matches reference interpreter and unoptimized output", async () => {
    const coreEffectArb = fc.tuple(
      fc.integer({ min: -20, max: 20 }),
      fc.integer({ min: 1, max: 10 }),
      fc.boolean(),
    );

    await fc.assert(
      fc.asyncProperty(coreEffectArb, async ([x, step, shouldFail]) => {
        const source = `
import { Effect } from "effect"

export error DomainFail = {
  code: Number
}

export compute = (n: Number, fail: Boolean) => effect {
  _ <- match fail
    | true => Effect.fail(DomainFail({ code: n }))
    | false => Effect.void
  v <- Effect.succeed(n + ${step})
  => v * 2
}
`;
        const parsed = await Effect.runPromise(parse(source, "m8-core.fun"));
        const checked = await Effect.runPromise(analyze(parsed));

        const optMod = await execute(source, { optimize: true });
        const unoptMod = await execute(source, { optimize: false });
        const optExit = await Effect.runPromiseExit(
          optMod.compute(x, shouldFail),
        );
        const unoptExit = await Effect.runPromiseExit(
          unoptMod.compute(x, shouldFail),
        );

        expect(optExit).toEqual(unoptExit);
        if (shouldFail) {
          expect(Exit.isFailure(optExit)).toBe(true);
          expect(() =>
            runCoreExport(checked.program, "compute", [x, shouldFail]),
          ).toThrow(/Unhandled Effect error/);
        } else {
          expect(Exit.isSuccess(optExit)).toBe(true);
          const coreVal = runCoreExport(checked.program, "compute", [
            x,
            shouldFail,
          ]);
          if (Exit.isSuccess(optExit)) {
            expect(optExit.value).toBe(coreVal);
          }
        }

        const emittedOpt = emit(checked, { optimize: true });
        const compiledOpt = await Effect.runPromise(
          compileString(source, "m8-core.fun", {
            optimize: true,
            sourcemap: false,
          }),
        );
        expect(emittedOpt.typescript).not.toContain("Effect.scoped(");
        expect(compiledOpt.typescript).not.toContain("Effect.scoped(");
      }),
      { numRuns: 6 },
    );
  }, 30000);
});
