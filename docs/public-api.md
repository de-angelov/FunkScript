# Public API

This guide describes the supported package surface for FunkScript 1.x. The
[generated entry point index](reference/api.md) is the authoritative list of
package import paths; this guide explains what each path is for. In keeping
with the project's 1.0 decision to support implemented and exposed behavior,
documented package exports and root exports are public contracts. Experimental
or partial behavior is called out at its boundary in the relevant guide.

## Compiler and language tooling

There are three ways to use FunkScript:

- **Applications:** write `.fun`/`.funx` files and use the `funkscript` CLI to
  check, build, run, test, and format them. The
  [FunkScript user-login application](https://github.com/de-angelov/FunkScript-user-login)
  follows this path; it uses the CLI and does not import the JavaScript API.
- **Framework integrations:** [Country Rank 2](https://github.com/de-angelov/country-rank2)
  uses the public `funkscript/vite` plugin and `funkscript tsc` in its typecheck
  workflow. Its project scripts also import `TypeView` and `Lexer` through
  `node_modules/funkscript/dist/...`; those are internal file paths, not
  supported package entry points. `funkscript typegen` replaces its direct
  `TypeView` import; the custom `Lexer` script remains a project-specific lint.
- **JavaScript and TypeScript tools:** import from `funkscript` to compile,
  check, format, inspect, or incrementally build FunkScript from another tool.
- **Editor integrations:** use the exported `lsp` namespace or run the CLI's
  language-server command.

The root's high-level compiler functions are:

- `compileString(source, filename?, options?)` returns an Effect that produces
  a `CompileResult` or fails with `CompilerError`. The result includes emitted
  TypeScript, target extension, source and AST, pipeline-resolution metadata,
  and optional source maps.
- `typeCheckSource(source, filename?, options?)`,
  `typeCheckFiles(filePaths, options?)`, and
  `typeCheckVirtualFiles(files, options?)` return Effects containing a
  `TypeCheckResult` and structured
  diagnostics. FunkScript diagnostic identifiers are carried in
  `diagnosticCode`; TypeScript's numeric `code` is upstream metadata.
- `format(source, options?)` returns formatted source synchronously. Its
  `pipelineStyle` option selects `bare` or `qualified` output when resolution is
  available. `checkFormat` also reports whether the original input is formatted.

The root also exposes lower-level compiler and tooling APIs. They are supported
as part of the current root surface; their roles are summarized here:

| Area                     | Main exports                                                                                                                                       | Use                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Source model             | `Program`, `Statement`, `Expression`, `TypeNode`, AST node and pattern types                                                                       | Inspect or transform parsed FunkScript syntax.                                                                                        |
| Parsing and lexing       | `Parser`, `ParseError`, `Lexer`, `LexerError`, `Token`, `TokenType`, `KEYWORDS`, `BANNED_KEYWORDS`                                                 | Build parser, syntax tooling, or source-inspection integrations.                                                                      |
| Compilation and emission | `compileString`, `checkString`, `CompileOptions`, `CompileResult`, `CompilerError`, `Emitter`, `EmitterOptions`, `SourceMap`                       | Compile source or work with emitted TypeScript and maps.                                                                              |
| Type checking            | `typeCheckSource`, `typeCheckFiles`, `typeCheckVirtualFiles`, `CheckOptions`, `TypeCheckResult`, `TypeCheckDiagnostic`, `createTypeCheckCache`     | Check one source, files, or an in-memory project and consume structured diagnostics.                                                  |
| Incremental analysis     | `IncrementalBuildSession`, `queryFiles`, `queryVirtualFiles`, `QueryOptions`, `auditEscapeHatches`, related result types                           | Power watch/editor tooling, symbol queries, and escape-hatch audits.                                                                  |
| Diagnostics and errors   | `FunDiagnosticCode`, `diagnosticFields`, repair-hint and diagnostic helpers, `FunkScriptError`, `CompilerError`, `safeCodeFrame`, `toErrorMessage` | Present, classify, or serialize compiler and checker errors.                                                                          |
| Formatting               | `format`, `checkFormat`, `FormatOptions`, `Formatter`, `Comment`                                                                                   | Format source or build formatting integrations.                                                                                       |
| Namespaced integrations  | `lsp`, `prettierPlugin`, `zodInterop`, `bunPlugin`, `vitePlugin`, `doc`                                                                            | Use the integration APIs from the root namespace exports. Dedicated package subpaths are available for the integrations listed below. |

The generated declaration graph starting at `dist/index.d.ts` is the exact
named-export contract for a release. This guide groups the root exports by
purpose; the generated [entry point index](reference/api.md) lists package paths.

## Package subpaths

| Import                   | Purpose                                                                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `funkscript/runtime`     | Runtime helpers referenced by generated FunkScript code: `fromNullishOr`, `fromNullishOrElse`, `optionTry`, `withDefault`, and `withDefaults`.                                                      |
| `funkscript/effect`      | Typed Effect guards for options, results, booleans, predicates, and non-empty arrays.                                                                                                               |
| `funkscript/js`          | JavaScript interop helpers, including `jsInterop` and `JsInteropError`.                                                                                                                             |
| `funkscript/callback`    | Checked callback boundary adapters: `checkedSync`, `checkedSyncVoid`, `checkedEffect`, `decodeCheckedRecord`, and `CallbackBoundaryError`. See [checked foreign callbacks](callback-boundaries.md). |
| `funkscript/record`      | Record helpers and types: `optionalProperty`, `propertyPresence`, `omit`, and `DistributiveOmit`.                                                                                                   |
| `funkscript/schema`      | Shared entry point for `fromZod`, `toZod`, `fromValibot` and `toValibot`. FunkScript also accepts the compile-time import `fromTs`.                                                                 |
| `funkscript/zod`         | Zod/Effect Schema conversion and decoding helpers. See [Zod interoperability](interop-zod.md).                                                                                                      |
| `funkscript/valibot`     | Synchronous and asynchronous decoding between Valibot and Effect Schema. See [Valibot interoperability](interop-valibot.md).                                                                        |
| `funkscript/prettier`    | Prettier plugin for FunkScript files.                                                                                                                                                               |
| `funkscript/vite`        | Vite plugin, configured with `funkscriptPlugin`; supports optional type-view generation through its `types` option.                                                                                 |
| `funkscript/bun`         | Bun plugin, configured with `funkscriptBunPlugin` (also `bunPlugin` and default export); also exports `TypeView` and its options.                                                                   |
| `funkscript/bun/preload` | Side-effect preload that installs Bun integration and test globals.                                                                                                                                 |
| `funkscript/esbuild`     | esbuild plugin, configured with `funkscriptEsbuildPlugin`; also exports `TypeView` and its options.                                                                                                 |
| `funkscript/test`        | Test API proxies such as `describe`, `it`, `test`, `expect`, hooks, and `vi`; uses the active test runner's globals when available.                                                                 |

Integration options and peer dependency requirements are documented in the
[tooling guide](tooling.md) and each integration's API declarations. Optional
peer packages are only needed when using their corresponding subpath.

## Effect guards

Import guards from `funkscript/effect`. Use them when one branch should succeed
and the other should fail with a caller-supplied error.

```funkscript
import { Option } from "effect"
import { requireSomeOr, requireTrueOr } from "funkscript/effect"

export error NotFound = {
  resource: String
}
export error Forbidden = {
  resource: String
}

export requireOwned = (found: Option<Number>, viewerId: Number) => effect {
  ownerId <- found |> requireSomeOr(NotFound({ resource: "article" }))
  _ <- ownerId #= viewerId |> requireTrueOr(Forbidden({ resource: "article" }))
  => ownerId
}
```

| Helper                        | Success value                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `requireSomeOr(error)`        | The value inside `Some`                                                        |
| `requireNoneOr(error)`        | `Void` for `None`                                                              |
| `requireTrueOr(error)`        | `Void` for `true`                                                              |
| `requireFalseOr(error)`       | `Void` for `false`                                                             |
| `requireSuccessOr(error)`     | The value inside a `Result.Success`                                            |
| `requireFailureOr(error)`     | The value inside a `Result.Failure`                                            |
| `requireOr(predicate, error)` | The original value if the predicate holds, with narrowing for a type predicate |
| `requireNonEmptyOr(error)`    | The original array with a non-empty type                                       |

Each guard also accepts its input as the first argument, as in
`requireSomeOr(found, missing)`. On failure the supplied value becomes the
typed Effect error. Error arguments are ordinary values evaluated at the call
site. Use `Effect.fromResult` when you want to keep a `Result`'s existing
failure instead of supplying a replacement.

## Compatibility rules

- A documented language rule, package entry point, or named export in the root
  or a package subpath is part of the 1.x compatibility contract.
- Behavior identified as partial is supported within its documented limits;
  unsupported cases are not implied to work.
- TypeScript compiler diagnostic codes and third-party APIs retain their
  upstream compatibility guarantees, not FunkScript guarantees.
- Generated TypeScript's behavior, imports, and documented source-map behavior
  are supported. Private generated names and incidental formatting are not
  compatibility guarantees.
- Before 1.0, the project may reshape exports as part of establishing this
  contract. After 1.0, changes to documented APIs follow the
  [compatibility policy](compatibility.md).

For compiler option details, diagnostics, and callback/interoperability limits,
follow the links above and the [feature coverage map](feature-coverage.md).
