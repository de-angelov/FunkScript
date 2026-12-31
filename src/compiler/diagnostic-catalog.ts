import { AUTHORING_RULES } from "./rules/authoring-report.js";
/** Public diagnostic identifiers and their user-facing explanations. */
export const FUN_DIAGNOSTIC_CODES = [
  "FUN_NON_FINAL_EFFECT",
  "FUN_EFFECT_MISSING_RETURN",
  "FUN_FUNCTION_MISSING_RETURN",
  "FUN_BANNED_SYNTAX",
  "FUN_PARSE_ERROR",
  "FUN_NON_EXHAUSTIVE_MATCH",
  "FUN_MISSING_SERVICE",
  "FUN_TYPE_ERROR",
  "FUN_WARNING",
] as const;

export type FunDiagnosticCode = (typeof FUN_DIAGNOSTIC_CODES)[number];

export interface DiagnosticCatalogEntry {
  /** Stable identifier returned by CLI JSON and the LSP. */
  code: string;
  funCode: FunDiagnosticCode;
  summary: string;
  explanation: string;
  suggestedAction: string;
}

/**
 * Canonical stable FunkScript diagnostic catalog.
 *
 * Keep this list complete for codes produced by compiler rules, compilation
 * failures, TypeScript enrichment, and CLI-only checks. `funCode` is the
 * default broad classification; message-specific classifiers may provide a
 * more specific presentation for legacy diagnostics such as FS_SYNTAX.
 */
export const DIAGNOSTIC_CATALOG = [
  ...Object.values(AUTHORING_RULES),
  {
    code: "FS_ANY_ACCESS",
    funCode: "FUN_TYPE_ERROR",
    summary: "Accessing a value typed as `any`.",
    explanation:
      "The value has escaped FunkScript's checked type system and is typed as `any`.",
    suggestedAction:
      "Use a concrete type or validate unknown data at the boundary.",
  },
  {
    code: "FS_ANY_BIND",
    funCode: "FUN_TYPE_ERROR",
    summary: "Binding a value typed as `any`.",
    explanation:
      "The value has escaped FunkScript's checked type system and is typed as `any`.",
    suggestedAction:
      "Use a concrete type or validate unknown data at the boundary.",
  },
  {
    code: "FS_ANY_BINDING",
    funCode: "FUN_TYPE_ERROR",
    summary: "Binding a value typed as `any` in an Effect block.",
    explanation: "The Effect binding would introduce an unchecked `any` value.",
    suggestedAction:
      "Give the value a concrete type or validate unknown data before binding it.",
  },
  {
    code: "FS_ANY_CALL",
    funCode: "FUN_TYPE_ERROR",
    summary: "Calling a value typed as `any`.",
    explanation:
      "The callable value has escaped FunkScript's checked type system.",
    suggestedAction:
      "Give the callable a concrete function type or validate it at the boundary.",
  },
  {
    code: "FS_CAPTURED_MUT",
    funCode: "FUN_TYPE_ERROR",
    summary:
      "A mutable draft is captured across an Effect or parallel boundary.",
    explanation:
      "Captured mutable state can be accessed concurrently and violate isolation.",
    suggestedAction:
      "Keep mutation local to the draft block or pass immutable values across the boundary.",
  },
  {
    code: "FS_CHECKED_DECODER_UNSUPPORTED",
    funCode: "FUN_TYPE_ERROR",
    summary: "A record contract has no supported checked decoder.",
    explanation:
      "The generated checked decoder does not support this contract shape or callback signature.",
    suggestedAction:
      "Use a supported primitive, literal/union, Array/Record container, or verified data-schema callback shape, or add an explicit checked adapter.",
  },
  {
    code: "FS_CONTRACT_DECODER",
    funCode: "FUN_TYPE_ERROR",
    summary: "A compile-time record contract has no `FromUnknown` decoder.",
    explanation:
      "A record containing functions or Effects is a compile-time contract, not a runtime data schema.",
    suggestedAction:
      "Use `DecodeChecked` when supported, or validate the data separately and add an explicit checked callback boundary.",
  },
  {
    code: "FS_DETACHED_FIBER",
    funCode: "FUN_TYPE_ERROR",
    summary: "A detached fiber is not owned by its caller.",
    explanation:
      "Detached fibers can outlive their caller without a structured lifetime owner.",
    suggestedAction:
      "Use `Effect.forkScoped` or `Effect.forkChild`, or manage long-lived work in a Layer.",
  },
  {
    code: "FS_DUPLICATE_SERVICE_TAG",
    funCode: "FUN_TYPE_ERROR",
    summary: "A service tag is declared more than once.",
    explanation:
      "Duplicate service tags make dependency resolution ambiguous across modules.",
    suggestedAction:
      "Keep one declaration for the service tag and reuse its exported definition.",
  },
  {
    code: "FS_EAGER_SUCCEED",
    funCode: "FUN_TYPE_ERROR",
    summary: "A computation runs eagerly inside `Effect.succeed`.",
    explanation:
      "`Effect.succeed` captures a value; it does not defer evaluation of its argument.",
    suggestedAction:
      "Use `Effect.sync` for synchronous work or `Effect.suspend` for deferred Effect construction.",
  },
  {
    code: "FS_EARLY_RETURN",
    funCode: "FUN_TYPE_ERROR",
    summary: "An early return is disabled by the active language policy.",
    explanation:
      "The configured policy requires expressions to use explicit control flow.",
    suggestedAction:
      "Rewrite the branch as a `match`, or enable early returns in project policy.",
  },
  {
    code: "FS_EFFECT_RUN",
    funCode: "FUN_TYPE_ERROR",
    summary: "An Effect runner is used outside an entry module.",
    explanation:
      "Running an Effect inside library code breaks composition and ownership of the runtime boundary.",
    suggestedAction:
      "Return the composed Effect and run it once at the application entry point.",
  },
  {
    code: "FS_ENV_GLOBAL",
    funCode: "FUN_TYPE_ERROR",
    summary: "An ambient environment variable API is used in library code.",
    explanation: "Ambient environment access hides configuration dependencies.",
    suggestedAction: "Use Effect Config or pass configuration explicitly.",
  },
  {
    code: "FS_GENERIC_SERVICE_DIRECT_CALL",
    funCode: "FUN_TYPE_ERROR",
    summary: "A direct call is made on a generic service.",
    explanation:
      "Effect v4 removed static service accessors, so a direct call resolves through an untyped service instance and loses the generic success type.",
    suggestedAction:
      "Bind the service in an effect block and pass it to a helper annotated with `Service<T>`.",
  },
  {
    code: "FS_HIDDEN_INPUT",
    funCode: "FUN_TYPE_ERROR",
    summary: "A nondeterministic global input is used.",
    explanation:
      "Hidden time, randomness, or runtime input makes behavior difficult to test deterministically.",
    suggestedAction:
      "Use Effect services such as Clock or Random, or pass the input explicitly.",
  },
  {
    code: "FS_IDIOMATIC",
    funCode: "FUN_TYPE_ERROR",
    summary: "The source does not follow the requested idiomatic style.",
    explanation:
      "The `check --idiomatic` audit found non-ambient TypeScript code inside a `ts { }` block or raw `Schema.Struct`/`Schema.Union`/`Schema.TaggedStruct`/`Schema.TaggedUnion` constructors where native FunkScript `schema` syntax applies.",
    suggestedAction:
      "Use native FunkScript `schema` declarations and expressions instead of raw Effect schema constructors or non-ambient `ts { }` blocks.",
  },
  {
    code: "FS_IMPORTED_SCHEMA",
    funCode: "FUN_TYPE_ERROR",
    summary: "An imported TypeScript schema shape is unsupported.",
    explanation:
      "FunkScript could not safely represent the imported declaration as a local schema or contract.",
    suggestedAction:
      "Simplify the declaration to a supported data shape or provide an explicit adapter.",
  },
  {
    code: "FS_INDEX_OPTION_PROPERTY",
    funCode: "FUN_TYPE_ERROR",
    summary: "A property is accessed on an optional indexed array value.",
    explanation:
      "Array indexing may not find an element and therefore returns an Option.",
    suggestedAction:
      "Match or unwrap the Option before accessing the element's properties.",
  },
  {
    code: "FS_INPLACE_MUTATION",
    funCode: "FUN_BANNED_SYNTAX",
    summary: "In-place mutation is used outside a mutable draft.",
    explanation:
      "FunkScript keeps values immutable unless mutation is isolated in a draft block.",
    suggestedAction:
      "Use immutable collection operations or a `mut (draft) =>` block.",
  },
  {
    code: "FS_MANUAL_SEMAPHORE",
    funCode: "FUN_TYPE_ERROR",
    summary: "A semaphore permit is acquired or released manually.",
    explanation:
      "Manual permit management can leak permits when a fiber is interrupted.",
    suggestedAction:
      "Use `semaphore.withPermits(n)(effect)` to guarantee release.",
  },
  {
    code: "FS_MISSING_SERVICE",
    funCode: "FUN_MISSING_SERVICE",
    summary: "An Effect requires a service not provided by its environment.",
    explanation:
      "The Effect's environment channel contains a service that is not available at this call site.",
    suggestedAction:
      "Provide the service with `Effect.provide(<Service>Live)` or update the declared requirements.",
  },
  {
    code: "FS_MIXED_SCRIPT_IDENTIFIER",
    funCode: "FUN_WARNING",
    summary: "An identifier mixes writing systems.",
    explanation:
      "Mixed-script identifiers are hard to read and can hide visually confusable characters.",
    suggestedAction:
      "Use one writing system per identifier, or rename it to avoid ambiguous characters.",
  },
  {
    code: "FS_NATIVE_API",
    funCode: "FUN_TYPE_ERROR",
    summary: "An unmanaged native JavaScript or Node API is used.",
    explanation:
      "The API bypasses the project's managed Effect runtime and resource model.",
    suggestedAction:
      "Use an Effect ecosystem equivalent or isolate the foreign call explicitly.",
  },
  {
    code: "FS_NESTED_EFFECT",
    funCode: "FUN_TYPE_ERROR",
    summary: "An Effect is returned from inside an Effect block.",
    explanation:
      "Returning an Effect value directly creates a nested Effect instead of composing it.",
    suggestedAction: "Bind the Effect with `<-` before returning its result.",
  },
  {
    code: "FS_NESTED_MATCH",
    funCode: "FUN_TYPE_ERROR",
    summary: "A match exceeds the configured nesting depth.",
    explanation:
      "Match depth increases inside match arm bodies and resets at function boundaries. The default maximum is 2. Set `maxMatchDepth` to 0 to allow unlimited depth.",
    suggestedAction:
      "Flatten the branches, extract a named helper, or raise `maxMatchDepth` in `funkscript.config.fun`.",
  },
  {
    code: "FS_NON_EXHAUSTIVE_MATCH",
    funCode: "FUN_NON_EXHAUSTIVE_MATCH",
    summary: "A pattern match does not handle every possible case.",
    explanation:
      "The scrutinee can contain a variant that has no matching arm.",
    suggestedAction:
      "Add arms for the missing variants or use a wildcard `| _ => ...` arm.",
  },
  {
    code: "FS_POLICY",
    funCode: "FUN_TYPE_ERROR",
    summary: "A construct is disallowed by project policy.",
    explanation: "The active project configuration prohibits this construct.",
    suggestedAction:
      "Change the source to comply with the policy or update `funkscript.config.fun`.",
  },
  {
    code: "FS_PREMATURE_FINALIZER_CLOSE",
    funCode: "FUN_TYPE_ERROR",
    summary: "A resource with a finalizer may be closed before its use ends.",
    explanation:
      "The resource lifetime is shorter than the lifetime of the value that escapes.",
    suggestedAction:
      "Keep the resource inside a scoped Effect or use the unscoped resource constructor when appropriate.",
  },
  {
    code: "FS_PROCESS_EXIT",
    funCode: "FUN_TYPE_ERROR",
    summary: "The process is terminated directly from library code.",
    explanation:
      "Process termination bypasses normal Effect completion and resource finalization.",
    suggestedAction:
      "Return an exit result to the application entry point and terminate there.",
  },
  {
    code: "FS_PROCESS_GLOBAL",
    funCode: "FUN_TYPE_ERROR",
    summary: "A process-global API is used outside the entry boundary.",
    explanation:
      "Process-global behavior hides dependencies and is not composable in library code.",
    suggestedAction:
      "Use an Effect service or pass the required capability explicitly.",
  },
  {
    code: "FS_PROMISE_BIND",
    funCode: "FUN_TYPE_ERROR",
    summary: "A raw Promise is bound in an Effect block.",
    explanation:
      "A native Promise is not automatically part of the Effect workflow.",
    suggestedAction:
      "Lift it with `<- js <expr>` or wrap it with `Effect.tryPromise`.",
  },
  {
    code: "FS_REF_RACE",
    funCode: "FUN_TYPE_ERROR",
    summary: "A Ref is read and then written as separate operations.",
    explanation:
      "The separate operations are not atomic and can race with concurrent fibers.",
    suggestedAction:
      "Use `Ref.update` or `Ref.modify` for an atomic transition.",
  },
  {
    code: "FS_REDUNDANT_OPTION_WRAP",
    funCode: "FUN_TYPE_ERROR",
    summary: "An Option value is wrapped in another Option unnecessarily.",
    explanation:
      "The operation produces a nested Option where an existing Option is already present.",
    suggestedAction:
      "Use the existing Option directly or flatten the nested Option intentionally.",
  },
  {
    code: "FS_NON_TAIL_RECURSION",
    funCode: "FUN_PARSE_ERROR",
    summary: "Invalid tailrec declaration.",
    explanation:
      "Every self-reference in a tailrec function must be a direct call in a return position.",
    suggestedAction:
      "Move pending work into an accumulator argument, or remove tailrec to use ordinary recursion.",
  },
  {
    code: "FS_INVALID_REGEX",
    funCode: "FUN_PARSE_ERROR",
    summary: "Invalid regular expression literal.",
    explanation:
      "The regular expression is incomplete or invalid for the compiler runtime.",
    suggestedAction:
      "Check the closing slash, escapes, character classes and flags.",
  },
  {
    code: "FS_STRING_CONVERSION",
    funCode: "FUN_TYPE_ERROR",
    summary: "Unsafe implicit string conversion.",
    explanation:
      "String interpolation requires primitive values and '+' adds numbers or joins strings; composite values would print '[object Object]' or another opaque representation.",
    suggestedAction:
      "Interpolate a String, Number, or Boolean, extract fields explicitly, or use an explicit formatter such as Formatter.format or Inspectable.toStringUnknown.",
  },
  {
    code: "FS_SYNTAX",
    funCode: "FUN_PARSE_ERROR",
    summary: "The source could not be parsed.",
    explanation:
      "The source contains syntax that the FunkScript parser or compiler cannot accept.",
    suggestedAction:
      "Fix the highlighted syntax and run `funkscript check` again.",
  },
  {
    code: "FS_THROW",
    funCode: "FUN_BANNED_SYNTAX",
    summary: "A throwing operation is used.",
    explanation:
      "FunkScript models recoverable failures as typed Effect errors instead of unchecked throws.",
    suggestedAction:
      "Use typed Effect errors or schema decoding for recoverable failures.",
  },
  {
    code: "FS_TOP_LEVEL_REF",
    funCode: "FUN_TYPE_ERROR",
    summary: "A mutable Ref is allocated at module scope.",
    explanation:
      "A module-level mutable Ref creates shared state with an implicit lifetime.",
    suggestedAction:
      "Allocate the Ref in an Effect or service whose lifetime is explicit.",
  },
  {
    code: "FS_TYPED_HOLE",
    funCode: "FUN_TYPE_ERROR",
    summary: "An unfinished typed hole remains in the source.",
    explanation:
      "Typed holes are drafting placeholders that fail at runtime and are rejected by default.",
    suggestedAction:
      "Implement the expression before building or type-checking.",
  },
  {
    code: "FS_TYPE_ONLY_SCHEMA",
    funCode: "FUN_TYPE_ERROR",
    summary: "A type-only declaration was used as a runtime schema.",
    explanation:
      "A type-only declaration has no runtime value to decode input.",
    suggestedAction:
      "Use a runtime schema for the data and keep callbacks or other static fields separate.",
  },
  {
    code: "FS_UNBOUNDED_CONCURRENCY",
    funCode: "FUN_WARNING",
    summary: "Unbounded concurrency is configured.",
    explanation:
      "An unbounded workload can exhaust sockets, descriptors, or memory during a burst.",
    suggestedAction: "Specify an explicit concurrency limit.",
  },
  {
    code: "FS_UNBOUNDED_QUEUE",
    funCode: "FUN_WARNING",
    summary: "An unbounded queue is created.",
    explanation:
      "An unbounded queue can grow until it exhausts available memory.",
    suggestedAction: "Use a bounded queue or a dropping/sliding strategy.",
  },
  {
    code: "FS_UNCONSTRAINED_GENERIC_ERROR",
    funCode: "FUN_TYPE_ERROR",
    summary: "A generic error type parameter has no schema-backed constraint.",
    explanation:
      "Generic errors are constructed at call sites, so a type parameter's runtime schema must come from its constraint. Without one, fields validate with Schema.Unknown.",
    suggestedAction:
      "Constrain the parameter to a data schema or primitive schema type, or declare concrete errors instead.",
  },
  {
    code: "FS_UNHANDLED_ERROR",
    funCode: "FUN_TYPE_ERROR",
    summary:
      "An Effect error channel does not match the expected failure type.",
    explanation:
      "The Effect's typed error channel is incompatible with the expected error channel.",
    suggestedAction:
      "Handle the error with `Effect.catchTag`/`Effect.catch`, or update the declared error type.",
  },
  {
    code: "FS_UNHANDLED_NULLISH",
    funCode: "FUN_TYPE_ERROR",
    summary: "A nullable value is used without handling its nullish case.",
    explanation:
      "The value may be null or undefined and must be narrowed before use.",
    suggestedAction:
      "Handle the nullish case with a match or validate the value before using it.",
  },
  {
    code: "FS_UNSAFE_REFLECT",
    funCode: "FUN_TYPE_ERROR",
    summary: "An unsafe reflection API is used.",
    explanation:
      "Unrestricted reflection bypasses static guarantees and can inspect or mutate unsupported shapes.",
    suggestedAction:
      "Use a typed API or a validated boundary instead of unsafe reflection.",
  },
  {
    code: "FS_UNTYPED_ERROR",
    funCode: "FUN_TYPE_ERROR",
    summary: "A failure uses an untyped primitive value.",
    explanation:
      "Raw strings and numbers do not provide a stable, typed error contract.",
    suggestedAction: "Declare a tagged error type and fail with that value.",
  },
  {
    code: "FS_UNREACHABLE_MATCH_ARM",
    funCode: "FUN_WARNING",
    summary: "A match arm cannot be reached.",
    explanation:
      "An earlier arm already covers the cases this arm could match.",
    suggestedAction:
      "Remove the arm or move it before the broader matching arm.",
  },
] as const satisfies readonly DiagnosticCatalogEntry[];

export type StableDiagnosticCode = (typeof DIAGNOSTIC_CATALOG)[number]["code"];

/** Compiler-internal codes that predate stable `FS_*` identifiers. */
export const INTERMEDIATE_DIAGNOSTIC_CODES = {
  FS_LEXER: "FS_SYNTAX",
  SYNTAX: "FS_SYNTAX",
  IMPORTED_SCHEMA: "FS_IMPORTED_SCHEMA",
  TYPED_HOLE: "FS_TYPED_HOLE",
  THROW: "FS_THROW",
  NON_TAIL_RECURSION: "FS_NON_TAIL_RECURSION",
  INVALID_REGEX: "FS_INVALID_REGEX",
  INPLACE_MUTATION: "FS_INPLACE_MUTATION",
  POLICY: "FS_POLICY",
  PROMISE_BIND: "FS_PROMISE_BIND",
  UNHANDLED_ERROR: "FS_UNHANDLED_ERROR",
  MISSING_SERVICE: "FS_MISSING_SERVICE",
  NON_EXHAUSTIVE_MATCH: "FS_NON_EXHAUSTIVE_MATCH",
  CHECKED_DECODER_UNSUPPORTED: "FS_CHECKED_DECODER_UNSUPPORTED",
  CONTRACT_DECODER: "FS_CONTRACT_DECODER",
} as const satisfies Record<string, StableDiagnosticCode>;

/** Runtime fallback used for TypeScript diagnostics without a stable mapping. */
export function diagnosticFunCode(
  code: number | string | undefined,
  category?: string,
): FunDiagnosticCode {
  if (typeof code === "number") {
    return category === "warning" ? "FUN_WARNING" : "FUN_TYPE_ERROR";
  }
  const stableCode =
    code && code in INTERMEDIATE_DIAGNOSTIC_CODES
      ? INTERMEDIATE_DIAGNOSTIC_CODES[
          code as keyof typeof INTERMEDIATE_DIAGNOSTIC_CODES
        ]
      : code;
  const entry = DIAGNOSTIC_CATALOG.find(
    (candidate) => candidate.code === stableCode,
  );
  return (
    entry?.funCode ??
    (category === "warning" ? "FUN_WARNING" : "FUN_TYPE_ERROR")
  );
}

export function getDiagnosticCatalogEntry(
  code: string,
): DiagnosticCatalogEntry | undefined {
  const stableCode =
    code in INTERMEDIATE_DIAGNOSTIC_CODES
      ? INTERMEDIATE_DIAGNOSTIC_CODES[
          code as keyof typeof INTERMEDIATE_DIAGNOSTIC_CODES
        ]
      : code;
  return DIAGNOSTIC_CATALOG.find((entry) => entry.code === stableCode);
}

export interface DiagnosticExplainEntry {
  code: string;
  stableCode?: string;
  funCode?: FunDiagnosticCode;
  summary: string;
  explanation: string;
  suggestedAction: string;
}

export const FUN_CODE_CATALOG = {
  FUN_NON_FINAL_EFFECT: {
    summary: "A non-final effect expression is not executed.",
    explanation:
      "Bare expressions inside an Effect block are not implicitly sequenced.",
    suggestedAction: "Bind it with `<-` or discard it with `_ <-`.",
  },
  FUN_EFFECT_MISSING_RETURN: {
    summary: "An Effect block has no explicit final return.",
    explanation: "Effect blocks must end with an explicit `=> <value>` return.",
    suggestedAction: "Add a final `=> <value>` statement.",
  },
  FUN_FUNCTION_MISSING_RETURN: {
    summary: "A function block has no explicit final return.",
    explanation:
      "Function blocks must end with an explicit `=> <value>` return.",
    suggestedAction: "Add a final `=> <value>` statement.",
  },
  FUN_BANNED_SYNTAX: {
    summary: "The source uses syntax that FunkScript prohibits.",
    explanation:
      "The construct is disallowed by FunkScript's syntax or safety rules.",
    suggestedAction: "Use the suggested FunkScript or Effect alternative.",
  },
  FUN_PARSE_ERROR: {
    summary: "The source could not be parsed.",
    explanation: "The parser found invalid or incomplete FunkScript syntax.",
    suggestedAction: "Fix the syntax at the highlighted location.",
  },
  FUN_NON_EXHAUSTIVE_MATCH: {
    summary: "A pattern match does not handle every possible case.",
    explanation: "One or more variants are missing from the match arms.",
    suggestedAction: "Add the missing arms or a wildcard fallback.",
  },
  FUN_MISSING_SERVICE: {
    summary: "An Effect service is missing from the environment.",
    explanation:
      "The Effect requires a service that has not been provided at this call site.",
    suggestedAction: "Provide the missing service with `Effect.provide`.",
  },
  FUN_TYPE_ERROR: {
    summary: "A TypeScript type check failed.",
    explanation:
      "The generated TypeScript does not satisfy the source's declared types.",
    suggestedAction: "Make the value's type compatible with the expected type.",
  },
  FUN_WARNING: {
    summary: "A non-fatal diagnostic was reported.",
    explanation: "The check found a warning that does not prevent compilation.",
    suggestedAction: "Review the warning and apply its suggested improvement.",
  },
} as const satisfies Record<
  FunDiagnosticCode,
  Pick<DiagnosticCatalogEntry, "summary" | "explanation" | "suggestedAction">
>;

export function getDiagnosticExplainEntry(
  code: string,
): DiagnosticExplainEntry | undefined {
  const stableEntry = getDiagnosticCatalogEntry(code);
  if (stableEntry) {
    return {
      ...stableEntry,
      code,
      ...(code !== stableEntry.code ? { stableCode: stableEntry.code } : {}),
    };
  }

  if (code in FUN_CODE_CATALOG) {
    const funCode = code as FunDiagnosticCode;
    return { code, funCode, ...FUN_CODE_CATALOG[funCode] };
  }

  const numericFallback = /^TS(\d+)$/.exec(code);
  if (numericFallback) {
    return {
      code,
      summary: `TypeScript diagnostic TS${numericFallback[1]}.`,
      explanation:
        "The TypeScript checker reported a diagnostic for the generated source.",
      suggestedAction:
        "Use the diagnostic message and source location to correct the type or syntax error.",
    };
  }

  return undefined;
}
