import { getDiagnosticCatalogEntry } from "./diagnostic-catalog.js";
import { CompilerError } from "../compiler.js";
import {
  StaticSchemaError,
  GenericErrorSchemaError,
  safeCodeFrame,
  toErrorMessage,
} from "../errors.js";
import type { TypeCheckDiagnostic } from "./check.js";
import {
  EFFECT_RETURN_BIND_ACTION,
  EFFECT_RETURN_BIND_MESSAGE,
} from "./rules/control-flow.js";
import { SHADOWING_ACTION } from "./rules/shadowing.js";
import { ImportedSchemaError } from "./schemas/imported-schemas.js";
import { syntaxGuidance } from "./syntax-guidance.js";

type FailureClassification = {
  code: string;
  diagnosticCode: string;
  explanation: string;
  suggestedAction: string;
};

const POLICY_MESSAGE_SNIPPETS = [
  "TypeScript escapes are disabled by --no-ts",
  "AssemblyScript blocks are disabled by --no-ts",
  "globalThis is disabled by project policy",
  "Redundant pipeline prefix",
  "exceeds the maximum allowed depth of",
  "Early returns ('when (...) =>') are disabled by default",
  "Effect-only policy disallows",
  "Effect-only local import",
];

function classifyCompileFailure(
  compErr: CompilerError,
  schemaError: ImportedSchemaError | undefined,
  guidance: ReturnType<typeof syntaxGuidance>,
): FailureClassification {
  if (compErr.error instanceof StaticSchemaError) {
    const diagnosticCode = compErr.error.code;
    const entry = getDiagnosticCatalogEntry(diagnosticCode)!;
    return {
      code: "TYPE_ONLY_SCHEMA",
      diagnosticCode,
      explanation: entry.explanation,
      suggestedAction: entry.suggestedAction,
    };
  }
  if (guidance?.code) {
    return {
      code: guidance.code.slice(3),
      diagnosticCode: guidance.code,
      explanation:
        schemaError?.explanation ??
        guidance.explanation ??
        "The FunkScript source could not be parsed.",
      suggestedAction:
        schemaError?.suggestedAction ??
        guidance.suggestedAction ??
        "Fix the syntax at the highlighted location and run `funkscript check` again.",
    };
  }
  if (compErr.error instanceof GenericErrorSchemaError) {
    return {
      code: "UNCONSTRAINED_GENERIC_ERROR",
      diagnosticCode: "FS_UNCONSTRAINED_GENERIC_ERROR",
      explanation:
        "A generic error field needs a runtime schema derived from its type parameter constraints.",
      suggestedAction:
        "Use a field type that can be validated from its constraints, or declare a concrete error.",
    };
  }
  const msg = compErr.message;
  if (msg.includes("Typed hole")) {
    return {
      code: "TYPED_HOLE",
      diagnosticCode: "FS_TYPED_HOLE",
      explanation:
        "Typed holes are placeholders for incomplete code during drafting. They throw at runtime and are prohibited by default in completed builds and type-checking.",
      suggestedAction:
        "Implement this expression before building or type-checking.",
    };
  }
  if (
    msg.includes("FunkScript has no 'throw'") ||
    msg.includes("is unsafe because it throws")
  ) {
    return {
      code: "THROW",
      diagnosticCode: "FS_THROW",
      explanation:
        "FunkScript has no 'throw' and bans throwing APIs. Recoverable failures must be modeled using typed errors in the Effect E channel, and unrecoverable bugs should use 'Effect.die'.",
      suggestedAction:
        "Replace throwing code with Effect typed errors or schema decoding.",
    };
  }
  if (
    msg.includes("is banned by the Effect style guide") ||
    msg.includes("In-place mutation") ||
    msg.includes("quarantined")
  ) {
    return {
      code: "INPLACE_MUTATION",
      diagnosticCode: "FS_INPLACE_MUTATION",
      explanation:
        "In-place mutation is quarantined in FunkScript. Arrays and records are immutable by default outside 'mut (draft) =>' blocks.",
      suggestedAction:
        "Use immutable functional alternatives (e.g. 'Array.append', 'Array.modify') or wrap local mutations in 'mut (draft) => { ... }'.",
    };
  }
  if (msg.startsWith(EFFECT_RETURN_BIND_MESSAGE)) {
    return {
      code: "POLICY",
      diagnosticCode: "FS_POLICY",
      explanation: "The project has disabled the final effect bind shorthand.",
      suggestedAction: EFFECT_RETURN_BIND_ACTION,
    };
  }
  if (msg.includes("shadows an outer binding")) {
    return {
      code: "POLICY",
      diagnosticCode: "FS_POLICY",
      explanation:
        "Variable shadowing is disabled by project policy. Reusing an outer binding name in an inner scope can hide mistakes.",
      suggestedAction: SHADOWING_ACTION,
    };
  }
  if (POLICY_MESSAGE_SNIPPETS.some((snippet) => msg.includes(snippet))) {
    return {
      code: "POLICY",
      diagnosticCode: "FS_POLICY",
      explanation: "A configured project policy disallowed this construct.",
      suggestedAction:
        "Update the code to comply with the active project policy or adjust the policy in funkscript.config.fun.",
    };
  }
  return {
    code: schemaError ? "IMPORTED_SCHEMA" : "SYNTAX",
    diagnosticCode: schemaError?.code ?? "FS_SYNTAX",
    explanation:
      schemaError?.explanation ??
      guidance?.explanation ??
      "The FunkScript source could not be parsed.",
    suggestedAction:
      schemaError?.suggestedAction ??
      guidance?.suggestedAction ??
      "Fix the syntax at the highlighted location and run `funkscript check` again.",
  };
}

/** Translate a FunkScript compilation failure into a source diagnostic. */
export function compileFailureDiagnostic(
  err: unknown,
  filePath: string,
  source: string,
  highlightCode = false,
): TypeCheckDiagnostic {
  const compErr =
    err instanceof CompilerError
      ? err
      : new CompilerError(
          toErrorMessage(err),
          err instanceof Error ? err : new Error(toErrorMessage(err)),
        );
  const start = "span" in compErr.error ? compErr.error.span?.start : undefined;
  const errLine = start?.line ?? 1;
  const errCol = start?.column ?? 1;

  const frame = safeCodeFrame(
    source,
    { start: { line: errLine, column: errCol } },
    {
      message: compErr.message,
      highlightCode,
    },
  );

  const schemaError =
    compErr.error instanceof ImportedSchemaError ? compErr.error : undefined;
  const guidance = syntaxGuidance(compErr.message);
  const { code, diagnosticCode, explanation, suggestedAction } =
    classifyCompileFailure(compErr, schemaError, guidance);

  const header = `${filePath}:${errLine}:${errCol} - error: ${compErr.message}`;
  const related = schemaError?.related;
  const relatedText = related
    ? `\n  TypeScript declaration: ${related.file}:${related.line + 1}:${related.column + 1}`
    : "";
  const formatted = `${frame ? `${header}\n${frame}` : header}${relatedText}\n  help: ${suggestedAction}`;

  return {
    file: filePath,
    line: errLine,
    column: errCol,
    message: compErr.message,
    diagnosticCode,
    explanation,
    suggestedAction,
    ...(related
      ? {
          related: {
            file: related.file,
            line: related.line + 1,
            column: related.column + 1,
            endLine: related.endLine + 1,
            endColumn: related.endColumn + 1,
          },
        }
      : {}),
    category: "error",
    code,
    frame,
    formatted,
  };
}
