import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import type { Program, TsEscapeDeclaration } from "../ast/types.js";
import { FunScriptError } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";

type IdiomaticViolationKind =
  | "non-ambient-function-declaration"
  | "non-ambient-function-definition"
  | "non-ambient-variable-declaration"
  | "import-inside-ts-block"
  | "non-ambient-statement"
  | "non-ambient-expression";

interface IdiomaticDiagnostic {
  file: string;
  line: number;
  column: number;
  message: string;
  kind: IdiomaticViolationKind;
  snippet?: string;
}

export interface IdiomaticAuditResult {
  file: string;
  success: boolean;
  diagnostics: IdiomaticDiagnostic[];
}

/** Known ambient third-party runtime polyfill identifiers allowed in ts { ... } blocks. */
const ALLOWED_POLYFILL_IDENTIFIERS = new Set(["React"]);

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

function traverseAst(
  node: unknown,
  visit: (n: Record<string, unknown>) => void,
) {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  visit(record);
  for (const key of Object.keys(record)) {
    if (key === "span") continue;
    const child = record[key];
    if (Array.isArray(child)) {
      for (const c of child) traverseAst(c, visit);
    } else if (child && typeof child === "object") {
      traverseAst(child, visit);
    }
  }
}

/**
 * Audits a single FunkScript source string for unjustified / non-ambient 'ts { ... }' blocks.
 */
export function auditIdiomaticFunScript(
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
    if (!(error instanceof FunScriptError)) throw error;
    return { file: filePath, success: true, diagnostics: [] };
  }

  let api: API | undefined;
  try {
    traverseAst(program, (node) => {
      if (node.kind === "TsEscapeDeclaration") {
        const decl = node as unknown as TsEscapeDeclaration;
        // The lexer trims the raw block payload. Locate that exact text so its
        // first line and indentation remain aligned with the original source.
        const contentStart = source.indexOf(decl.code, decl.span.start.offset);
        const prefix = source.slice(0, contentStart);
        const lines = prefix.split("\n");
        const baseLine = lines.length;
        const baseCol = lines[lines.length - 1].length + 1;
        api ??= new API();
        const diags = checkTsBlockCode(
          decl.code,
          baseLine,
          baseCol,
          filePath,
          api,
        );
        diagnostics.push(...diags);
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
