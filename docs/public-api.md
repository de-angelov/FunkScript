# Public API

This guide describes the supported package surface for FunkScript 1.x. The
[generated entry point index](reference/api.md) is the authoritative list of
package import paths; this guide explains what each path is for. In keeping
with the project's 1.0 decision to support implemented and exposed behavior,
documented package exports and root exports are public contracts. Experimental
or partial behavior is called out at its boundary in the relevant guide.

## Compiler and language tooling

Import from `funkscript` for programmatic compiler and editor tooling. The main
high-level functions are:

- `compileString(source, filename?, options?)` returns an Effect that produces
  a `CompileResult` or fails with `CompilerError`. The result includes emitted
  TypeScript, target extension, source and AST, pipeline-resolution metadata,
  and optional source maps.
- `typeCheckSource(source, filename?, options?)`,
  `typeCheckFiles(filePaths, options?)`, and `typeCheckVirtualFiles(files,
options?)` return Effects containing a `TypeCheckResult` and structured
  diagnostics. FunkScript diagnostic identifiers are carried in
  `diagnosticCode`; TypeScript's numeric `code` is upstream metadata.
- `format(source, options?)` returns formatted source synchronously. Its
  `pipelineStyle` option selects `bare` or `qualified` output when resolution is
  available. `checkFormat` also reports whether the original input is formatted.

The root additionally re-exports types and APIs from the AST, parser, lexer,
emitter, diagnostics, incremental build and query tooling, error handling,
Prettier and Zod adapters, LSP, Vite and Bun plugins, and documentation tooling.
Those exports are public while present in the root entry point. Prefer the
dedicated subpath below for integrations; it provides a clearer dependency
boundary. The package index shows implementation paths, not a complete list of
all named exports.

## Package subpaths

| Import                   | Purpose                                                                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `funkscript/runtime`     | Runtime helpers referenced by generated FunkScript code: `fromNullishOr`, `fromNullishOrElse`, `optionTry`, `withDefault`, and `withDefaults`.                                                      |
| `funkscript/js`          | JavaScript interop helpers, including `jsInterop` and `JsInteropError`.                                                                                                                             |
| `funkscript/callback`    | Checked callback boundary adapters: `checkedSync`, `checkedSyncVoid`, `checkedEffect`, `decodeCheckedRecord`, and `CallbackBoundaryError`. See [checked foreign callbacks](callback-boundaries.md). |
| `funkscript/record`      | Record helpers and types: `optionalProperty`, `propertyPresence`, `omit`, and `DistributiveOmit`.                                                                                                   |
| `funkscript/zod`         | Zod/Effect Schema conversion and decoding helpers. See the [interop guide](syntax.md#84-imported-typescript-schemas).                                                                               |
| `funkscript/valibot`     | Valibot and Effect Schema conversion for the documented supported subset. See [Valibot interoperability](interop-valibot.md).                                                                       |
| `funkscript/prettier`    | Prettier plugin for FunkScript files.                                                                                                                                                               |
| `funkscript/vite`        | Vite plugin, configured with `funkscriptPlugin`.                                                                                                                                                    |
| `funkscript/bun`         | Bun plugin, configured with `funkscriptBunPlugin` (also `bunPlugin` and default export).                                                                                                            |
| `funkscript/bun/preload` | Side-effect preload that installs Bun integration and test globals.                                                                                                                                 |
| `funkscript/esbuild`     | esbuild plugin, configured with `funkscriptEsbuildPlugin`.                                                                                                                                          |
| `funkscript/test`        | Test API proxies such as `describe`, `it`, `test`, `expect`, hooks, and `vi`; uses the active test runner's globals when available.                                                                 |

Integration options and peer dependency requirements are documented in the
[tooling guide](tooling.md) and each integration's API declarations. Optional
peer packages are only needed when using their corresponding subpath.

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
