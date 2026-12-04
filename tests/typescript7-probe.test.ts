import path from "node:path";
import { expect, it } from "vitest";
import { withTypeScript7Probe } from "../src/compiler/typescript7-probe.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";

it("does not reuse type information after switching the current source file", () => {
  const context = new TypeScriptCompilationContext("first.fun");
  expect(context.check("export const first = 1;")).toBeDefined();
  expect(context.hasCurrentSourceFile()).toBe(true);
  context.setFilename("second.fun", true);
  expect(context.hasCurrentSourceFile()).toBe(false);
});

it("keeps shared native-process probes isolated, including after a failure", () => {
  const root = path.resolve("__typescript7_probe_isolation__");
  const file = path.join(root, "main.ts");
  const dependency = path.join(root, "dependency.ts");
  const source =
    'import { value } from "./dependency.js"; export const result = value;';
  const probe = (type: "string" | "number") =>
    withTypeScript7Probe(
      {
        getNormalizedFilename: () => file,
        getAuxiliarySources: () =>
          new Map([
            [
              dependency,
              `export const value: ${type} = ${type === "string" ? '"ok"' : "42"};`,
            ],
          ]),
      },
      source,
      (_file, checker) => {
        const found = checker.getTypeAtPosition(
          file,
          source.lastIndexOf("value"),
        );
        return found && checker.typeToString(found);
      },
    );

  expect(probe("string")).toBe("string");
  expect(() =>
    withTypeScript7Probe(
      {
        getNormalizedFilename: () => file,
        getAuxiliarySources: () => new Map(),
      },
      source,
      () => {
        throw new Error("probe failed");
      },
    ),
  ).toThrow("probe failed");
  expect(probe("number")).toBe("number");
});
