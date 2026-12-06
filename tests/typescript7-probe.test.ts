import path from "node:path";
import { expect, it } from "vitest";
import {
  probeCompilerOptions,
  withTypeScript7Probe,
} from "../src/compiler/typescript7-probe.js";
import { TypeScriptCompilationContext } from "../src/compiler/typescript-context.js";

it("clears the generated source when starting a new file", () => {
  const context = new TypeScriptCompilationContext("first.fun");
  context.setCurrentSource("export const first = 1;");
  expect(context.getCurrentSource()).toBe("export const first = 1;");
  context.setFilename("second.fun");
  expect(context.getCurrentSource()).toBeUndefined();
});

it("resolves DOM and Node globals in probes", () => {
  const root = path.resolve("__typescript7_probe_globals__");
  const file = path.join(root, "main.ts");
  const diagnostics = (source: string) =>
    withTypeScript7Probe(
      {
        getNormalizedFilename: () => file,
        getAuxiliarySources: () => new Map(),
      },
      source,
      (sourceFile, _checker, program) =>
        program
          .getSemanticDiagnostics(sourceFile.fileName)
          .map((diagnostic) => diagnostic.text),
    );

  expect(diagnostics("const element: HTMLElement = document.body;")).toEqual(
    [],
  );
  if (
    probeCompilerOptions(
      'const buffer: Buffer = Buffer.from("value");',
      file,
    ).types?.includes("node")
  ) {
    expect(diagnostics('const buffer: Buffer = Buffer.from("value");')).toEqual(
      [],
    );
    expect(
      diagnostics(
        'import { Buffer } from "node:buffer"; const buffer: Buffer = Buffer.from("value");',
      ),
    ).toEqual([]);
  }
});

it("loads Node types for node: subpath imports", () => {
  const options = probeCompilerOptions(
    'import { readFile } from "node:fs/promises";',
    "main.ts",
  );
  expect(options.types).toContain("node");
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
