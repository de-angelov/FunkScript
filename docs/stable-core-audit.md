# Stable-core audit

## Conclusion

The **language feature set itself does not look too broad to stabilize**. FunkScript
has a deliberately constrained grammar: 20 keywords, explicit control flow,
Effect-oriented effects, schemas, matches, pipelines, immutable data, and visible
TypeScript/AssemblyScript boundaries. It does not try to replace TypeScript's
general-purpose runtime or offer a second ecosystem of classes, loops, exceptions,
and package management.

The package root exposes a broad compiler and tooling API. The project decision
is to keep that shape and support the implemented, exposed API in 1.0. The work
is to document the exports and their roles, then verify the published
declarations match that documentation. This audit does not recommend removing
working exports.

This is a static contract and coverage audit. The focused typegen CLI and
TypeView suites pass locally; the full CI workflow passed before the latest
path-safety test was added. The full suite was not rerun locally.

## Findings

### Root API: broad surface to document and verify

[`src/index.ts`](../src/index.ts) uses `export *` for AST types, compiler,
checking, diagnostics, escape audits, incremental-build internals, queries,
emitter, formatter, lexer/tokens, parser, and documentation tooling. It also
exports `TypeScriptCompilationContext`, `TYPE_FEST_DECLARATION`, emitter option
types, parser classes, token enums, and other low-level symbols through those
barrels. The generated [package API reference](reference/api.md) lists import
paths but does not tell users which names are supported.

The 1.0 plan makes every named root export public. This is a deliberate broad
compiler/tooling API, alongside the CLI-first application workflow. The
[Public API guide](public-api.md) now explains the main root API areas and
package subpaths. The remaining check is that built declarations and examples
match the guide.

**Action:** retain the current exports, document their supported roles and
limits, and verify declarations and package contents for each release. Internal
source modules that are not package exports remain implementation details.

`tests/public-api-types.test.ts` compiles a consumer against representative root
exports and every package subpath. The API guide groups main root exports by
purpose rather than enumerating every name; the declaration graph itself remains
the exact contract. `tests/public-api-surface.test.ts` snapshots exported names
for every package entry point to flag accidental removals or renames. These
checks do not snapshot complete signatures, so intentional type changes still
need consumer tests and release review. `scripts/check-package.mjs` also compiles
the consumer against the installed tarball.

### Medium: the 1.0 API surface mixes core and optional integrations

`package.json` exposes 13 entry points: the root plus Prettier, record, Zod,
Valibot, Vite, Bun, Bun preload, esbuild, testing, callbacks, JS interop, and
runtime helpers. These have different stability and dependency needs. For
example, compiler runtime helpers affect generated applications; a Prettier
plugin and a testing proxy are optional tools. The `funkscript/valibot` adapter
and checked callback adapters also have documented partial support.

**Action:** preserve the implemented integrations and state their guarantees per
entry point. A partial adapter is supported at its documented boundary without
promising unimplemented schema features.

### CLI: verify the full documented command surface

The CLI has 19 commands, including `typegen`. The 1.0 decision is to support
implemented and documented commands and flags, with partial behavior bounded by
the CLI reference and feature map. Focused command suites cover most workflows;
`tests/cli-typegen.test.ts` now covers the type-view generator.

**Remaining audit:** compare each command's documented arguments and exit
behavior with focused tests. `tests/cli-args.test.ts` checks unknown-option
diagnostics across parsed commands, while `tests/cli-command-contract.test.ts`
checks process exit status and diagnostics across representative dispatch paths.
Command-specific workflows remain in their focused suites. `docs/feature-coverage.md`
now includes `typegen`; the generated CLI reference remains sourced from
`src/cli/commands.ts`.

### Low: language breadth is a testing burden, not a syntax-design problem

The language guide is long because it documents interactions with Effect, TypeScript,
schemas, and runtime boundaries. Much of the apparent feature count is the
underlying Effect API used through pipelines rather than new FunkScript syntax.
The feature map clearly identifies the implemented limits for generic schemas,
recursive tagged unions, callback checks, framework type views, and watch mode.
Those limits can remain in 1.0 if diagnostics and documentation stay accurate.

The static pass found no concrete behavior mismatch in parser, type inference,
pipeline/effect resolution, schemas, source maps, formatting, or diagnostics.
Existing focused suites cover these areas, but a complete feature-to-test review
has not been finished.

TypeView validates that inputs and output stay within the project and that its
output does not overlap source inputs. Focused cases now cover relative and
absolute source paths outside the project, output paths outside the project, and
output overlap with source inputs.

**Recommendation:** freeze the accepted syntax and documented semantics; do not
add more syntax or broaden partial implementations as a 1.0 requirement. Preserve
AssemblyScript as a supported integration per the project decision, with its own
tested compatibility range.

### Release blocker: TypeScript compiler API and dependency support

The compiler imports TypeScript 7.1 beta APIs, while the repository separately
uses TypeScript 5.9 and CI has no version matrix. Vite and AssemblyScript also
have declared ranges wider than the versions exercised by the current CI lockfile.
This makes dependency compatibility an independent release gate, not just a
TypeScript upgrade task.

**Recommendation:** move the compiler to a stable TypeScript API before 1.0 and
test the minimum/maximum versions that FunkScript will claim to support. Do the
same for optional integrations that remain stable. Reduce declared ranges if the
project does not intend to maintain a matrix for all of them.

## Proposed stable-core boundary

1. **Language contract:** all currently implemented `.fun`/`.funx` syntax and
   semantics, including the supported AssemblyScript escape, with documented
   partial-feature boundaries.
2. **Generated program contract:** emitted output preserves documented behavior,
   imports, runtime interop, and source-map attribution. Exact formatting and
   private generated names are not API.
3. **User workflow:** all implemented and documented CLI commands, including
   tooling and introspection commands, within their documented boundaries.
4. **Package API:** keep and document the current compiler root API plus runtime
   and integration entry points; verify their declaration surface before 1.0.
5. **Compatibility gate:** stable compiler API dependency and verified runtime
   and peer-dependency ranges.

This preserves the language and its implemented capabilities while keeping
implementation refactors possible where users do not rely on internal compiler
structures.
