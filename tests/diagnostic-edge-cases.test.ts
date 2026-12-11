import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import {
  typeCheckSource,
  typeCheckVirtualFiles,
} from "../src/compiler/check.js";
import { effectTypesInDiagnostic } from "../src/compiler/effect-diagnostic.js";

describe("diagnostic edge cases", () => {
  it("parses nested generic, tuple, record, and function types without splitting their commas", () => {
    expect(
      effectTypesInDiagnostic(
        "Type 'Effect<never, Map<string, { key: [number, string] }>, never>' is not assignable to type 'Effect<Option<(value: string, index: number) => string>, never, never>'.",
      ),
    ).toEqual([
      ["never", "Map<string, { key: [number, string] }>", "never"],
      ["Option<(value: string, index: number) => string>", "never", "never"],
    ]);
    expect(effectTypesInDiagnostic("Effect<Option<string>, never")).toEqual([]);
  });
  it("reports an error-channel mismatch when the success type contains nested generics", async () => {
    const source = `import { Effect, Option } from "effect"
export error Boom = { message: String }
export failWithBoom = () => Effect.fail(Boom({ message: "failure" }))
export operation = (): Effect<Option<Option<String>>, Never, Never> => failWithBoom()`;
    const result = await Effect.runPromise(
      typeCheckSource(source, "nested-effect.fun"),
    );
    const diagnostic = result.diagnostics.find(
      (item) => item.diagnosticCode === "FS_UNHANDLED_ERROR",
    );
    expect(diagnostic?.message).toContain("expected never, got Boom");
  });
  it("retains the original type error when both success and error channels differ", async () => {
    const source = `import { Effect } from "effect"
export error Boom = { message: String }
export failWithBoom = (): Effect<String, Boom, Never> => Effect.fail(Boom({ message: "failure" }))
export operation = (): Effect<Number, Never, Never> => failWithBoom()`;
    const result = await Effect.runPromise(
      typeCheckSource(source, "different-channels.fun"),
    );
    expect(result.success).toBe(false);
    expect(
      result.diagnostics.some(
        (item) => item.diagnosticCode === "FS_UNHANDLED_ERROR",
      ),
    ).toBe(false);
    expect(
      result.diagnostics.some(
        (item) =>
          item.diagnosticCode === "TS2322" &&
          item.message.includes("not assignable"),
      ),
    ).toBe(true);
  });
  it("uses source-level names for imported FunkScript errors", async () => {
    for (const [specifier, name] of [
      ["Boom", "Boom"],
      ["Boom as Failure", "Failure"],
    ]) {
      const files = {
        "src/diagnostic-errors.fun": "export error Boom = { message: String }",
        "src/diagnostic-use.fun": `import { Effect } from "effect"
import { ${specifier} } from "./diagnostic-errors.fun"
export failWithBoom = () => Effect.fail(${name}({ message: "failure" }))
export operation = (): Effect<Number, Never, Never> => failWithBoom()`,
      };
      const result = await Effect.runPromise(typeCheckVirtualFiles(files));
      const diagnostic = result.diagnostics.find(
        (item) => item.diagnosticCode === "FS_UNHANDLED_ERROR",
      );
      expect(diagnostic?.message, specifier).toContain(
        "expected never, got Boom.",
      );
      expect(diagnostic?.message, specifier).not.toContain("$Class");
    }
  });
});
