import path from "node:path";
import { expect, it } from "vitest";
import { withTypeScript7Probe } from "../src/compiler/typescript7-probe.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";

it("clears the generated source when starting a new file", () => {
  const context = new TypeScriptCompilationContext("first.fun");
  context.setCurrentSource("export const first = 1;");
  expect(context.getCurrentSource()).toBe("export const first = 1;");
  context.setFilename("second.fun");
  expect(context.getCurrentSource()).toBeUndefined();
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
