import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { typeCheckSource } from "../src/compiler/check.js";

const check = (source: string) =>
  Effect.runPromise(typeCheckSource(source, "scripts.fun"));

describe("mixed-script identifier warnings", () => {
  it("warns when Latin and Cyrillic letters are mixed", async () => {
    const result = await check("export p\u0430ypal = 1");

    expect(result.success).toBe(true);
    expect(result.warningCount).toBe(1);
    const diagnostic = result.diagnostics.find(
      (item) => item.diagnosticCode === "FS_MIXED_SCRIPT_IDENTIFIER",
    );
    expect(diagnostic).toMatchObject({
      line: 1,
      column: 8,
      category: "warning",
    });
    expect(diagnostic?.message).toContain("Latin");
    expect(diagnostic?.message).toContain("Cyrillic");
    expect(diagnostic?.formatted).toContain("MIXED_SCRIPT_IDENTIFIER");
  });

  it("warns when Latin and CJK letters are mixed", async () => {
    const result = await check("export get\u540d\u524d = 1");
    const diagnostic = result.diagnostics.find(
      (item) => item.diagnosticCode === "FS_MIXED_SCRIPT_IDENTIFIER",
    );

    expect(diagnostic?.message).toContain("CJK");
    expect(diagnostic?.message).toContain("Latin");
  });

  it("does not warn for single-script identifiers", async () => {
    const result = await check(
      [
        "export café = 1",
        "export привет = 2",
        "export αβγ = 3",
        "export 名前 = 4",
      ].join("\n"),
    );

    expect(result.diagnostics).toEqual([]);
  });

  it("does not treat accented Latin letters as a second script", async () => {
    const result = await check("export naïve = 1");
    expect(result.diagnostics).toEqual([]);
  });
});
