# Hover and Diagnostics DX Analysis (P0)

This document records the developer-experience analysis and the P0 fixes applied
to hover content and diagnostics. The goal was to make FunScript the primary
surface while still exposing the underlying TypeScript types when they add
useful detail.

## Problems observed

1. **Hover mixed two dialects.** Some hovers rendered FunScript types
   (`String`, `Number`, `Array<T>`), while others leaked native TypeScript
   (`string`, `number`, `ReadonlyArray<T>`, `Effect.Effect<...>`).
2. **Coarse or missing hover types.** Record properties often showed
   `Array<unknown>` / `unknown` / `{ ... }`, and unannotated parameters showed
   only the parameter name instead of an inferred type.
3. **Duplicated schema headers.** Data-schema hover rendered both a `**schema**`
   header and a `**Data schema**` header.
4. **Inconsistent schema hover for imported vs. local schemas.**
5. **Effect channel noise.** Shorthand `Effect<A>` and inferred Effect types
   rendered differently, and the requirements channel was sometimes omitted.
6. **Diagnostic code mismatch.** The LSP emitted intermediate codes (for
   example `UNHANDLED_ERROR`) while the CLI JSON emitted the stable
   `FS_*` code.
7. **Unfriendly missing-service errors.** Requirement-channel failures did not
   name the missing service clearly, and the `provide` quick fix only worked for
   single-line expressions.

## P0 changes

### Unified hover output

`src/lsp/hover.ts`

- FunScript values render a FunScript-first signature. Imported native-only
  symbols keep their native TypeScript signature as an explicit interop
  exception.
- Inferred top-level bindings now render as FunScript signatures plus an
  optional `**TypeScript:** \`...\`` line for the original native type. The line
  is omitted when the native type is identical to the FunScript display.
- A shared `formatTsTypeForFun` normalizer converts native types into the
  spelling FunScript uses:
  - `string` → `String`, `number` → `Number`, `boolean` → `Boolean`
  - `never` → `Never`, `unknown` → `Unknown`, `any` → `Unknown`
  - `ReadonlyArray<T>` / `T[]` → `Array<T>`
  - `Effect.Effect<A, E, R>` → `Effect<A, E, R>`
- Quoted literal types are protected with a private-use delimiter while the
  identifier rewrites run, so string literal types are not mangled.
- `Effect` types always render all three channels with `Never` defaults:
  `Effect<A, E, R>`.
- Unannotated parameter and record-property hovers (including coarse nested
  records and arrays) use the same normalizer instead of the raw TypeScript
  fallback, so they render `String` / `Number` / `Array<T>` with the usual
  `**parameter**` and `**property**` headers.

### Native-checker fallback

- Record properties whose AST inference is coarse (`unknown`,
  `Array<unknown>`, `Effect<...>`, `{ ... }`) now fall through to the native
  TypeScript checker instead of showing the placeholder, and the native result is
  rendered through `formatTsTypeForFun` with a `**property**` header.
- Unannotated parameters fall through to the native checker so hover shows an
  inferred type rather than just the parameter name.
- `src/lsp/hover-ts7.ts` now returns the call signature parameter and return
  types, so hover can render an inferred function signature.

### Schema hover

- Local and imported schema hover share one formatter
  (`formatSchemaHover`), removing the duplicate `**schema**` + `**Data schema**`
  headers.
- Schema queries on schema values/types use the same path as declaration
  hover.

### Diagnostics

`src/lsp/diagnostic-presentation.ts`

- LSP diagnostics prefer the stable FunScript `diagnosticCode` (for example
  `FS_UNHANDLED_ERROR`), matching CLI JSON. Numeric TypeScript codes remain the
  fallback when no stable code exists.

`src/compiler/effect-diagnostic.ts` and
`src/compiler/diagnostic-enrichment.ts`

- Added `missingServicesFromEffectChannels`, which diffs the actual and expected
  requirement channels and ignores `never` / `unknown` / `any`.
- Requirement-channel mismatches now produce a friendly message:
  `Missing service Clock2 in Effect environment.`
  with `code: FS_MISSING_SERVICE` and `funCode: FUN_MISSING_SERVICE`.

`src/compiler/diagnostics-json.ts`

- Parses the friendly missing-service message when building repair hints.
- Added `findBalancedExpressionEnd` so `|> Effect.provide(<Service>Live)` can be
  appended after a multi-line `effect { ... }` block, not just single-line
  expressions.

## Tests added or updated

- `tests/lsp-diagnostic-code.test.ts` (new): LSP codes match CLI JSON and fall
  back to numeric codes when needed.
- `tests/hover-type-normalizer.test.ts` (new): primitive, array, `Effect`, and
  quoted-literal normalization cases.
- `tests/effect-diagnostic.test.ts` (new): missing-service channel diff ignores
  `never` / `unknown` / `any`.
- `tests/diagnostics-json.test.ts`: friendly missing-service message and
  multi-line `effect { ... }` provide repair.
- `tests/lsp-hover-consistency.test.ts`: expected Effect signature now includes
  all three channels; coarse record properties, unannotated parameters, and
  redundant TypeScript lines are covered.

Targeted suites that passed during this work:

- `tests/lsp-hover-consistency.test.ts`
- `tests/hover-type-normalizer.test.ts`
- `tests/effect-diagnostic.test.ts`
- `tests/lsp-schema-hover.test.ts`
- `tests/lsp-imported-schema-hover.test.ts`
- `tests/typescript7-hover.test.ts`
- `tests/typescript7-schema-hover.test.ts`
- `tests/lsp-diagnostic-code.test.ts`
- `tests/diagnostics-json.test.ts -t "missing"`

The focused run covered 55 tests across these 9 suites. `npm run check`,
`npm run lint`, `npm run knip`, and Prettier all pass.

## Notes and non-goals

- The full test suite was intentionally not run in this environment because it
  exceeds available memory. Verification used focused Vitest runs with
  `--maxWorkers=1`.
- Hover remains FunScript-first; the TypeScript line is supplemental and is
  omitted when it would only repeat the FunScript signature.
- Unannotated parameters without contextual inference (for example a plain
  `(a, b) => a + b` binding) are rejected by strict TypeScript (TS7006,
  implicit `any`). Hover shows `Unknown` and calls out the implicit `any`, so
  the fix is to annotate the parameter rather than rely on body inference.
