import type { Span } from "../../ast/types.js";
import type { DiagnosticCatalogEntry } from "../diagnostic-catalog.js";
import type { RuleName, resolveRuleSettings } from "../rule-settings.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export type AuthoringReport = (
  name: RuleName,
  span: Span,
  detail?: string,
) => void;

function rule<const C extends string>(
  code: C,
  summary: string,
  explanation: string,
  suggestedAction: string,
) {
  return {
    code,
    funCode: "FUN_TYPE_ERROR" as const,
    summary,
    explanation,
    suggestedAction,
  };
}

export const AUTHORING_RULES = {
  noOrDie: rule(
    "FS_NO_OR_DIE",
    "Effect.orDie converts a failure into a defect.",
    "Converting recoverable failures to defects hides them from callers.",
    "Propagate the failure or handle the expected error explicitly.",
  ),
  noSwallowedErrors: rule(
    "FS_NO_SWALLOWED_ERRORS",
    "Failure discarded by an Effect handler.",
    "Ignoring a failure or returning an unconditional success can hide unexpected errors.",
    "Handle specific expected errors and propagate unexpected failures.",
  ),
  preservePublicApi: rule(
    "FS_PUBLIC_API_CHANGED",
    "Exported contract changed.",
    "Removing an export or changing its inferred signature may affect callers.",
    "Restore the public contract or review callers and acknowledge the change.",
  ),
  preserveErrorChannels: rule(
    "FS_ERROR_CHANNEL_CHANGED",
    "Exported Effect error channel changed.",
    "Callers may lose typed recovery or need to handle a new error.",
    "Review failure handling and preserve the declared error channel unless the change is intentional.",
  ),
  noNewEscapes: rule(
    "FS_NEW_ESCAPE",
    "New interop escape.",
    "New raw TypeScript or JavaScript interop can bypass FunkScript checks.",
    "Use native FunkScript or review the new interop boundary.",
  ),
  noUnusedBindings: rule(
    "FS_NO_UNUSED_BINDINGS",
    "Unused binding.",
    "Unused bindings can indicate missing logic.",
    "Use the binding, remove it if safe or prefix an intentional discard with _.",
  ),
  requireExplicitExports: rule(
    "FS_REQUIRE_EXPLICIT_EXPORTS",
    "Missing exported return type.",
    "Exported functions need explicit return types to keep their public contracts visible.",
    "Annotate the return type, including any Effect error and service types.",
  ),
  noWildcardMatch: rule(
    "FS_NO_WILDCARD_MATCH",
    "Wildcard match arm.",
    "A wildcard in a value match can hide new cases.",
    "List the intended cases explicitly and preserve fallback behavior.",
  ),
  requireTailrec: rule(
    "FS_REQUIRE_TAILREC",
    "Recursive function lacks tailrec.",
    "Direct self-recursion needs a checked tail call.",
    "Move recursive calls into tail position before adding tailrec. Use an accumulator if necessary.",
  ),
  noConsole: rule(
    "FS_NO_CONSOLE",
    "Direct console access.",
    "Direct console calls bypass the project logging policy.",
    "Use Effect.log inside an Effect or pass a logger explicitly.",
  ),
  preferOption: rule(
    "FS_PREFER_OPTION",
    "Nullish interop type.",
    "JSOptional and JSNullish expose missing JavaScript values.",
    "Convert missing values at the boundary and use Option<T> in domain code.",
  ),
  requireTypedErrors: rule(
    "FS_REQUIRE_TYPED_ERRORS",
    "Unstructured Effect error.",
    "Broad or primitive error types make failures harder to distinguish.",
    "Use a tagged error and name it in the Effect error channel.",
  ),
  noBrandWidening: rule(
    "FS_BRAND_WIDENING",
    "A branded value widens to its underlying primitive.",
    "A widened binding, return or field accepts unrelated values with the same representation.",
    "Keep the branded type in domain contracts. Convert to a primitive only at an intentional boundary.",
  ),
  noSentinelValue: rule(
    "FS_SENTINEL_VALUE",
    "An absent identifier becomes a placeholder.",
    "Using zero or empty text for a missing ID hides absence from callers.",
    "Keep the ID in Option or model the guest case explicitly. Translate storage sentinels in the adapter.",
  ),
  noDuplicateSchema: rule(
    "FS_DUPLICATE_SCHEMA",
    "Two record schemas have the same fields.",
    "Identical shapes can drift when the same contract is maintained twice. Distinct domain concepts can share a shape intentionally.",
    "Reuse a shared schema when the invariants agree. Keep unrelated contracts separate.",
  ),
  noInvalidState: rule(
    "FS_INVALID_STATE",
    "Boolean fields may represent mutually exclusive states.",
    "Independent flags can allow conflicting states when they describe one lifecycle.",
    "Use a tagged union for exclusive states. Keep flags for independent facts.",
  ),
  noLossyFallback: rule(
    "FS_LOSSY_FALLBACK",
    "A failed decode falls back to empty data.",
    "The fallback can make malformed input indistinguishable from a successful empty result.",
    "Handle decode failure explicitly or document why the empty fallback is safe.",
  ),
  requireCheckedCallbacks: rule(
    "FS_REQUIRE_CHECKED_CALLBACKS",
    "Callback contract has no checked decoder.",
    "Callback-bearing records are compile-time contracts only. Without a generated checked decoder, foreign JavaScript callbacks and callback arguments are not validated at runtime.",
    "Keep the contract type-only, restrict it to a supported checked-decoder shape, or adapt callbacks explicitly with funkscript/callback. Set rules.requireCheckedCallbacks to 'error' to reject unchecked callback contracts.",
  ),
  maxFunctionLength: rule(
    "FS_MAX_FUNCTION_LENGTH",
    "Function too long.",
    "Function length is limited in source lines.",
    "Extract a named helper for a coherent part of the function.",
  ),
  maxParameters: rule(
    "FS_MAX_PARAMETERS",
    "Too many parameters.",
    "Function parameter count is limited.",
    "Group related parameters in a typed record.",
  ),
  maxPipelineLength: rule(
    "FS_MAX_PIPELINE_LENGTH",
    "Pipeline too long.",
    "Pipeline length is limited in stages.",
    "Name an intermediate result or extract a helper.",
  ),
} satisfies Record<RuleName, DiagnosticCatalogEntry>;

export function createAuthoringReport(
  settings: ReturnType<typeof resolveRuleSettings>,
  report: RuleDiagnostic,
): AuthoringReport {
  return (name, span, detail) => {
    const { severity } = settings[name];
    if (severity === "off") return;
    const meta = AUTHORING_RULES[name];
    report(
      span,
      meta.code.slice(3),
      detail ?? meta.summary,
      severity,
      meta.explanation,
      meta.suggestedAction,
    );
  };
}
