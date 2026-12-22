import { describe, expect, it } from "vitest";
import { formatTsTypeForFun } from "../src/lsp/hover.js";

describe("formatTsTypeForFun", () => {
  it("maps native primitives to FunkScript spelling", () => {
    expect(formatTsTypeForFun("string")).toBe("String");
    expect(formatTsTypeForFun("number")).toBe("Number");
    expect(formatTsTypeForFun("boolean")).toBe("Boolean");
    expect(formatTsTypeForFun("bigint")).toBe("BigInt");
    expect(formatTsTypeForFun("symbol")).toBe("Symbol");
    expect(formatTsTypeForFun("never")).toBe("Never");
    expect(formatTsTypeForFun("unknown")).toBe("Unknown");
    expect(formatTsTypeForFun("void")).toBe("Void");
    expect(formatTsTypeForFun("any")).toBe("Unknown");
  });

  it("normalizes arrays and Effect types", () => {
    expect(formatTsTypeForFun("ReadonlyArray<string>")).toBe("Array<String>");
    expect(formatTsTypeForFun("string[]")).toBe("Array<String>");
    expect(formatTsTypeForFun("Array<ReadonlyArray<number>>")).toBe(
      "Array<Array<Number>>",
    );
    expect(formatTsTypeForFun("Effect.Effect<string, never, never>")).toBe(
      "Effect<String, Never, Never>",
    );
    expect(formatTsTypeForFun("Option.Option<string>")).toBe("Option<String>");
    expect(formatTsTypeForFun("Result.Result<string, Error>")).toBe(
      "Result<String, Error>",
    );
    expect(
      formatTsTypeForFun('import("effect/ui/Component").Step<string>'),
    ).toBe("Step<String>");
  });

  it("normalizes nested signatures and record shapes", () => {
    expect(formatTsTypeForFun("(a: string) => ReadonlyArray<number>")).toBe(
      "(a: String) => Array<Number>",
    );
    expect(formatTsTypeForFun("{ name: string; }")).toBe("{ name: String; }");
  });

  it("does not rewrite string literal types", () => {
    expect(formatTsTypeForFun('"string" | string')).toBe('"string" | String');
    expect(formatTsTypeForFun("'never' | never")).toBe("'never' | Never");
  });
});
