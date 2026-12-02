import * as Effect from "effect/Effect";
import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { typeCheckFiles } from "../src/compiler/check.js";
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
    const diagnostic = matches[0];
    expect(diagnostic, entry.name).toMatchObject({
      diagnosticCode: entry.code,
      line: entry.line,
      column: entry.column,
      category: "error",
    });
    expect(diagnostic.message, entry.name).toContain(entry.message);
    const source = await readFile(join(catalogDir, entry.source), "utf8");
    const cli = attachRepairHints(diagnosticFields(diagnostic), source);
    const editor =
      entry.code === "FS_SYNTAX"
        ? validateSyntax(source, join(catalogDir, entry.source)).diagnostics[0]
        : toLspDiagnostic(diagnostic, source);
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
