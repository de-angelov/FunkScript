import * as Effect from "effect/Effect";
import { safeCodeFrame, toErrorMessage } from "../errors.js";
import type { TypeCheckDiagnostic, TypeCheckResult } from "./check.js";
import { formatDiagnostics } from "./diagnostics.js";
import { checkTypeScript7 } from "./typescript7-check.js";

/** Adapts native diagnostics to the public checker result contract. */
export const typeCheckVirtualFiles7 = (
  files: Readonly<Record<string, string>>,
  options?: Parameters<typeof checkTypeScript7>[1],
): Effect.Effect<TypeCheckResult, Error> =>
  Effect.tryPromise({
    try: async () => {
      const entries = await checkTypeScript7(files, options);
      const diagnostics: TypeCheckDiagnostic[] = entries.map((entry) => {
        if (entry.compilerDiagnostic) return entry.compilerDiagnostic;
        const { code, diagnosticCode, message, explanation, suggestedAction } =
          entry.presentation;
        const category = entry.category ?? "error";
        const frame = safeCodeFrame(
          files[entry.file] ?? "",
          {
            start: { line: entry.line, column: entry.column },
            ...(entry.endColumn !== undefined
              ? {
                  end: {
                    line: entry.endLine ?? entry.line,
                    column: entry.endColumn,
                  },
                }
              : {}),
          },
          { message, highlightCode: options?.highlightCode ?? false },
        );
        const displayCode = typeof code === "number" ? `TS${code}` : code;
        const header = `${entry.file}:${entry.line}:${entry.column} - ${category} ${displayCode}: ${message}`;
        const formatted = `${frame ? `${header}\n${frame}` : header}${suggestedAction ? `\n  help: ${suggestedAction}` : ""}`;
        return {
          file: entry.file,
          line: entry.line,
          column: entry.column,
          ...(entry.endLine !== undefined ? { endLine: entry.endLine } : {}),
          ...(entry.endColumn !== undefined
            ? { endColumn: entry.endColumn }
            : {}),
          ...(entry.related ? { related: entry.related } : {}),
          code,
          diagnosticCode,
          message,
          explanation,
          ...(suggestedAction ? { suggestedAction } : {}),
          category,
          ...(frame ? { frame } : {}),
          formatted,
        };
      });
      const errorCount = diagnostics.filter(
        (item) => item.category === "error",
      ).length;
      const warningCount = diagnostics.filter(
        (item) => item.category === "warning",
      ).length;
      return {
        success: errorCount === 0,
        diagnostics,
        errorCount,
        warningCount,
        formattedOutput: formatDiagnostics(diagnostics),
      };
    },
    catch: (error) =>
      new Error(`Type-checking failed: ${toErrorMessage(error)}`),
  });
