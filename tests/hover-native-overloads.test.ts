import { describe, expect, it } from "vitest";
import { collapseNativeOverloads } from "../src/lsp/hover.js";

describe("collapseNativeOverloads", () => {
  it("collapses overloaded call signatures to one representative entry", () => {
    const type =
      "{ (x: string): number; (x: number): string; (x: boolean): boolean; }";
    const result = collapseNativeOverloads(type);
    expect(result.display).toContain("(x: string): number");
    expect(result.display).toContain("2 more overloads");
    expect(result.display).not.toContain("(x: number)");
    expect(result.note).toBe("Native TypeScript · 3 overloads");
  });

  it("leaves non-overloaded types unchanged", () => {
    expect(collapseNativeOverloads("string")).toEqual({
      display: "string",
      note: null,
    });
    expect(collapseNativeOverloads("{ name: string; }")).toEqual({
      display: "{ name: string; }",
      note: null,
    });
    expect(collapseNativeOverloads("{ foo: string; bar: number; }")).toEqual({
      display: "{ foo: string; bar: number; }",
      note: null,
    });
  });
});
