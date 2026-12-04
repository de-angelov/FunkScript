import path from "node:path";
import { describe, expect, it } from "vitest";
import { signatureHelpTypeScript7 } from "../src/lsp/signature-help-ts7.js";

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
    expect(help?.signatures[0].label).toContain("value: string");
    expect(help?.signatures[1].label).toContain("value: number");
    expect(help?.signatures[0].parameters?.map((item) => item.label)).toEqual([
      "value",
    ]);
    expect(help?.signatures[0].documentation).toMatchObject({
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
    expect(help?.signatures[0].label).toContain("count: number");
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
