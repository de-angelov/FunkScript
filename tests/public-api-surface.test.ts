import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import ts from "typescript";

describe("public package API surface", () => {
  it("matches the checked export-name baseline for every package entry point", () => {
    const file = path.resolve("tests/fixtures/public-api-consumer.ts");
    const program = ts.createProgram([file], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      strict: true,
      skipLibCheck: true,
      noEmit: true,
    });
    const sourceFile = program.getSourceFile(file);
    if (!sourceFile) throw new Error(`Missing API fixture: ${file}`);
    const checker = program.getTypeChecker();
    const actual: Record<string, string[]> = {};

    for (const statement of sourceFile.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamespaceImport(statement.importClause.namedBindings)
      ) {
        continue;
      }
      const local = statement.importClause.namedBindings.name;
      const localSymbol = checker.getSymbolAtLocation(local);
      if (!localSymbol) throw new Error(`Cannot resolve ${local.text}`);
      const moduleSymbol = checker.getAliasedSymbol(localSymbol);
      actual[statement.moduleSpecifier.text] = checker
        .getExportsOfModule(moduleSymbol)
        .map((symbol) => symbol.getName())
        .sort();
    }

    const baseline = JSON.parse(
      readFileSync(
        path.resolve("tests/fixtures/public-api-surface.json"),
        "utf8",
      ),
    );
    expect(actual).toEqual(baseline);
  });
});
