import * as Effect from "effect/Effect";
import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { typeCheckFiles } from "../src/compiler/check.js";
import {
  DIAGNOSTIC_CATALOG,
  FUN_CODE_CATALOG,
  FUN_DIAGNOSTIC_CODES,
  INTERMEDIATE_DIAGNOSTIC_CODES,
  diagnosticFunCode,
  getDiagnosticCatalogEntry,
  getDiagnosticExplainEntry,
} from "../src/compiler/diagnostic-catalog.js";
import {
  attachRepairHints,
  diagnosticFields,
} from "../src/compiler/diagnostics-json.js";
import { toLspDiagnostic } from "../src/lsp/diagnostic-presentation.js";
import { validateSyntax } from "../src/lsp/validation.js";

const catalogDir = resolve("tests/fixtures/diagnostic-catalog");

type CatalogCase = {
  name: string;
  source: string;
  fixed: string;
  code: string;
  line: number;
  column: number;
  message: string;
  help?: string;
  hintKind?: string;
  replacement?: string;
};

it("reports useful, correctly located diagnostics for the catalog examples", async () => {
  const cases: CatalogCase[] = JSON.parse(
    await readFile(join(catalogDir, "catalog.json"), "utf8"),
  );
  const files = cases
    .flatMap((entry) => [entry.source, entry.fixed])
    .map((file) => join(catalogDir, file));
  const result = await Effect.runPromise(typeCheckFiles(files));
  expect(result.success).toBe(false);
  expect(result.diagnostics).toHaveLength(cases.length);
  for (const entry of cases) {
    const matches = result.diagnostics.filter(
      (diagnostic) => basename(diagnostic.file) === entry.source,
    );
    expect(matches, entry.name).toHaveLength(1);
    const diagnostic = matches[0]!;
    expect(diagnostic, entry.name).toMatchObject({
      diagnosticCode: entry.code,
      line: entry.line,
      column: entry.column,
      category: "error",
    });
    expect(diagnostic.message, entry.name).toContain(entry.message);
    const source = await readFile(join(catalogDir, entry.source), "utf8");
    const cli = attachRepairHints(diagnosticFields(diagnostic), source);
    const editor = (
      entry.code === "FS_SYNTAX"
        ? validateSyntax(source, join(catalogDir, entry.source)).diagnostics[0]
        : toLspDiagnostic(diagnostic, source)
    )!;
    expect(editor.code, entry.name).toBe(cli.code);
    expect(editor.message, entry.name).toBe(cli.message);
    expect(editor.range.start, entry.name).toEqual({
      line: cli.line - 1,
      character: cli.column - 1,
    });
    expect(editor.data.funCode, entry.name).toBe(cli.funCode);
    expect(editor.data.repairHints, entry.name).toEqual(cli.repairHints);
    expect(editor.data.diagnosticCode, entry.name).toBe(cli.code);
    expect(editor.data.explanation, entry.name).toBe(cli.explanation);
    expect(editor.data.suggestedAction, entry.name).toBe(cli.help);
    if (entry.help)
      expect(diagnostic.suggestedAction, entry.name).toContain(entry.help);
    if (entry.hintKind) {
      const enriched = attachRepairHints(diagnostic, source);
      const hint = enriched.repairHints.find(
        (item) => item.kind === entry.hintKind,
      );
      expect(hint, entry.name).toBeDefined();
      if (entry.replacement)
        expect(
          hint!.edits.some((edit) => edit.replacement === entry.replacement),
          entry.name,
        ).toBe(true);
    }
    expect(
      result.diagnostics.some((item) => basename(item.file) === entry.fixed),
      entry.name,
    ).toBe(false);
  }
}, 30000);

it("keeps every emitted compiler rule code in the stable registry", async () => {
  const ruleFiles = [
    "src/compiler/rules/authoring-report.ts",
    "src/compiler/ast-safety-rules.ts",
    "src/compiler/typescript7-effect-rules.ts",
    "src/compiler/typescript7-resource-rules.ts",
    "src/compiler/effect-mutation-rule.ts",
    "src/compiler/rules/control-flow.ts",
    "src/compiler/rules/match-arms.ts",
    "src/compiler/rules/module-scope-refs.ts",
    "src/compiler/rules/identifier-scripts.ts",
    "src/compiler/rules/service-tags.ts",
    "src/compiler/rules/generic-error-constraints.ts",
    "src/compiler/rules/generic-service-calls.ts",
  ];
  const ruleCodes = new Set<string>();
  for (const file of ruleFiles) {
    const source = await readFile(resolve(file), "utf8");
    for (const [, code] of source.matchAll(/"([A-Z][A-Z0-9_]{2,})"/g)) {
      if (!code || code.startsWith("FUN_")) continue;
      if (code.includes("_") || code === "THROW") {
        ruleCodes.add(code.startsWith("FS_") ? code : `FS_${code}`);
      }
    }
  }
  const otherEmittedCodes = [
    "FS_CHECKED_DECODER_UNSUPPORTED",
    "FS_CONTRACT_DECODER",
    "FS_IDIOMATIC",
    "FS_IMPORTED_SCHEMA",
    "FS_INVALID_REGEX",
    "FS_NON_TAIL_RECURSION",
    "FS_MISSING_SERVICE",
    "FS_NON_EXHAUSTIVE_MATCH",
    "FS_POLICY",
    "FS_PROMISE_BIND",
    "FS_STRING_CONVERSION",
    "FS_SYNTAX",
    "FS_TYPE_ONLY_SCHEMA",
    "FS_UNHANDLED_ERROR",
  ];
  expect([...DIAGNOSTIC_CATALOG.map((entry) => entry.code)].sort()).toEqual(
    [...ruleCodes, ...otherEmittedCodes].sort(),
  );
});

it("maps and documents every stable diagnostic across CLI JSON and LSP", () => {
  for (const entry of DIAGNOSTIC_CATALOG) {
    expect(getDiagnosticCatalogEntry(entry.code), entry.code).toBeDefined();
    expect(entry.summary, entry.code).not.toBe("");
    expect(entry.explanation, entry.code).not.toBe("");
    expect(entry.suggestedAction, entry.code).not.toBe("");
    expect(FUN_CODE_CATALOG[entry.funCode], entry.code).toBeDefined();
    expect(getDiagnosticExplainEntry(entry.code)?.explanation, entry.code).toBe(
      entry.explanation,
    );

    const item = {
      file: "catalog.fun",
      line: 1,
      column: 1,
      category:
        entry.funCode === "FUN_WARNING"
          ? ("warning" as const)
          : ("error" as const),
      code: entry.code,
      diagnosticCode: entry.code,
      message: "Registry coverage diagnostic.",
      formatted: "",
    };
    const cli = attachRepairHints(diagnosticFields(item));
    const lsp = toLspDiagnostic(item, "");
    const lspData = lsp.data as {
      diagnosticCode?: string;
      funCode?: string;
    };

    expect(cli.code, entry.code).toBe(entry.code);
    expect(cli.funCode, entry.code).toBe(entry.funCode);
    expect(lsp.code, entry.code).toBe(cli.code);
    expect(lspData.diagnosticCode, entry.code).toBe(cli.code);
    expect(lspData.funCode, entry.code).toBe(cli.funCode);
  }
});

it("documents FUN codes, intermediate aliases, and legacy lexer codes", () => {
  for (const funCode of FUN_DIAGNOSTIC_CODES) {
    const entry = getDiagnosticExplainEntry(funCode);
    expect(entry?.summary, funCode).toBe(FUN_CODE_CATALOG[funCode].summary);
    expect(entry?.explanation, funCode).not.toBe("");
  }

  for (const [intermediateCode, stableCode] of Object.entries(
    INTERMEDIATE_DIAGNOSTIC_CODES,
  )) {
    const stableEntry = getDiagnosticCatalogEntry(stableCode);
    const explainEntry = getDiagnosticExplainEntry(intermediateCode);
    expect(stableEntry, intermediateCode).toBeDefined();
    expect(explainEntry?.stableCode, intermediateCode).toBe(stableCode);
    expect(diagnosticFunCode(intermediateCode), intermediateCode).toBe(
      stableEntry!.funCode,
    );
  }
});

it("retains numeric TypeScript codes as the CLI JSON and LSP fallback", () => {
  const item = {
    file: "numeric.fun",
    line: 1,
    column: 1,
    category: "error" as const,
    code: 2322,
    message: "Type is not assignable.",
    formatted: "",
  };
  const cli = attachRepairHints(diagnosticFields(item));
  const lsp = toLspDiagnostic(item, "");
  const lspData = lsp.data as { funCode?: string };

  expect(cli.code).toBe(2322);
  expect(cli.funCode).toBe("FUN_TYPE_ERROR");
  expect(lsp.code).toBe(2322);
  expect(lspData.funCode).toBe(cli.funCode);
  expect(getDiagnosticExplainEntry("TS2322")?.code).toBe("TS2322");
});

it("uses the same stable syntax code for lexer errors on the LSP", () => {
  const diagnostic = validateSyntax("@", "broken.fun").diagnostics[0]!;
  const data = diagnostic.data as {
    diagnosticCode?: string;
    funCode?: string;
  };

  expect(diagnostic.code).toBe("FS_SYNTAX");
  expect(data.diagnosticCode).toBe("FS_SYNTAX");
  expect(data.funCode).toBe("FUN_PARSE_ERROR");
});
