import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import { analyze, bindProgram, parse } from "../src/compiler.js";

describe("Binder symbol resolution", () => {
  it("tracks lexical scopes and shadowing across functions, blocks, and match arms", async () => {
    const source = `
x = 1

export compute = (x: Number) =>
  y = x + 1
  z = match y
    | 0 => x
    | x => x + 10
  => z
`;
    const parsed = await Effect.runPromise(
      parse(source, "shadow.fun", { banShadowing: false }),
    );
    const table = bindProgram(parsed.ast);

    const outerXOffset = source.indexOf("x = 1");
    const paramXOffset = source.indexOf("x: Number");
    const useParamInYOffset = source.indexOf("x + 1");
    const useParamInArm0Offset = source.indexOf("=> x") + 3;
    const armPatternXOffset = source.indexOf("| x =>") + 2;
    const useArmXOffset = source.indexOf("x + 10");

    const outerX = table.declarationAt(outerXOffset);
    const paramX = table.declarationAt(paramXOffset);
    const armX = table.declarationAt(armPatternXOffset);

    expect(outerX).toBeDefined();
    expect(paramX).toBeDefined();
    expect(armX).toBeDefined();
    expect(outerX!.id).not.toBe(paramX!.id);
    expect(paramX!.id).not.toBe(armX!.id);
    expect(paramX!.shadows).toBe(outerX!.id);
    expect(armX!.shadows).toBe(paramX!.id);

    expect(table.resolveAt(useParamInYOffset)?.id).toBe(paramX!.id);
    expect(table.resolveAt(useParamInArm0Offset)?.id).toBe(paramX!.id);
    expect(table.resolveAt(useArmXOffset)?.id).toBe(armX!.id);
  });

  it("resolves imports by module source and exported name", async () => {
    const source = `
import { Effect, pipe as p } from "effect"
import type { Option } from "effect/Option"

export run = (x: Option<Number>) => p(x, (v) => v)
`;
    const parsed = await Effect.runPromise(parse(source, "imports.fun"));
    const table = bindProgram(parsed.ast);

    const pipeBinding = table.importedBindingFor("effect", "pipe");
    expect(pipeBinding).toBeDefined();
    expect(pipeBinding!.name).toBe("p");
    expect(pipeBinding!.isTypeOnly).toBeUndefined();

    const optionBinding = table.importedBindingFor("effect/Option", "Option");
    expect(optionBinding).toBeDefined();
    expect(optionBinding!.isTypeOnly).toBe(true);

    const pipeCallOffset = source.indexOf("p(x");
    expect(table.resolveAt(pipeCallOffset)?.id).toBe(pipeBinding!.id);
  });

  it("resolves schemas, variants, effect binds, and CheckedProgram.bindings", async () => {
    const source = `
import { Effect } from "effect"

export schema Box<T> = {
  value: T
}

export schema Choice =
  | Pick(n: Number)
  | Skip

export program = (c: Choice) => effect {
  n <- Effect.succeed(match c | Pick(v) => v | Skip => 0)
  => n
}
`;
    const parsed = await Effect.runPromise(parse(source, "effect.fun"));
    const checked = await Effect.runPromise(analyze(parsed));

    const choiceDecl = checked.bindings.declarationAt(
      source.indexOf("Choice ="),
    );
    const pickDecl = checked.bindings.declarationAt(source.indexOf("Pick(n:"));
    expect(choiceDecl?.kind).toBe("schema");
    expect(pickDecl?.kind).toBe("variant");

    const choiceTypeRef = checked.bindings.resolveAt(
      source.indexOf("c: Choice") + 3,
    );
    expect(choiceTypeRef?.id).toBe(choiceDecl?.id);

    const pickPatRef = checked.bindings.resolveAt(source.indexOf("Pick(v)"));
    expect(pickPatRef?.id).toBe(pickDecl?.id);

    const nBind = checked.bindings.declarationAt(source.indexOf("n <-"));
    expect(nBind?.kind).toBe("effectBind");
    const nRef = checked.bindings.resolveAt(source.indexOf("=> n") + 3);
    expect(nRef?.id).toBe(nBind?.id);
  });
});
