import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";
import {
  typeCheckVirtualFiles,
  type TypeCheckDiagnostic,
} from "../src/compiler/check.js";
import {
  attachRepairHints,
  classifyDiagnostic,
  enrichCheckResult,
  formatCheckJson,
  type SuggestedEdit,
} from "../src/compiler/diagnostics-json.js";

function applySuggestedEdit(source: string, edit: SuggestedEdit): string {
  const lines = source.split("\n");
  const lineStartOffsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStartOffsets.push(offset);
    offset += line.length + 1;
  }
  const startOffset =
    lineStartOffsets[edit.startLine - 1]! + (edit.startColumn - 1);
  const endOffset = lineStartOffsets[edit.endLine - 1]! + (edit.endColumn - 1);
  return (
    source.slice(0, startOffset) + edit.replacement + source.slice(endOffset)
  );
}

describe("JSON-native diagnostics and repair metadata", () => {
  it("produces clean schemaVersion 1 JSON for valid multi-file FunkScript code", async () => {
    const files = {
      "src/math.fun": "export add = (a: Number, b: Number) => a + b",
      "src/main.fun": `
import { add } from "./math.js"
export total: Number = add(20, 22)
`.trim(),
    };

    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report).toEqual({
      schemaVersion: 1,
      success: true,
      errorCount: 0,
      warningCount: 0,
      diagnostics: [],
    });

    const json = formatCheckJson(result, files);
    expect(JSON.parse(json)).toEqual(report);
  });

  it("classifies non-final bare expressions in effect blocks and produces an applicable _ <- edit", async () => {
    const file = "effect-bare.fun";
    const source = `
import { Effect } from "effect"

export eff = effect {
  Effect.log("starting")
  => 42
}
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.success).toBe(false);
    expect(report.errorCount).toBe(1);
    expect(report.diagnostics).toHaveLength(1);

    const diag = report.diagnostics[0]!;
    expect(diag.funCode).toBe("FUN_NON_FINAL_EFFECT");
    expect(diag.file).toBe(file);
    expect(diag.line).toBe(4);
    expect(diag.repairHints).toHaveLength(1);
    expect(diag.repairHints[0]!.kind).toBe("discard-effect-bind");
    expect(diag.repairHints[0]!.edits).toHaveLength(1);

    const edit = diag.repairHints[0]!.edits[0]!;
    expect(edit.replacement).toBe('_ <- Effect.log("starting")');

    const repaired = applySuggestedEdit(source, edit);
    const recheck = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: repaired }),
    );
    expect(recheck.success).toBe(true);
  });

  it("classifies missing explicit return in effect and function blocks", async () => {
    const effectFiles = {
      "effect-no-ret.fun": `
import { Effect } from "effect"

export eff = effect {
  x <- Effect.succeed(1)
}
`.trim(),
    };
    const effectResult = await Effect.runPromise(
      typeCheckVirtualFiles(effectFiles),
    );
    const effectReport = enrichCheckResult(effectResult, effectFiles);
    expect(effectReport.diagnostics[0]!.funCode).toBe(
      "FUN_EFFECT_MISSING_RETURN",
    );
    expect(effectReport.diagnostics[0]!.repairHints[0]!.kind).toBe(
      "explicit-return",
    );

    const fnFiles = {
      "fn-no-ret.fun": `
compute = (x: Number) =>
  y = x + 1
  y
`.trim(),
    };
    const fnResult = await Effect.runPromise(typeCheckVirtualFiles(fnFiles));
    const fnReport = enrichCheckResult(fnResult, fnFiles);
    expect(fnReport.diagnostics[0]!.funCode).toBe(
      "FUN_FUNCTION_MISSING_RETURN",
    );
    expect(fnReport.diagnostics[0]!.repairHints[0]!.kind).toBe(
      "explicit-return",
    );
  });

  it("reports one FunkScript location without generated TypeScript paths", async () => {
    const file = "single-frame-json.fun";
    const source = 'export bad: Number = "not a number"';
    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.diagnostics).toHaveLength(1);
    expect(report.diagnostics[0]).toMatchObject({
      file,
      line: 1,
      column: 8,
      endLine: 1,
      endColumn: 11,
    });

    const json = formatCheckJson(result, files);
    expect(JSON.parse(json).diagnostics[0].file).toBe(file);
    expect(json).not.toMatch(/\.ts"/);
  });

  it("classifies general parse errors as FUN_PARSE_ERROR", async () => {
    const files = {
      "broken.fun": "incomplete = (",
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.success).toBe(false);
    expect(report.diagnostics[0]!.funCode).toBe("FUN_PARSE_ERROR");
    expect(report.diagnostics[0]!.code).toBe("SYNTAX");
  });

  it("classifies banned syntax and produces working edits for let, &&, and @= on primitives", async () => {
    const cases: Array<{
      file: string;
      source: string;
      expectedSubstring: string;
    }> = [
      {
        file: "banned-let.fun",
        source: "export count = 1\nlet x = count + 1",
        expectedSubstring: "x = count + 1",
      },
      {
        file: "banned-and.fun",
        source: "export ok = true && false",
        expectedSubstring: "true and false",
      },
      {
        file: "banned-ref-eq.fun",
        source: "export same = (a: Number, b: Number) => a @= b",
        expectedSubstring: "a #= b",
      },
    ];

    for (const c of cases) {
      const files = { [c.file]: c.source };
      const result = await Effect.runPromise(typeCheckVirtualFiles(files));
      const report = enrichCheckResult(result, files);

      expect(report.success).toBe(false);
      const diag = report.diagnostics[0]!;
      expect(diag.funCode).toBe("FUN_BANNED_SYNTAX");
      expect(diag.repairHints[0]!.edits.length).toBeGreaterThanOrEqual(1);

      const repaired = applySuggestedEdit(
        c.source,
        diag.repairHints[0]!.edits[0]!,
      );
      expect(repaired).toContain(c.expectedSubstring);

      const recheck = await Effect.runPromise(
        typeCheckVirtualFiles({ [c.file]: repaired }),
      );
      expect(recheck.success).toBe(true);
    }
  });

  it("emits a token-only repair for lowercase primitives in nested annotations", async () => {
    const file = "primitive-case.fun";
    const source = 'export values: Array<string> = ["string"]';
    const result = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: source }),
    );
    const report = JSON.parse(formatCheckJson(result, { [file]: source }));

    expect(report.success).toBe(false);
    const diagnostic = report.diagnostics[0];
    expect(diagnostic.funCode).toBe("FUN_PARSE_ERROR");
    const [hint] = diagnostic.repairHints;
    expect(hint.kind).toBe("capitalize-primitive-type");
    const [edit] = hint.edits;
    const repaired = applySuggestedEdit(source, edit);
    expect(repaired).toBe('export values: Array<String> = ["string"]');
    const checked = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: repaired }),
    );
    expect(checked.success).toBe(true);

    const stale = source.replace("Array<string>", "Array<stringValue>");
    expect(attachRepairHints(diagnostic, stale).repairHints).toEqual([]);
  });

  it("classifies non-exhaustive match errors and generates missing variant arms", async () => {
    const file = "non-exhaustive.fun";
    const source = `
schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
  | Point

export area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.success).toBe(false);
    const diag = report.diagnostics.find(
      (d) => d.funCode === "FUN_NON_EXHAUSTIVE_MATCH",
    );
    expect(diag).toBeDefined();
    expect(diag!.repairHints).toHaveLength(1);
    expect(diag!.repairHints[0]!.kind).toBe("add-match-arms");
    expect(diag!.repairHints[0]!.description).toContain(
      "| Rect(width, height) => ???",
    );
    expect(diag!.repairHints[0]!.description).toContain("| Point => ???");
    expect(diag!.repairHints[0]!.edits).toHaveLength(1);

    const repaired = applySuggestedEdit(
      source,
      diag!.repairHints[0]!.edits[0]!,
    );
    expect(repaired).toContain("  | Rect(width, height) => ???");
    expect(repaired).toContain("  | Point => ???");

    const recheck = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: repaired }, { allowHoles: true }),
    );
    expect(recheck.success).toBe(true);
  });

  it("classifies non-exhaustive boolean match and appends missing literal arm", async () => {
    const file = "bool-match.fun";
    const source = `
export flag = (b: Boolean) => match b
  | true => 1
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    const diag = report.diagnostics.find(
      (d) => d.funCode === "FUN_NON_EXHAUSTIVE_MATCH",
    );
    expect(diag).toBeDefined();
    expect(diag!.repairHints[0]!.edits).toHaveLength(1);

    const repaired = applySuggestedEdit(
      source,
      diag!.repairHints[0]!.edits[0]!,
    );
    expect(repaired).toContain("  | false => ???");

    const recheck = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: repaired }, { allowHoles: true }),
    );
    expect(recheck.success).toBe(true);
  });

  it("classifies missing Effect services (single and multiple) and suggests Effect.provide(<Service>Live)", async () => {
    const file = "missing-service.fun";
    const source = `
import { Effect, Layer } from "effect"

service AuditLogger = {
  log: (msg: String) => Effect<Number>
}
AuditLoggerLive = Layer.succeed(AuditLogger, { log: (_msg: String) => Effect.succeed(1) })

prog = effect {
  n <- AuditLogger.log("hello")
  => n + 1
}

export eff: Effect<Number> = prog
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.success).toBe(false);
    const diag = report.diagnostics.find(
      (d) => d.funCode === "FUN_MISSING_SERVICE",
    );
    expect(diag).toBeDefined();
    expect(diag!.repairHints).toHaveLength(1);
    expect(diag!.repairHints[0]!.kind).toBe("provide-service");
    expect(diag!.repairHints[0]!.description).toContain("AuditLogger");
    expect(diag!.repairHints[0]!.description).toContain(
      "|> Effect.provide(AuditLoggerLive)",
    );
    expect(diag!.repairHints[0]!.edits).toHaveLength(1);

    const repaired = applySuggestedEdit(
      source,
      diag!.repairHints[0]!.edits[0]!,
    );
    expect(repaired).toContain(
      "export eff: Effect<Number> = prog |> Effect.provide(AuditLoggerLive)",
    );

    const recheck = await Effect.runPromise(
      typeCheckVirtualFiles({ [file]: repaired }),
    );
    expect(recheck.success).toBe(true);
  });

  it("classifies multiple missing Effect services in R channel", async () => {
    const file = "main.fun";
    const source = `
import { Effect } from "effect"

service AuditLogger = {
  log: (msg: String) => Effect<Number>
}
service Db = {
  get: () => Effect<Number>
}
prog = effect {
  a <- AuditLogger.log("hi")
  b <- Db.get()
  => a + b
}

export res = Effect.runPromise(prog)
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    const diag = report.diagnostics.find(
      (d) => d.funCode === "FUN_MISSING_SERVICE",
    );
    expect(diag).toBeDefined();
    expect(diag!.repairHints[0]!.description).toContain("AuditLogger, Db");
    expect(diag!.repairHints[0]!.description).toContain(
      "|> Effect.provide(AuditLoggerLive) |> Effect.provide(DbLive)",
    );
    expect(diag!.repairHints[0]!.edits[0]!.replacement).toBe(
      "prog |> Effect.provide(AuditLoggerLive) |> Effect.provide(DbLive)",
    );
  });

  it("reports a friendly missing-service message and repairs multi-line effect blocks", async () => {
    const file = "multi-line-missing.fun";
    const source = `
import { Effect } from "effect"

service Clock2 = {
  now: () => Effect<Number>
}
export use: Effect<Number> = effect {
  n <- Clock2.now()
  => n
}
`.trim();

    const files = { [file]: source };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    const diag = report.diagnostics.find(
      (d) => d.funCode === "FUN_MISSING_SERVICE",
    );
    expect(diag).toBeDefined();
    expect(diag!.message).toContain(
      "Missing service Clock2 in Effect environment.",
    );
    expect(diag!.repairHints[0]!.description).toContain("Clock2Live");
    expect(diag!.repairHints[0]!.edits).toHaveLength(1);

    const repaired = applySuggestedEdit(
      source,
      diag!.repairHints[0]!.edits[0]!,
    );
    expect(repaired).toContain("} |> Effect.provide(Clock2Live)");
  });

  it("classifies Effect value mismatch (R=never) as FUN_TYPE_ERROR rather than FUN_MISSING_SERVICE", async () => {
    const files = {
      "effect-val-err.fun": `
import { Effect } from "effect"
export eff: Effect<Number, Never, Never> = Effect.succeed("wrong")
`.trim(),
    };
    const result = await Effect.runPromise(typeCheckVirtualFiles(files));
    const report = enrichCheckResult(result, files);

    expect(report.success).toBe(false);
    expect(report.diagnostics[0]!.funCode).toBe("FUN_TYPE_ERROR");
  });

  it("attaches repairHints to 0.2.6 TypeCheckDiagnostic and CLI JSON entries without breaking existing fields", () => {
    const rawDiag: TypeCheckDiagnostic = {
      file: "demo.fun",
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 10,
      category: "error",
      code: "NON_EXHAUSTIVE_MATCH",
      diagnosticCode: "FS_NON_EXHAUSTIVE_MATCH",
      explanation: "Missing arm",
      suggestedAction: "Add missing arm",
      message:
        "Pattern match is not exhaustive. Missing variant: 'Point'. In FunkScript, all variants must be handled or guarded with a fallback '| _ =>'.",
      frame: "  1 | match s",
      formatted: "demo.fun:1:1 - error NON_EXHAUSTIVE_MATCH",
    };

    const attached = attachRepairHints(rawDiag);
    expect(attached.diagnosticCode).toBe("FS_NON_EXHAUSTIVE_MATCH");
    expect(attached.explanation).toBe("Missing arm");
    expect(attached.suggestedAction).toBe("Add missing arm");
    expect(attached.formatted).toBe(
      "demo.fun:1:1 - error NON_EXHAUSTIVE_MATCH",
    );
    expect(attached.funCode).toBe("FUN_NON_EXHAUSTIVE_MATCH");
    expect(attached.repairHints[0]!.kind).toBe("add-match-arms");

    const cliJsonEntry = {
      file: rawDiag.file,
      line: rawDiag.line,
      column: rawDiag.column,
      endLine: rawDiag.endLine,
      endColumn: rawDiag.endColumn,
      severity: rawDiag.category,
      code: rawDiag.diagnosticCode ?? rawDiag.code,
      message: rawDiag.message,
      explanation: rawDiag.explanation,
      help: rawDiag.suggestedAction,
    };
    const attachedCli = attachRepairHints(cliJsonEntry);
    expect(attachedCli.severity).toBe("error");
    expect(attachedCli.code).toBe("FS_NON_EXHAUSTIVE_MATCH");
    expect(attachedCli.help).toBe("Add missing arm");
    expect(attachedCli.funCode).toBe("FUN_NON_EXHAUSTIVE_MATCH");
    expect(attachedCli.repairHints).toHaveLength(1);
  });

  it("omits formatted/frame fields, strips ANSI codes, and handles missing sources gracefully", () => {
    const esc = String.fromCharCode(0x1b);
    const rawDiag: TypeCheckDiagnostic = {
      file: "ansi.fun",
      line: 3,
      column: 5,
      endLine: 3,
      endColumn: 10,
      category: "warning",
      code: 6133,
      message: `${esc}[33m'unused' is declared but its value is never read.${esc}[39m`,
      frame: "  3 | unused = 1",
      formatted: `${esc}[31mansi.fun:3:5 - warning TS6133${esc}[39m`,
    };

    const classified = classifyDiagnostic(rawDiag);
    expect(classified).toEqual({ funCode: "FUN_WARNING", repairHints: [] });

    const json = formatCheckJson({
      success: true,
      diagnostics: [rawDiag],
      errorCount: 0,
      warningCount: 1,
      formattedOutput: rawDiag.formatted,
    });

    expect(json).not.toContain(`${esc}[`);
    const parsed = JSON.parse(json) as {
      schemaVersion: number;
      warningCount: number;
      diagnostics: Array<Record<string, unknown>>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.warningCount).toBe(1);
    expect(parsed.diagnostics[0]).toEqual({
      file: "ansi.fun",
      line: 3,
      column: 5,
      endLine: 3,
      endColumn: 10,
      category: "warning",
      code: 6133,
      message: "'unused' is declared but its value is never read.",
      funCode: "FUN_WARNING",
      repairHints: [],
    });
    expect("formatted" in parsed.diagnostics[0]!).toBe(false);
    expect("frame" in parsed.diagnostics[0]!).toBe(false);
  });
});
