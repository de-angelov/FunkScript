import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { applyEffectFnFlattening } from "../src/compiler/effect-fn-flatten.js";
import { applyJsInteropNullability } from "../src/compiler/js-interop-nullability.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";
import { TypeScript7Context } from "../src/compiler/typescript7-context.js";

it("keeps nullable, PromiseLike and untrusted unsaved imports distinct", () => {
  const root = mkdtempSync(path.join(tmpdir(), "funkscript-ts7-js-nullish-"));
  const previous = process.cwd();
  try {
    process.chdir(root);
    writeFileSync(
      path.join(root, "tsconfig.json"),
      '{"compilerOptions":{"strict":false,"strictNullChecks":false}}',
    );
    const main = path.join(root, "main.fun");
    const imported = path.join(root, "value.ts");
    const context = new TypeScriptCompilationContext(main);
    const generated =
      'import { value } from "./value.js"; import {jsInterop as __funkscriptJs} from "funkscript/js"; export const result = __funkscriptJs(() => value(), false);';
    for (const [resultType, expected] of [
      ["PromiseLike<string | null>", "true"],
      ["PromiseLike<string>", "false"],
      ["PromiseLike<any>", '"unknown"'],
      ["number | undefined", "true"],
      ["unknown", '"unknown"'],
    ] as const) {
      context.setAuxiliarySources(
        new Map([
          [imported, `export declare function value(): ${resultType};`],
        ]),
      );
      expect(
        applyJsInteropNullability(generated, context, "__funkscriptJs"),
        resultType,
      ).toContain(`__funkscriptJs(() => value(), ${expected})`);
    }
    const blockGenerated =
      'import { value } from "./value.js"; import {jsInterop as __funkscriptJs} from "funkscript/js"; export const result = __funkscriptJs(() => { return value(); }, false);';
    context.setAuxiliarySources(
      new Map([[imported, "export declare function value(): string | null;"]]),
    );
    expect(
      applyJsInteropNullability(blockGenerated, context, "__funkscriptJs"),
    ).toContain("__funkscriptJs(() => { return value(); }, true)");
    const shadowed =
      'import { jsInterop as adapter } from "funkscript/js"; export function f(adapter: Function) { return adapter(() => null, false); } export const r = adapter(() => null, false);';
    expect(applyJsInteropNullability(shadowed, context, "adapter")).toBe(
      shadowed.replace(
        "r = adapter(() => null, false)",
        "r = adapter(() => null, true)",
      ),
    );
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it("does not start a TypeScript project when no interop call exists", () => {
  const update = vi.spyOn(TypeScript7Context.prototype, "update");
  try {
    const context = new TypeScriptCompilationContext("main.fun");
    expect(
      applyJsInteropNullability("export const value = 1;", context, undefined),
    ).toBe("export const value = 1;");
    expect(update).not.toHaveBeenCalled();
  } finally {
    update.mockRestore();
  }
});

it("flattens nested Effect.fn calls and skips async arrows", () => {
  const context = new TypeScriptCompilationContext("main.fun");
  const source = [
    'import * as Effect from "effect/Effect";',
    'export const outer = Effect.fn("outer")((x: number) => {',
    "  return Effect.gen(function* () {",
    '    const inner = Effect.fn("inner")((y: number) => Effect.gen(function* () { return y + 1; }));',
    "    return yield* inner(x);",
    "  });",
    "});",
    'export const asyncFn = Effect.fn("asyncFn")(async () => Effect.gen(function* () { return 1; }));',
  ].join("\n");
  const flattened = applyEffectFnFlattening(source, context);
  expect(flattened).toContain('Effect.fn("outer")(function* (x: number)');
  expect(flattened).toContain('Effect.fn("inner")(function* (y: number)');
  expect(flattened).toContain("async () => Effect.gen");
});
