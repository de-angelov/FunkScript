import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DiagnosticSeverity,
  type Diagnostic,
} from "vscode-languageserver/node";
import type { Span } from "../ast/types.js";
import {
  ImportedSchemaError,
  resolveImportedSchemas,
} from "../compiler/schemas/imported-schemas.js";
import { validateBooleanOperators } from "../compiler/boolean-operators.js";
import { validateNumericComparisons } from "../compiler/numeric-comparisons.js";
import { validateStringConversions } from "../compiler/string-conversions.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import { attachRepairHints } from "../compiler/diagnostics-json.js";
import { syntaxGuidance } from "../compiler/syntax-guidance.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";
import { inferLspPipelineFacts, lspTypeSources } from "./pipeline-facts.js";

export function toDiagnostic(
  error: unknown,
  source?: string,
  file?: string,
  documentVersion?: number,
): Diagnostic {
  const err = error as { span?: Span; message?: string };
  const span: Span | undefined = err.span;
  let startLine = 0;
  let startChar = 0;
  let endLine = 0;
  let endChar = 0;

  if (span && span.start) {
    startLine = Math.max(0, span.start.line - 1);
    startChar = Math.max(0, span.start.column - 1);

    if (span.end) {
      endLine = Math.max(0, span.end.line - 1);
      endChar = Math.max(0, span.end.column - 1);
    } else {
      endLine = startLine;
      endChar = startChar + 1;
    }

    if (
      endLine < startLine ||
      (endLine === startLine && endChar <= startChar)
    ) {
      endLine = startLine;
      endChar = startChar + 1;
    }
  } else {
    startLine = 0;
    startChar = 0;
    endLine = 0;
    endChar = 1;
  }

  let rawMessage =
    typeof err.message === "string" ? err.message : String(error);
  rawMessage = rawMessage.replace(/\s+at line \d+, col \d+$/, "");
  const guidance = syntaxGuidance(rawMessage);

  const errorCode =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;
  const code =
    guidance?.code ??
    (errorCode as number | string | undefined) ??
    ((error as { constructor?: { name?: string } })?.constructor?.name ===
    "LexerError"
      ? "FS_LEXER"
      : "FS_SYNTAX");
  const diagnosticCode =
    code === "FS_LEXER"
      ? "FS_SYNTAX"
      : typeof code === "string"
        ? code
        : undefined;
  const repair =
    source === undefined
      ? undefined
      : attachRepairHints(
          {
            file: file ?? "",
            line: startLine + 1,
            column: startChar + 1,
            endLine: endLine + 1,
            endColumn: endChar + 1,
            code,
            diagnosticCode,
            message: rawMessage,
            severity: "error",
          },
          source,
        );

  return {
    range: {
      start: { line: startLine, character: startChar },
      end: { line: endLine, character: endChar },
    },
    severity: DiagnosticSeverity.Error,
    source: "funkscript",
    code: diagnosticCode ?? code,
    message: rawMessage,
    ...(error instanceof ImportedSchemaError && error.related
      ? {
          relatedInformation: [
            {
              location: {
                uri: pathToFileURL(error.related.file).href,
                range: {
                  start: {
                    line: error.related.line,
                    character: error.related.column,
                  },
                  end: {
                    line: error.related.endLine,
                    character: error.related.endColumn,
                  },
                },
              },
              message: "Unsupported TypeScript field declared here.",
            },
          ],
        }
      : {}),
    data: {
      primaryMessage: rawMessage,
      diagnosticCode,
      ...(documentVersion !== undefined ? { documentVersion } : {}),
      explanation:
        error instanceof ImportedSchemaError
          ? error.explanation
          : (guidance?.explanation ??
            "The FunkScript source could not be parsed."),
      suggestedAction:
        error instanceof ImportedSchemaError
          ? error.suggestedAction
          : (guidance?.suggestedAction ??
            "Fix the syntax at the highlighted location and run `funkscript check` again."),
      ...(repair
        ? { funCode: repair.funCode, repairHints: repair.repairHints }
        : {}),
    },
  };
}

export function validateSyntax(
  source: string,
  uri: string,
  documentVersion?: number,
): { diagnostics: Diagnostic[]; ast?: import("../ast/types.js").Program } {
  const diagnostics: Diagnostic[] = [];
  try {
    const lexer = new Lexer(source, uri);
    const tokens = lexer.tokenize();
    const parser = new Parser(tokens, uri, source);
    const ast = parser.parse({ throwOnError: false });
    // Recovery can produce cascading errors inside a single malformed block.
    const firstDiagnostic = parser.getDiagnostics()[0];
    if (firstDiagnostic)
      diagnostics.push(
        toDiagnostic(
          firstDiagnostic,
          source,
          uri.startsWith("file:") ? fileURLToPath(uri) : uri,
          documentVersion,
        ),
      );
    return { diagnostics, ast };
  } catch (error: unknown) {
    diagnostics.push(
      toDiagnostic(
        error,
        source,
        uri.startsWith("file:") ? fileURLToPath(uri) : uri,
        documentVersion,
      ),
    );
    return { diagnostics };
  }
}

export function validateFunkScript(
  source: string,
  uri: string = "<anonymous>",
  documentVersion?: number,
  cache?: ParsedDocumentCache,
  openSources?: ReadonlyMap<string, string>,
): Diagnostic[] {
  const { diagnostics, ast } = validateSyntax(source, uri, documentVersion);
  if (diagnostics.length || !ast) return diagnostics;
  const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  const hasAssemblyScript = ast.body.some(
    (decl) => decl.kind === "AsDeclaration",
  );
  const prepared = !hasAssemblyScript
    ? lspTypeSources(filename, source, ast, cache, openSources)
    : undefined;
  const validate = () => {
    try {
      const context = new TypeScriptCompilationContext(filename);
      const pipelineFacts = hasAssemblyScript
        ? undefined
        : inferLspPipelineFacts(
            uri,
            filename,
            source,
            ast,
            context,
            cache,
            openSources,
            prepared,
          );
      validateStringConversions(
        ast,
        source,
        context,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        pipelineFacts,
      );
      if (!hasAssemblyScript)
        validateNumericComparisons(
          ast,
          source,
          context,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          pipelineFacts,
        );
      validateBooleanOperators(
        ast,
        source,
        context,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        pipelineFacts,
      );
      resolveImportedSchemas(ast, context);
    } catch (error: unknown) {
      diagnostics.push(toDiagnostic(error, source, filename, documentVersion));
    }
    return diagnostics;
  };
  return cache && prepared?.canCache
    ? cache.validate(uri, prepared.virtualSources, documentVersion, validate)
    : validate();
}
