import {
  DiagnosticSeverity,
  type Diagnostic,
} from "vscode-languageserver/node";
import type { TypeCheckDiagnostic } from "../compiler/check.js";
import {
  attachRepairHints,
  diagnosticFields,
} from "../compiler/diagnostics-json.js";

/** Project the same diagnostic data used by check --json into LSP coordinates. */
export function toLspDiagnostic(
  item: TypeCheckDiagnostic,
  source: string,
  documentVersion?: number,
): Diagnostic {
  const details = attachRepairHints(diagnosticFields(item), source);
  const code = details.code ?? item.code;
  return {
    range: {
      start: {
        line: Math.max(0, item.line - 1),
        character: Math.max(0, item.column - 1),
      },
      end: {
        line: Math.max(0, (item.endLine ?? item.line) - 1),
        character: Math.max(0, (item.endColumn ?? item.column + 1) - 1),
      },
    },
    severity:
      item.category === "error"
        ? DiagnosticSeverity.Error
        : item.category === "warning"
          ? DiagnosticSeverity.Warning
          : DiagnosticSeverity.Information,
    source: "funkscript",
    // Match CLI JSON: prefer the stable FunkScript diagnostic code over the
    // intermediate enrichment code (e.g. FS_UNHANDLED_ERROR vs UNHANDLED_ERROR).
    ...(code !== undefined ? { code } : {}),
    message: details.message,
    data: {
      primaryMessage: details.message,
      diagnosticCode: details.code,
      explanation: details.explanation,
      suggestedAction: details.help,
      funCode: details.funCode,
      repairHints: details.repairHints,
      ...(documentVersion !== undefined ? { documentVersion } : {}),
    },
  };
}
