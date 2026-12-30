import { describe, expect, it } from "vitest";
import { toLspDiagnostic } from "../src/lsp/diagnostic-presentation.js";
import type { TypeCheckDiagnostic } from "../src/compiler/check.js";

function diagnostic(
  overrides: Partial<TypeCheckDiagnostic> = {},
): TypeCheckDiagnostic {
  return {
    file: "example.fun",
    line: 1,
    column: 1,
    category: "error",
    code: "UNHANDLED_ERROR",
    diagnosticCode: "FS_UNHANDLED_ERROR",
    message: "Effect error channel mismatch: expected String, got Boom.",
    explanation: "The Effect error channel does not match.",
    formatted: "",
    ...overrides,
  };
}

describe("LSP diagnostic codes", () => {
  it("uses the same stable code as CLI JSON", () => {
    const lsp = toLspDiagnostic(diagnostic(), "");
    expect(lsp.code).toBe("FS_UNHANDLED_ERROR");
    expect((lsp.data as { diagnosticCode?: string }).diagnosticCode).toBe(
      "FS_UNHANDLED_ERROR",
    );
  });

  it("falls back to the numeric TypeScript code when no stable code exists", () => {
    const base = diagnostic({ code: 2322 });
    delete base.diagnosticCode;
    const lsp = toLspDiagnostic(base, "");
    expect(lsp.code).toBe(2322);
  });
});
