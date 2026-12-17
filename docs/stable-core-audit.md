# Stable-core audit

## Conclusion

The **language feature set itself does not look too broad to stabilize**. FunkScript
has a deliberately constrained grammar: 20 keywords, explicit control flow,
Effect-oriented effects, schemas, matches, pipelines, immutable data, and visible
TypeScript/AssemblyScript boundaries. It does not try to replace TypeScript's
general-purpose runtime or offer a second ecosystem of classes, loops, exceptions,
and package management.

The **1.0 compatibility promise is broader than it needs to be**, mainly because
the package root exports compiler implementation details and the current plan
would freeze all of them alongside every integration and every CLI command. I
recommend keeping the implemented language features, including `.funx` and
AssemblyScript, while narrowing which low-level APIs receive a semver guarantee.

This is a static repository audit. No tests were run in this limited environment.

## Findings

### High: the package root exposes implementation-level compiler APIs

[`src/index.ts`](../src/index.ts) uses `export *` for AST types, compiler,
checking, diagnostics, escape audits, incremental-build internals, queries,
emitter, formatter, lexer/tokens, parser, and documentation tooling. It also
exports `TypeScriptCompilationContext`, `TYPE_FEST_DECLARATION`, emitter option
types, parser classes, token enums, and other low-level symbols through those
barrels. The generated [package API reference](reference/api.md) lists import
paths but does not tell users which names are supported.

The current 1.0 plan would make every named root export public. That turns
implementation refactors—especially compiler pass structure, AST representation,
and the TypeScript compiler API—into major-version concerns without evidence
that those names are intended as an extension API.

**Recommendation:** before 1.0, define a small documented compiler API (for
example, `compileString`, `checkString`, `format`, their result/error types, and
stable diagnostic structures). Keep parser, AST, emitter, token, TypeScript
context, cache, timing, and LSP implementation APIs out of the root stability
contract. Remove them from the root or place them behind explicitly experimental
subpaths. Keep generated-code runtime helpers such as `funkscript/runtime` and
`funkscript/js` stable because emitted projects depend on them.

### Medium: the 1.0 API surface mixes core and optional integrations

`package.json` exposes 13 entry points: the root plus Prettier, record, Zod,
Valibot, Vite, Bun, Bun preload, esbuild, testing, callbacks, JS interop, and
runtime helpers. These have different stability and dependency needs. For
example, compiler runtime helpers affect generated applications; a Prettier
plugin and a testing proxy are optional tools. The `funkscript/valibot` adapter
and checked callback adapters also have documented partial support.

**Recommendation:** preserve and support the implemented integrations, but state
their guarantees per entry point. Keep runtime-required imports stable; mark
optional integrations as stable only after their version ranges and behavior are
documented. A partial adapter can be supported at its documented boundary
without promising unimplemented schema features.

### Medium: the CLI catalogue is larger than the language workflow

The CLI has 18 commands, including `build`, `emit`, `check`, `run`, `test`, and
`fmt`, plus `repl`, `lsp`, `doctor`, `explain`, `doc`, `query`, `pipeline-style`,
`clean`, `tsc`, and setup/help commands. The current roadmap makes all documented
commands and flags stable, including partial watch behavior and experimental
type-view machinery.

**Recommendation:** make the normal authoring/build/check/test/format workflow
the stable CLI contract. Treat introspection and integration commands as
separately versioned or experimental until their outputs and options are
documented as APIs. Avoid freezing internal flags merely because they currently
appear in help output.

### Low: language breadth is a testing burden, not a syntax-design problem

The language guide is long because it documents interactions with Effect, TypeScript,
schemas, and runtime boundaries. Much of the apparent feature count is the
underlying Effect API used through pipelines rather than new FunkScript syntax.
The feature map clearly identifies the implemented limits for generic schemas,
recursive tagged unions, callback checks, framework type views, and watch mode.
Those limits can remain in 1.0 if diagnostics and documentation stay accurate.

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
3. **User workflow:** core CLI authoring, build, check, run, test, and format
   behavior; other commands receive explicit stable/experimental status.
4. **Package API:** a documented compiler API plus the runtime and integration
   entry points that generated programs or supported workflows require. Do not
   automatically freeze every symbol reachable from the current root barrel.
5. **Compatibility gate:** stable compiler API dependency and verified runtime
   and peer-dependency ranges.

This preserves the language and its implemented capabilities while keeping
implementation refactors possible where users do not rely on internal compiler
structures.
