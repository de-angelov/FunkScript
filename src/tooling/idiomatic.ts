import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { FunkScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";

type IdiomaticViolationKind =
  | "non-ambient-function-declaration"
  | "non-ambient-function-definition"
  | "non-ambient-variable-declaration"
  | "import-inside-ts-block"
  | "non-ambient-statement"
  | "non-ambient-expression"
  | "raw-effect-schema-constructor";

interface IdiomaticDiagnostic {
  file: string;
  line: number;
  column: number;
  message: string;
  kind: IdiomaticViolationKind;
  snippet?: string | undefined;
}

export interface IdiomaticAuditResult {
  file: string;
  success: boolean;
  diagnostics: IdiomaticDiagnostic[];
}

/** Known ambient third-party runtime polyfill identifiers allowed in ts { ... } blocks. */
const ALLOWED_POLYFILL_IDENTIFIERS = new Set(["React"]);

const RAW_SCHEMA_CONSTRUCTOR_HINTS: Readonly<Record<string, string>> = {
  Struct:
    "Declare a FunkScript record schema ('schema Name = { ... }') or an inline 'schema { ... }' expression instead.",
  Union:
    "Declare a FunkScript union schema ('schema Name = A | B') or an inline 'schema A | B' expression instead.",
  TaggedStruct:
    "Declare a FunkScript tagged union schema ('schema Name = | Case(...)') instead.",
  TaggedUnion:
    "Declare a FunkScript tagged union schema ('schema Name = | Case(...)') instead.",
};

function isSchemaShadowedByUser(program: Program): boolean {
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "ImportDeclaration") {
      const specifier = decl.source.raw.slice(1, -1);
      if (specifier === "effect" || specifier === "effect/Schema") continue;
      if (decl.defaultBinding?.name === "Schema") return true;
      if (decl.namespaceBinding?.name === "Schema") return true;
      if (decl.specifiers.some((spec) => spec.local.name === "Schema")) {
        return true;
      }
      continue;
    }
    if (
      (decl.kind === "SchemaDeclaration" ||
        decl.kind === "ErrorDeclaration" ||
        decl.kind === "ServiceDeclaration") &&
      decl.id.name === "Schema"
    ) {
      return true;
    }
    if (
      decl.kind === "BindingDeclaration" &&
      "name" in decl.id &&
      decl.id.name === "Schema"
    ) {
      return true;
    }
  }
  return false;
}

function isAmbientStatement(stmt: ts.Statement): boolean {
  if (ts.isTypeAliasDeclaration(stmt)) return true;
  if (ts.isInterfaceDeclaration(stmt)) return true;
  if (ts.isModuleDeclaration(stmt)) return true;
  const modifiers = (stmt as ts.Statement & Partial<ts.ModifiersBase>)
    .modifiers;
  if (modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword))
    return true;
  return false;
}

function checkTsBlockCode(
  code: string,
  baseLine: number,
  baseCol: number,
  filePath: string,
  api: API,
): IdiomaticDiagnostic[] {
  const diagnostics: IdiomaticDiagnostic[] = [];
  const retained = api.createSourceFile("inline.ts", code);
  const sourceFile = retained.sourceFile;

  try {
    for (const stmt of sourceFile.statements) {
      if (isAmbientStatement(stmt)) {
        continue;
      }

      const { line: relLine, character: relCol } =
        sourceFile.getLineAndCharacterOfPosition(stmt.getStart(sourceFile));
      const line = baseLine + relLine;
      const column = relLine === 0 ? baseCol + relCol : relCol + 1;
      const snippet = stmt.getText(sourceFile).split("\n")[0]?.trim();

      if (ts.isImportDeclaration(stmt)) {
        diagnostics.push({
          file: filePath,
          line,
          column,
          kind: "import-inside-ts-block",
          message:
            "Import declaration inside 'ts { }' block is forbidden. Use native FunkScript imports at module scope.",
          snippet,
        });
        continue;
      }

      if (ts.isFunctionDeclaration(stmt)) {
        const name = stmt.name?.text ?? "anonymous";
        diagnostics.push({
          file: filePath,
          line,
          column,
          kind: "non-ambient-function-declaration",
          message: `Top-level function declaration '${name}' inside 'ts { }' block is forbidden. Replace with native FunkScript functions.`,
          snippet,
        });
        continue;
      }

      if (ts.isVariableStatement(stmt)) {
        let isAllowedPolyfill = true;
        for (const decl of stmt.declarationList.declarations) {
          const name = decl.name.getText(sourceFile);
          if (ALLOWED_POLYFILL_IDENTIFIERS.has(name)) {
            continue;
          }
          isAllowedPolyfill = false;
          const isFn =
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) ||
              ts.isFunctionExpression(decl.initializer));

          if (isFn) {
            diagnostics.push({
              file: filePath,
              line,
              column,
              kind: "non-ambient-function-definition",
              message: `Function definition '${name}' inside 'ts { }' block is forbidden. Replace with native FunkScript functions.`,
              snippet,
            });
          } else {
            diagnostics.push({
              file: filePath,
              line,
              column,
              kind: "non-ambient-variable-declaration",
              message: `Variable declaration '${name}' inside 'ts { }' block is forbidden. Use 'declare' for ambient values or define natively in FunkScript.`,
              snippet,
            });
          }
        }
        if (isAllowedPolyfill) {
          continue;
        }
        continue;
      }

      diagnostics.push({
        file: filePath,
        line,
        column,
        kind: "non-ambient-statement",
        message: `Non-ambient statement (${ts.SyntaxKind[stmt.kind]}) inside 'ts { }' block is forbidden. Restrict 'ts { }' to ambient type declarations.`,
        snippet,
      });
    }

    return diagnostics;
  } finally {
    retained.dispose();
  }
}

/**
 * Audits a single FunkScript source string for unjustified / non-ambient 'ts { ... }' blocks.
 */
export function auditIdiomaticFunkScript(
  source: string,
  filePath = "<source>",
): IdiomaticAuditResult {
  const diagnostics: IdiomaticDiagnostic[] = [];

  let program: Program;
  try {
    const lexer = new Lexer(source);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens);
    program = parser.parse();
  } catch (error) {
    // If syntax parsing fails, let the compiler/checker report syntax errors
    if (!(error instanceof FunkScriptError)) throw error;
    return { file: filePath, success: true, diagnostics: [] };
  }

  const checkRawSchemas = !isSchemaShadowedByUser(program);
  let api: API | undefined;
  try {
    walkAst(program, (node) => {
      if (node.kind === "TsEscapeDeclaration") {
        const decl = node;
        // The lexer trims the raw block payload. Locate that exact text so its
        // first line and indentation remain aligned with the original source.
        const contentStart = source.indexOf(decl.code, decl.span.start.offset);
        const prefix = source.slice(0, contentStart);
        const lines = prefix.split("\n");
        const baseLine = lines.length;
        const baseCol = (lines[lines.length - 1]?.length ?? 0) + 1;
        api ??= new API();
        const diags = checkTsBlockCode(
          decl.code,
          baseLine,
          baseCol,
          filePath,
          api,
        );
        diagnostics.push(...diags);
        return;
      }
      if (
        checkRawSchemas &&
        node.kind === "CallExpression" &&
        node.callee.kind === "MemberExpression" &&
        node.callee.object.kind === "UpperIdentifier" &&
        node.callee.object.name === "Schema"
      ) {
        const method = node.callee.property.name;
        const hint = RAW_SCHEMA_CONSTRUCTOR_HINTS[method];
        if (!hint) return;
        const snippet = source
          .slice(node.span.start.offset, node.span.end.offset)
          .split("\n")[0]
          ?.trim();
        diagnostics.push({
          file: filePath,
          line: node.span.start.line,
          column: node.span.start.column,
          kind: "raw-effect-schema-constructor",
          message: `Raw 'Schema.${method}(...)' call is non-idiomatic in FunkScript. ${hint}`,
          snippet,
        });
      }
    });
  } finally {
    api?.close();
  }

  return {
    file: filePath,
    success: diagnostics.length === 0,
    diagnostics,
  };
}
