import type {
  DiagnosticCategory,
  TypeCheckDiagnostic,
  TypeCheckResult,
} from "../check.js";
import {
  diagnosticFunCode,
  type FunDiagnosticCode,
} from "../diagnostic-catalog.js";
import {
  getLine,
  splitLines,
  stripAnsi,
  stripLocationSuffix,
} from "./common.js";
import {
  extractNonExhaustiveArms,
  findMatchInsertPoint,
  inferMissingArmsFromSource,
} from "./match-repairs.js";
import {
  buildProvideServiceEdits,
  extractMissingServices,
  inferMissingServicesFromSource,
  toLiveLayerName,
} from "./service-repairs.js";
import {
  buildBannedSyntaxHints,
  buildPrimitiveTypeHints,
  isBannedSyntaxMessage,
} from "./syntax-repairs.js";
import type {
  DiagnosticInput,
  DiagnosticRepairHint,
  JsonCheckDiagnostic,
  JsonCheckReport,
  SuggestedEdit,
} from "./types.js";

function resolveCategory(diagnostic: DiagnosticInput): DiagnosticCategory {
  if (diagnostic.category) return diagnostic.category;
  switch (diagnostic.severity) {
    case "warning":
      return "warning";
    case "suggestion":
      return "suggestion";
    case "message":
      return "message";
    default:
      return "error";
  }
}

/**
 * Deterministically classifies a FunkScript or TypeScript check diagnostic
 * and generates structured repair hints and suggested source edits.
 */
export function classifyDiagnostic(
  diagnostic: DiagnosticInput,
  source?: string,
): { funCode: FunDiagnosticCode; repairHints: DiagnosticRepairHint[] } {
  const message = stripAnsi(diagnostic.message);
  const coreMsg = stripLocationSuffix(message);
  const lines = splitLines(source);
  const category = resolveCategory(diagnostic);

  if (
    coreMsg.startsWith(
      "Non-final bare expression in effect block is not executed",
    )
  ) {
    const edits: SuggestedEdit[] = [];
    const lineText = getLine(lines, diagnostic.line);
    if (lineText) {
      const startIdx = Math.max(0, diagnostic.column - 1);
      const endIdx =
        diagnostic.endLine === diagnostic.line &&
        diagnostic.endColumn !== undefined &&
        diagnostic.endColumn - 1 > startIdx &&
        diagnostic.endColumn - 1 <= lineText.length
          ? diagnostic.endColumn - 1
          : lineText.trimEnd().length;
      const exprText = lineText.slice(startIdx, endIdx);
      if (exprText.trim().length > 0) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: endIdx + 1,
          replacement: `_ <- ${exprText}`,
          description: `Execute and discard effect with '_ <- ${exprText}'`,
        });
      }
    }
    return {
      funCode: "FUN_NON_FINAL_EFFECT",
      repairHints: [
        {
          kind: "discard-effect-bind",
          description:
            "Use '_ <- <expr>' to execute and discard an effect, or 'name <- <expr>' to bind its result.",
          edits,
        },
      ],
    };
  }

  if (
    coreMsg.startsWith(
      "Effect block must end with an explicit '=> returnValue'",
    ) ||
    coreMsg.startsWith("Effect block return must be the final statement")
  ) {
    return {
      funCode: "FUN_EFFECT_MISSING_RETURN",
      repairHints: [
        {
          kind: "explicit-return",
          description:
            "End the effect block with an explicit '=> <value>' return statement (for example '=> ()').",
          edits: [],
        },
      ],
    };
  }

  if (
    coreMsg.startsWith(
      "Function block must end with an explicit '=> returnValue'",
    )
  ) {
    return {
      funCode: "FUN_FUNCTION_MISSING_RETURN",
      repairHints: [
        {
          kind: "explicit-return",
          description:
            "End the function block with an explicit '=> <value>' return statement.",
          edits: [],
        },
      ],
    };
  }

  if (isBannedSyntaxMessage(coreMsg)) {
    return {
      funCode: "FUN_BANNED_SYNTAX",
      repairHints: buildBannedSyntaxHints(diagnostic, coreMsg, lines),
    };
  }

  if (
    diagnostic.code === "SYNTAX" ||
    diagnostic.code === "FS_SYNTAX" ||
    diagnostic.diagnosticCode === "FS_SYNTAX"
  ) {
    return {
      funCode: "FUN_PARSE_ERROR",
      repairHints: buildPrimitiveTypeHints(diagnostic, coreMsg, lines),
    };
  }

  if (
    message.includes("NonExhaustiveError<") ||
    diagnostic.code === "NON_EXHAUSTIVE_MATCH" ||
    diagnostic.diagnosticCode === "FS_NON_EXHAUSTIVE_MATCH" ||
    message.startsWith("Pattern match is not exhaustive.")
  ) {
    const arms = message.includes("NonExhaustiveError<")
      ? extractNonExhaustiveArms(message)
      : inferMissingArmsFromSource(source, diagnostic.line, message);
    const edits: SuggestedEdit[] = [];
    if (lines) {
      const insertPoint = findMatchInsertPoint(lines, diagnostic.line);
      if (insertPoint) {
        const formattedArms = arms
          .map((arm) => `${insertPoint.indent}${arm}`)
          .join("\n");
        edits.push({
          file: diagnostic.file,
          startLine: insertPoint.line,
          startColumn: insertPoint.column,
          endLine: insertPoint.line,
          endColumn: insertPoint.column,
          replacement: `\n${formattedArms}`,
          description: `Append missing match arm${arms.length === 1 ? "" : "s"}`,
        });
      }
    }
    return {
      funCode: "FUN_NON_EXHAUSTIVE_MATCH",
      repairHints: [
        {
          kind: "add-match-arms",
          description: `Add missing match arm${arms.length === 1 ? "" : "s"}: ${arms.join(", ")}`,
          edits,
        },
      ],
    };
  }

  const missingServices = extractMissingServices(message);
  if (missingServices.length > 0) {
    const provideChain = missingServices
      .map((svc) => `|> Effect.provide(${toLiveLayerName(svc)})`)
      .join(" ");
    const edits = buildProvideServiceEdits(diagnostic, lines, provideChain);
    return {
      funCode: "FUN_MISSING_SERVICE",
      repairHints: [
        {
          kind: "provide-service",
          description: `Provide missing service(s) (${missingServices.join(", ")}) using '${provideChain}'.`,
          edits,
        },
      ],
    };
  }

  const inferredServices = inferMissingServicesFromSource(
    source,
    diagnostic.line,
    coreMsg,
  );
  if (inferredServices.matched) {
    if (inferredServices.services.length > 0) {
      const provideChain = inferredServices.services
        .map((svc) => `|> Effect.provide(${toLiveLayerName(svc)})`)
        .join(" ");
      const edits = buildProvideServiceEdits(diagnostic, lines, provideChain);
      return {
        funCode: "FUN_MISSING_SERVICE",
        repairHints: [
          {
            kind: "provide-service",
            description: `Provide missing service(s) (${inferredServices.services.join(", ")}) using '${provideChain}'.`,
            edits,
          },
        ],
      };
    }
    return {
      funCode: "FUN_MISSING_SERVICE",
      repairHints: [
        {
          kind: "provide-service",
          description:
            "Provide required Effect service(s) using '|> Effect.provide(<Service>Live)'.",
          edits: [],
        },
      ],
    };
  }

  if (category === "warning") {
    return {
      funCode: "FUN_WARNING",
      repairHints: [],
    };
  }

  const repairHints: DiagnosticRepairHint[] = [];
  if (/Property '[^']+' does not exist on type 'Option<[^>]+>'/.test(message)) {
    repairHints.push({
      kind: "unwrap-option",
      description:
        "Untrusted 'js' calls return Option<unknown>; validate or match with Option.match / Schema.decodeUnknownEffect before accessing properties.",
      edits: [],
    });
  }

  return {
    funCode: diagnosticFunCode(
      diagnostic.diagnosticCode ?? diagnostic.code,
      category,
    ),
    repairHints,
  };
}

/**
 * Attaches classification and repair hints to a 0.2.6 TypeCheckDiagnostic or CLI JSON
 * diagnostic entry while preserving all existing fields.
 */
export function attachRepairHints<T extends DiagnosticInput>(
  diagnostic: T,
  source?: string,
): T & {
  funCode: FunDiagnosticCode;
  repairHints: DiagnosticRepairHint[];
} {
  const { funCode, repairHints } = classifyDiagnostic(diagnostic, source);
  return {
    ...diagnostic,
    funCode,
    repairHints,
  };
}

/**
 * Enriches a TypeCheckResult with FunkScript diagnostic codes and repair metadata,
 * omitting ANSI-formatted text fields for clean machine-readable JSON output.
 */
export function enrichCheckResult(
  result: TypeCheckResult,
  sourcesByFile?: Record<string, string>,
): JsonCheckReport {
  const diagnostics: JsonCheckDiagnostic[] = result.diagnostics.map(
    (d: TypeCheckDiagnostic) => {
      const source = sourcesByFile?.[d.file];
      const { funCode, repairHints } = classifyDiagnostic(d, source);
      const entry: JsonCheckDiagnostic = {
        file: d.file,
        line: d.line,
        column: d.column,
        ...(d.endLine !== undefined ? { endLine: d.endLine } : {}),
        ...(d.endColumn !== undefined ? { endColumn: d.endColumn } : {}),
        category: d.category,
        ...(d.code !== undefined ? { code: d.code } : {}),
        message: stripAnsi(d.message),
        funCode,
        repairHints,
      };
      return entry;
    },
  );

  return {
    schemaVersion: 1,
    success: result.success,
    errorCount: result.errorCount,
    warningCount: result.warningCount,
    diagnostics,
  };
}

/**
 * Formats a TypeCheckResult as deterministic, pretty-printed JSON.
 */
export function formatCheckJson(
  result: TypeCheckResult,
  sourcesByFile?: Record<string, string>,
): string {
  return JSON.stringify(enrichCheckResult(result, sourcesByFile), null, 2);
}
