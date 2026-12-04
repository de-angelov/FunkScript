import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { safeCodeFrame, toErrorMessage } from "../errors.js";
import type { TypeCheckDiagnostic, TypeCheckResult } from "./check.js";
import { formatDiagnostics } from "./diagnostics.js";
import { checkTypeScript7 } from "./typescript7-check.js";

/** Experimental adapter to the existing checker result contract. */
export const typeCheckVirtualFiles7 = (
  files: Readonly<Record<string, string>>,
  options?: Parameters<typeof checkTypeScript7>[1] & {
    highlightCode?: boolean;
  },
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

/** Experimental native equivalents of the existing source and file entrypoints. */
export const typeCheckSource7 = (
  source: string,
  filename = "source.fun",
  options?: Parameters<typeof typeCheckVirtualFiles7>[1],
): Effect.Effect<TypeCheckResult, Error> =>
  typeCheckVirtualFiles7({ [filename]: source }, options);

export const typeCheckFiles7 = (
  filePaths: string[],
  options?: Parameters<typeof typeCheckVirtualFiles7>[1],
): Effect.Effect<TypeCheckResult, Error> =>
  Effect.gen(function* () {
    const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
    const files: Record<string, string> = {};
    for (const file of filePaths) {
      const fullPath = path.isAbsolute(file) ? file : path.resolve(cwd, file);
      files[file] = yield* Effect.tryPromise({
        try: () => fs.readFile(fullPath, "utf8"),
        catch: (error) =>
          new Error(`Failed to read file '${file}': ${toErrorMessage(error)}`),
      });
    }
    return yield* typeCheckVirtualFiles7(files, options);
  });
