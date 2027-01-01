import path from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { signatureHelpTypeScript7 } from "../src/lsp/signature-help-ts7.js";
import { inspectEditorTypeScript } from "../src/lsp/typescript7-probe.js";

const marker = "__signature_marker__";
const file = path.resolve("__ts7_signature__.ts");

describe("TypeScript 7 signature help", () => {
  it("returns overloads and parameters from a virtual buffer", () => {
    const source = `declare const ${marker}: any;
/** Select by text. */ declare function choose(value: string): string;
declare function choose(value: number): number;
const value = choose(${marker});`;
    const help = signatureHelpTypeScript7(file, source, marker, 0, new Map());
    expect(help?.signatures).toHaveLength(2);
    expect(help?.signatures[0]!.label).toContain("value: string");
    expect(help?.signatures[1]!.label).toContain("value: number");
    expect(help?.signatures[0]!.parameters?.map((item) => item.label)).toEqual([
      "value",
    ]);
    expect(help?.signatures[0]!.documentation).toMatchObject({
      value: "Select by text.",
    });
  });

  it("uses imported virtual TypeScript contents", () => {
    const dependency = path.resolve("__ts7_signature_dependency__.ts");
    const source = `import { greet } from "./__ts7_signature_dependency__.js";\ndeclare const ${marker}: any;\nconst value = greet(${marker});`;
    const help = signatureHelpTypeScript7(
      file,
      source,
      marker,
      0,
      new Map([
        [
          dependency,
          "export const greet = (name: string, count: number) => name;",
        ],
      ]),
    );
    expect(help?.signatures[0]!.label).toContain("count: number");
  });

  it("uses updated virtual documents across repeated requests", () => {
    const dependency = path.resolve("__ts7_signature_updated_dependency__.ts");
    const source = `import { current } from "./__ts7_signature_updated_dependency__.js";
declare const ${marker}: any;
const value = current(${marker});`;
    const request = (dependencySource: string) =>
      signatureHelpTypeScript7(
        file,
        source,
        marker,
        0,
        new Map([[dependency, dependencySource]]),
      );

    const first = request("export const current = (value: string) => value;");
    const updated = request(
      "export const current = (count: number, enabled: boolean) => enabled;",
    );

    expect(first?.signatures[0]!.label).toContain("value: string");
    expect(updated?.signatures[0]!.label).toContain("count: number");
    expect(updated?.signatures[0]!.label).toContain("enabled: boolean");
    expect(updated?.signatures[0]!.label).not.toContain("value: string");
  });

  it("recreates the native process after a failed inspection", () => {
    const files = new Map([[file, "const value = 1;"]]);
    expect(() =>
      inspectEditorTypeScript(
        file,
        files,
        { jsx: false, reuseNativeProcess: true },
        () => {
          throw new Error("inspection failed");
        },
      ),
    ).toThrow("inspection failed");

    const source = `declare const ${marker}: any;
declare function choose(value: number): number;
const value = choose(${marker});`;
    expect(
      signatureHelpTypeScript7(file, source, marker, 0, new Map())
        ?.signatures[0]!.label,
    ).toContain("value: number");
  });

  it("refreshes an unchanged editor buffer when its on-disk dependency changes", () => {
    const directory = mkdtempSync(path.join(process.cwd(), ".tmp-probe-"));
    try {
      const entry = path.join(directory, "entry.ts");
      const dependency = path.join(directory, "dependency.ts");
      const source = `import { current } from "./dependency.js";
declare const ${marker}: any;
const value = current(${marker});`;
      const signature = () =>
        signatureHelpTypeScript7(entry, source, marker, 0, new Map())
          ?.signatures[0]!.label;
      writeFileSync(
        dependency,
        "export const current = (value: string) => value;",
      );
      expect(signature()).toContain("value: string");
      expect(signature()).toContain("value: string");
      writeFileSync(
        dependency,
        "export const current = (count: number) => count;",
      );
      expect(signature()).toContain("count: number");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("reuses the editor snapshot when virtual file sets change", () => {
    const directory = mkdtempSync(path.join(process.cwd(), ".tmp-probe-set-"));
    try {
      const entry = path.join(directory, "entry.ts");
      const firstDependency = path.join(directory, "first.ts");
      const secondDependency = path.join(directory, "second.ts");
      const request = (dependency: string, specifier: string, source: string) =>
        signatureHelpTypeScript7(
          entry,
          `import { current } from "./${specifier}.js";
declare const ${marker}: any;
const value = current(${marker});`,
          marker,
          0,
          new Map([[dependency, source]]),
        )?.signatures[0]!.label;

      expect(
        request(
          firstDependency,
          "first",
          "export const current = (value: string) => value;",
        ),
      ).toContain("value: string");
      expect(
        request(
          secondDependency,
          "second",
          "export const current = (count: number, enabled: boolean) => count;",
        ),
      ).toContain("enabled: boolean");
      expect(
        request(
          firstDependency,
          "first",
          "export const current = (flag: boolean) => flag;",
        ),
      ).toContain("flag: boolean");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("keeps per-overload documentation separate", () => {
    const source = `declare const ${marker}: any;
/** Use text. */ declare function choose(value: string): string;
/** Use a number. */ declare function choose(value: number): number;
const value = choose(${marker});`;
    const help = signatureHelpTypeScript7(file, source, marker, 0, new Map());
    expect(help?.signatures.map((entry) => entry.documentation)).toEqual([
      { kind: "markdown", value: "Use text." },
      { kind: "markdown", value: "Use a number." },
    ]);
  });
});
