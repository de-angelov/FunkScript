---
title: "Diagnostics Reference"
description: "Read a JSON error, fix a missing match arm and verify the repair with the CLI."
---

`funkscript check --json` and the language server use stable `FS_*` identifiers
for diagnostics with a FunkScript-specific mapping. The LSP `Diagnostic.code`
and `data.diagnosticCode` match the CLI JSON `code`; TypeScript diagnostics
without a mapping retain their numeric TypeScript code.

Use `funkscript explain <code>` for the summary, explanation, and suggested
action for a diagnostic. For example:

```sh
funkscript explain FS_UNHANDLED_ERROR
funkscript explain FS_NON_EXHAUSTIVE_MATCH --json
funkscript explain --list
```

The explain command also accepts the corresponding `FUN_*` presentation codes,
compiler intermediate codes, and numeric TypeScript identifiers in `TS####`
form. The old LSP lexer identifier `FS_LEXER` remains accepted as an alias for
`FS_SYNTAX`.

## Fix a missing match arm

Save this intentionally incomplete example as `area.fun` in a FunkScript project.

```funkscript
schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
```

Run `npx funkscript check area.fun --json`. The first diagnostic has code
`FS_NON_EXHAUSTIVE_MATCH` and names the missing variant `Rect`. Use
`npx funkscript explain FS_NON_EXHAUSTIVE_MATCH` to see why it matters.

Keep the schema. Replace the function with one that computes both areas.

```funkscript
export area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
  | Rect(width, height) => width * height
```

Run the same check again. Expect `success: true` and zero errors. Test a
rectangle of width 3 and height 4. A wildcard returning zero would silence
the diagnostic but give the wrong answer instead of 12.

## Investigate a project rule

If a file passes in one folder and fails in another, run
`npx funkscript config rules --file src/main.fun --json` with each actual
path. Compare the active rules before changing project settings. Run
`npx funkscript check src --json` after the edit to include callers.

See [configuration](../configuration/), the [agent workflow](../../guides/agents/) and the [CLI reference](../cli/).

## Diagnostic catalog

| Code                             | Broad code                 | Summary                                                            |
| -------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| `FS_NO_OR_DIE`                   | `FUN_TYPE_ERROR`           | Effect.orDie converts a failure into a defect.                     |
| `FS_NO_SWALLOWED_ERRORS`         | `FUN_TYPE_ERROR`           | Failure discarded by an Effect handler.                            |
| `FS_PUBLIC_API_CHANGED`          | `FUN_TYPE_ERROR`           | Exported contract changed.                                         |
| `FS_ERROR_CHANNEL_CHANGED`       | `FUN_TYPE_ERROR`           | Exported Effect error channel changed.                             |
| `FS_NEW_ESCAPE`                  | `FUN_TYPE_ERROR`           | New interop escape.                                                |
| `FS_NO_UNUSED_BINDINGS`          | `FUN_TYPE_ERROR`           | Unused binding.                                                    |
| `FS_REQUIRE_EXPLICIT_EXPORTS`    | `FUN_TYPE_ERROR`           | Missing exported return type.                                      |
| `FS_NO_WILDCARD_MATCH`           | `FUN_TYPE_ERROR`           | Wildcard match arm.                                                |
| `FS_REQUIRE_TAILREC`             | `FUN_TYPE_ERROR`           | Recursive function lacks tailrec.                                  |
| `FS_NO_CONSOLE`                  | `FUN_TYPE_ERROR`           | Direct console access.                                             |
| `FS_PREFER_OPTION`               | `FUN_TYPE_ERROR`           | Nullish interop type.                                              |
| `FS_REQUIRE_TYPED_ERRORS`        | `FUN_TYPE_ERROR`           | Unstructured Effect error.                                         |
| `FS_BRAND_WIDENING`              | `FUN_TYPE_ERROR`           | A branded value widens to its underlying primitive.                |
| `FS_SENTINEL_VALUE`              | `FUN_TYPE_ERROR`           | An absent identifier becomes a placeholder.                        |
| `FS_DUPLICATE_SCHEMA`            | `FUN_TYPE_ERROR`           | Two record schemas have the same fields.                           |
| `FS_INVALID_STATE`               | `FUN_TYPE_ERROR`           | Boolean fields may represent mutually exclusive states.            |
| `FS_LOSSY_FALLBACK`              | `FUN_TYPE_ERROR`           | A failed decode falls back to empty data.                          |
| `FS_REQUIRE_CHECKED_CALLBACKS`   | `FUN_TYPE_ERROR`           | Callback contract has no checked decoder.                          |
| `FS_MAX_FUNCTION_LENGTH`         | `FUN_TYPE_ERROR`           | Function too long.                                                 |
| `FS_MAX_PARAMETERS`              | `FUN_TYPE_ERROR`           | Too many parameters.                                               |
| `FS_MAX_PIPELINE_LENGTH`         | `FUN_TYPE_ERROR`           | Pipeline too long.                                                 |
| `FS_ANY_ACCESS`                  | `FUN_TYPE_ERROR`           | Accessing a value typed as `any`.                                  |
| `FS_ANY_BIND`                    | `FUN_TYPE_ERROR`           | Binding a value typed as `any`.                                    |
| `FS_ANY_BINDING`                 | `FUN_TYPE_ERROR`           | Binding a value typed as `any` in an Effect block.                 |
| `FS_ANY_CALL`                    | `FUN_TYPE_ERROR`           | Calling a value typed as `any`.                                    |
| `FS_CAPTURED_MUT`                | `FUN_TYPE_ERROR`           | A mutable draft is captured across an Effect or parallel boundary. |
| `FS_CHECKED_DECODER_UNSUPPORTED` | `FUN_TYPE_ERROR`           | A record contract has no supported checked decoder.                |
| `FS_CONTRACT_DECODER`            | `FUN_TYPE_ERROR`           | A compile-time record contract has no `FromUnknown` decoder.       |
| `FS_DETACHED_FIBER`              | `FUN_TYPE_ERROR`           | A detached fiber is not owned by its caller.                       |
| `FS_DUPLICATE_SERVICE_TAG`       | `FUN_TYPE_ERROR`           | A service tag is declared more than once.                          |
| `FS_EAGER_SUCCEED`               | `FUN_TYPE_ERROR`           | A computation runs eagerly inside `Effect.succeed`.                |
| `FS_EARLY_RETURN`                | `FUN_TYPE_ERROR`           | An early return is disabled by the active language policy.         |
| `FS_EFFECT_RUN`                  | `FUN_TYPE_ERROR`           | An Effect runner is used outside an entry module.                  |
| `FS_ENV_GLOBAL`                  | `FUN_TYPE_ERROR`           | An ambient environment variable API is used in library code.       |
| `FS_GENERIC_SERVICE_DIRECT_CALL` | `FUN_TYPE_ERROR`           | A direct call is made on a generic service.                        |
| `FS_HIDDEN_INPUT`                | `FUN_TYPE_ERROR`           | A nondeterministic global input is used.                           |
| `FS_IDIOMATIC`                   | `FUN_TYPE_ERROR`           | The source does not follow the requested idiomatic style.          |
| `FS_IMPORTED_SCHEMA`             | `FUN_TYPE_ERROR`           | An imported TypeScript schema shape is unsupported.                |
| `FS_INDEX_OPTION_PROPERTY`       | `FUN_TYPE_ERROR`           | A property is accessed on an optional indexed array value.         |
| `FS_INPLACE_MUTATION`            | `FUN_BANNED_SYNTAX`        | In-place mutation is used outside a mutable draft.                 |
| `FS_MANUAL_SEMAPHORE`            | `FUN_TYPE_ERROR`           | A semaphore permit is acquired or released manually.               |
| `FS_MISSING_SERVICE`             | `FUN_MISSING_SERVICE`      | An Effect requires a service not provided by its environment.      |
| `FS_MIXED_SCRIPT_IDENTIFIER`     | `FUN_WARNING`              | An identifier mixes writing systems.                               |
| `FS_NATIVE_API`                  | `FUN_TYPE_ERROR`           | An unmanaged native JavaScript or Node API is used.                |
| `FS_NESTED_EFFECT`               | `FUN_TYPE_ERROR`           | An Effect is returned from inside an Effect block.                 |
| `FS_NESTED_MATCH`                | `FUN_TYPE_ERROR`           | A match exceeds the configured nesting depth.                      |
| `FS_NON_EXHAUSTIVE_MATCH`        | `FUN_NON_EXHAUSTIVE_MATCH` | A pattern match does not handle every possible case.               |
| `FS_POLICY`                      | `FUN_TYPE_ERROR`           | A construct is disallowed by project policy.                       |
| `FS_PREMATURE_FINALIZER_CLOSE`   | `FUN_TYPE_ERROR`           | A resource with a finalizer may be closed before its use ends.     |
| `FS_PROCESS_EXIT`                | `FUN_TYPE_ERROR`           | The process is terminated directly from library code.              |
| `FS_PROCESS_GLOBAL`              | `FUN_TYPE_ERROR`           | A process-global API is used outside the entry boundary.           |
| `FS_PROMISE_BIND`                | `FUN_TYPE_ERROR`           | A raw Promise is bound in an Effect block.                         |
| `FS_REF_RACE`                    | `FUN_TYPE_ERROR`           | A Ref is read and then written as separate operations.             |
| `FS_REDUNDANT_OPTION_WRAP`       | `FUN_TYPE_ERROR`           | An Option value is wrapped in another Option unnecessarily.        |
| `FS_NON_TAIL_RECURSION`          | `FUN_PARSE_ERROR`          | Invalid tailrec declaration.                                       |
| `FS_INVALID_REGEX`               | `FUN_PARSE_ERROR`          | Invalid regular expression literal.                                |
| `FS_STRING_CONVERSION`           | `FUN_TYPE_ERROR`           | Unsafe implicit string conversion.                                 |
| `FS_SYNTAX`                      | `FUN_PARSE_ERROR`          | The source could not be parsed.                                    |
| `FS_THROW`                       | `FUN_BANNED_SYNTAX`        | A throwing operation is used.                                      |
| `FS_TOP_LEVEL_REF`               | `FUN_TYPE_ERROR`           | A mutable Ref is allocated at module scope.                        |
| `FS_TYPED_HOLE`                  | `FUN_TYPE_ERROR`           | An unfinished typed hole remains in the source.                    |
| `FS_TYPE_ONLY_SCHEMA`            | `FUN_TYPE_ERROR`           | A type-only declaration was used as a runtime schema.              |
| `FS_UNBOUNDED_CONCURRENCY`       | `FUN_WARNING`              | Unbounded concurrency is configured.                               |
| `FS_UNBOUNDED_QUEUE`             | `FUN_WARNING`              | An unbounded queue is created.                                     |
| `FS_UNCONSTRAINED_GENERIC_ERROR` | `FUN_TYPE_ERROR`           | A generic error type parameter has no schema-backed constraint.    |
| `FS_UNHANDLED_ERROR`             | `FUN_TYPE_ERROR`           | An Effect error channel does not match the expected failure type.  |
| `FS_UNHANDLED_NULLISH`           | `FUN_TYPE_ERROR`           | A nullable value is used without handling its nullish case.        |
| `FS_UNSAFE_REFLECT`              | `FUN_TYPE_ERROR`           | An unsafe reflection API is used.                                  |
| `FS_UNTYPED_ERROR`               | `FUN_TYPE_ERROR`           | A failure uses an untyped primitive value.                         |
| `FS_UNREACHABLE_MATCH_ARM`       | `FUN_WARNING`              | A match arm cannot be reached.                                     |

The code-backed registry in `src/compiler/diagnostic-catalog.ts` is the source
for stable identifiers, broad `FUN_*` classifications, and per-code
explanations. Its entries are tested against compiler rule emissions and both
diagnostic presentation surfaces.
