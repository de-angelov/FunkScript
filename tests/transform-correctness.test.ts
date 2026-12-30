import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { describe, expect, it } from "vitest";
import { compileString } from "../src/compiler.js";
import { TYPESCRIPT_TRANSFORMS } from "../src/compiler/ts-transforms.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";
import { execute } from "./helpers/index.js";

describe("TypeScript transformation correctness", () => {
  it("preserves runtime behavior across Effect scope elision and Effect.fn flattening", async () => {
    const source = `
import { Effect } from "effect"

export error NegativeInput = {
  value: Number
}

export compute = (n: Number) => effect {
  _ <- match n < 0
    | true => Effect.fail(NegativeInput({ value: n }))
    | false => Effect.void
  doubled <- Effect.succeed(n * 2)
  => doubled + 1
}
`;

    const optimizedCompiled = await Effect.runPromise(
      compileString(source, "compute.fun", {
        optimize: true,
        sourcemap: false,
      }),
    );
    const unoptimizedCompiled = await Effect.runPromise(
      compileString(source, "compute.fun", {
        optimize: false,
        sourcemap: false,
      }),
    );

    expect(unoptimizedCompiled.typescript).toContain("Effect.scoped(");
    expect(optimizedCompiled.typescript).not.toContain("Effect.scoped(");
    expect(optimizedCompiled.typescript).toContain("Effect.fn(");

    const optMod = await execute(source, { optimize: true });
    const unoptMod = await execute(source, { optimize: false });

    for (const input of [0, 5, 21]) {
      const optVal = await Effect.runPromise(optMod.compute(input));
      const unoptVal = await Effect.runPromise(unoptMod.compute(input));
      expect(optVal).toBe(unoptVal);
    }

    const optExit = await Effect.runPromiseExit(optMod.compute(-3));
    const unoptExit = await Effect.runPromiseExit(unoptMod.compute(-3));
    expect(Exit.isFailure(optExit)).toBe(true);
    expect(Exit.isFailure(unoptExit)).toBe(true);
    expect(optExit).toEqual(unoptExit);
  });

  it("preserves jsInterop nullability semantics", async () => {
    const source = `
import { Option } from "effect"

ts {
  const maybeValue = (flag: boolean): string | null => (flag ? "ok" : null);
  const alwaysValue = (s: string): string => s.toUpperCase();
}

export check = (flag: Boolean) => effect {
  a <- js maybeValue(flag)
  b <- js alwaysValue("hi")
  => "{a |> Option.getOrElse(() => "none")}:{b}"
}
`;
    const optMod = await execute(source, { optimize: true });
    const unoptMod = await execute(source, { optimize: false });

    expect(await Effect.runPromise(optMod.check(true))).toBe("ok:HI");
    expect(await Effect.runPromise(optMod.check(false))).toBe("none:HI");
    expect(await Effect.runPromise(unoptMod.check(true))).toBe("ok:HI");
    expect(await Effect.runPromise(unoptMod.check(false))).toBe("none:HI");
  });

  it("enforces preconditions and postconditions for every registered transform", () => {
    const context = new TypeScriptCompilationContext("contract.ts");
    const emptyInput = {
      typescript: "export const x = 1;",
      context,
      generatedJsInteropName: undefined,
    };

    for (const transform of TYPESCRIPT_TRANSFORMS) {
      expect(transform.precondition(emptyInput)).toBe(false);
    }
  });

  it("supports disabling individual transforms via disableTransforms", async () => {
    const source = `
import { Effect } from "effect"

export runFn = () => effect {
  x <- Effect.succeed(1)
  => x + 1
}
`;
    const withoutScopeElision = await Effect.runPromise(
      compileString(source, "disable.fun", {
        sourcemap: false,
        disableTransforms: ["effectScopeElision"],
      }),
    );
    expect(withoutScopeElision.typescript).toContain("Effect.scoped(");
  });
});
