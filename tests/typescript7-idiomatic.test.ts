import { describe, expect, it } from "vitest";
import { auditIdiomaticFunkScript } from "../src/tooling/idiomatic.js";

describe("TypeScript 7 idiomatic audit", () => {
  it("reports TypeScript statements at their original FunkScript locations", () => {
    const source = `ts {
  declare const ambient: string;
  const helper = (x: number) => x + 1;
  console.log(ambient);
}`;
    const result = auditIdiomaticFunkScript(source, "sample.fun");
    expect(
      result.diagnostics.map(({ line, column, kind }) => ({
        line,
        column,
        kind,
      })),
    ).toEqual([
      { line: 3, column: 3, kind: "non-ambient-function-definition" },
      { line: 4, column: 3, kind: "non-ambient-statement" },
    ]);
    expect(result.diagnostics[1]!.message).toContain("ExpressionStatement");
  });

  it("handles several TypeScript blocks without sharing declarations", () => {
    const source = `ts { declare const first: string; }
ts { const second = 1; }
ts { interface Third { value: string } }`;
    const result = auditIdiomaticFunkScript(source, "sample.fun");
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      line: 2,
      column: 6,
      kind: "non-ambient-variable-declaration",
    });
  });
});
