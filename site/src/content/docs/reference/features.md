---
title: Feature map
description: FunkScript language and tooling features by category, with support status and links to the rules and examples.
---

This page lists what FunkScript provides today, grouped by category. Each row has a status:

- **Shipped** — implemented in the current compiler, CLI, language server, or package.
- **Partial** — implemented, with a documented limit or an incomplete exposure.
- **Planned** — future work. The compiler does not accept it and the CLI does not provide it yet.
- **Not implemented** — no implementation, and no plan is recorded.
- **Non-goal** — deliberately not provided. Use the ecosystem tool named in the row.

The repository version of this map, with source file links, is
[`docs/feature-coverage.md`](https://github.com/de-angelov/FunkScript/blob/main/docs/feature-coverage.md).

## Language

| Feature                                               | Status   | Notes                                                                                                                                                                   |
| ----------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.fun` sources and `.funx` JSX sources                | Shipped  | `.funx` compiles to TSX. See [Syntax](../../guides/syntax/).                                                                                                                 |
| Indentation-based blocks and `//` comments            | Shipped  | Tabs advance to four-column stops. `///` lines before a binding become hover docs.                                                                                      |
| Explicit returns with `=>`                            | Shipped  | Single-expression bodies return implicitly. Functions and `effect` blocks must end with `=>`.                                                                           |
| Generic function declarations                         | Shipped  | `<A>(x: A) => …`.                                                                                                                                                       |
| Operators `and`, `or`, `not`, typed comparisons       | Shipped  | No `&&`, `\|\|`, `!`, bitwise operators, or ternary. See [Language overview](../../guides/language-overview/).                                                               |
| Typed holes (`???`)                                   | Shipped  | An error in `check` and `build` unless `allowHoles` is set. Throws at runtime if reached.                                                                               |
| Line continuations                                    | Shipped  | Trailing binary operators and pipelines, leading `and`/`or` and `.` chains, multiline grouping, and newline-separated arrays. Logical forms normalize to leading style. |
| Unicode identifiers                                   | Shipped  | Unicode letters/digits, including astral; caseless scripts are lowerCamel. Mixed-script identifiers warn.                                                               |
| String interpolation and escapes | Shipped | Double quotes interpolate `{value}`. Use `\{` and `\}` for literal braces. See the [tested interpolation example](../tested-examples/#string-interpolation-and-escaped-braces). |
| Backtick templates | Shipped | Backticks support `${value}` and multiple lines. See [Template strings](../language-rules/#18-template-strings-and-raw-escapes). |
| Tagged templates | Shipped | Tags receive interpolated values as separate arguments and can take type arguments. See [Tagged templates](../language-rules/#tagged-templates) and the [SQLite example](https://github.com/de-angelov/FunkScript/blob/main/examples/sql-tagged-templates.fun). |
| Regular expression literals | Shipped | Use `/pattern/flags` and [repeatable pattern checks](../../guides/syntax/#regular-expressions). |
| No classes, `new`, `this`, loops, `if`/`else`, `null` | Non-goal | Use `schema`, `error`, `service`, `match`, Array pipelines, Effect iteration, and `Option`.                                                                             |

## Bindings and mutability

| Feature                                 | Status  | Notes                                                           |
| --------------------------------------- | ------- | --------------------------------------------------------------- |
| Immutable bindings (`name = value`)     | Shipped | Deeply immutable at rest.                                       |
| Destructuring | Shipped | Records and arrays can be destructured in bindings and parameters. See [Bindings and mutability](../../guides/syntax/#bindings-and-mutability). |
| Local `mut` drafts and `mut` blocks     | Shipped | Copy-on-write updates scoped to one function or `effect` block. |
| Record spreads and dot-path updates     | Shipped | `{ ...user, profile.name: "Ada" }`.                             |
| In-place array mutators outside a draft | Shipped | Diagnosed; use `Array` functions or a `mut` draft.              |
| Checked tail recursion | Shipped | `tailrec` turns direct tail calls into a loop and rejects calls with pending work. See [Checked tail recursion](../language-rules/#65-checked-tail-recursion). |

## Schemas and data

| Feature                                                     | Status  | Notes                                                                                                                                                         |
| ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data `schema` (Effect `Schema` plus static type)            | Shipped | Records, refinements, and constructors. See [Syntax](../../guides/syntax/).                                                                                        |
| Optional schema fields and defaults | Shipped | Use `field: Type \|> optionalKey` for omission or a default on a required field. See [Defaults and absent values](../language-rules/#defaults-and-absent-values). |
| Tagged-union `schema` (`\| Variant(...)`)                   | Shipped | Built on `Data.TaggedEnum`; monomorphic unions emit `Schema.TaggedUnion`.                                                                                     |
| Generic tagged unions                                       | Shipped | Type parameters, constructors, matching, imported aliases, and non-recursive, unconstrained schema factories. Recursive and constrained unions are type-only. |
| `error` declarations                                        | Shipped | Tagged errors for the Effect error channel.                                                                                                                   |
| Generic data-schema factories (`Page<Country>`)             | Partial | Field defaults are supported; recursive declarations and generic `SchemaInput` applications are not.                                                          |
| Imported TypeScript schemas (`Name = fromTs(Type)`) | Shipped | Rejects `any`, `unknown`, functions, classes, and built-in objects with diagnostics.                                                                          |
| Compile-time contracts for callback-bearing records         | Shipped | Callbacks are not validated at runtime unless you use the checked adapters.                                                                                   |
| JSON codecs (`decodeJson`, `encodeJson`)                    | Shipped | Built on Effect Schema.                                                                                                                                       |

## Effects and services

| Feature                                      | Status  | Notes                                                                                    |
| -------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| `effect { ... }` blocks with `<-` binding    | Shipped | Lowers to `Effect.gen`. Scoped by default; `effect (unscoped)` opts out.                 |
| Discard binding `_ <-`                       | Shipped | Runs an effect and ignores its value.                                                    |
| Final effect bind and return | Shipped | `=> result <- operation()` runs the final effect and returns its success value. See [Effect blocks](../language-rules/#91-effect-blocks-scoped-by-default). |
| Typed Effect guards | Shipped | `funkscript/effect` turns common checks into typed effects. See [Package entry points](../api/#funkscripteffect). |
| Typed error recovery (`catch`, `catchTag`)   | Shipped | The error channel accumulates unions automatically. See [Pipelines](../../guides/pipelines/). |
| Defect demotion (`orDie`)                    | Shipped | Turns typed failures into defects.                                                       |
| Running effects only in entry modules        | Shipped | `Effect.run*` outside entry modules is diagnosed. Configure entries with `entry`.        |
| Structured parallelism (`par`)               | Shipped | Early returns are rejected inside `par`.                                                 |
| Retries with jittered backoff (`retry`)      | Shipped | Schedule-based retry.                                                                    |
| `select`, channels, and long-running workers | Shipped | See [Language overview](../../guides/language-overview/).                                     |
| Services (`service Name`) and layers         | Shipped | `Effect.provide` composition. See `examples/greeter-service.fun` in the repository.      |
| Detached fibers and unbounded concurrency    | Shipped | Diagnosed; use `forkScoped`, `forkChild`, and an explicit concurrency limit.             |

## Pipelines

| Feature                                       | Status  | Notes                                                                                  |
| --------------------------------------------- | ------- | -------------------------------------------------------------------------------------- |
| Data-last pipeline (`\|>`)                    | Shipped | Companion modules such as `Array`, `Effect`, and `Option` resolve from the piped type. |
| Ambiguous bare stages                         | Shipped | Rejected with `PipelineResolutionError`; qualify the call.                             |
| Deferred pipeline (`\|>>`)                    | Shipped | Passes `() => expression`. Not memoized and does not run effects by itself.            |
| `\|> match` and `\|> catch`                   | Shipped | Match or recover tagged failures inside a pipeline.                                    |
| Bare and qualified stage styles               | Shipped | `pipeline-style` converts; the formatter shortens stages it can prove safe.            |
| Companion coverage beyond the current catalog | Planned | The shipped resolver covers the current catalog; additional modules are future work.   |

## Pattern matching

| Feature                                  | Status  | Notes                                                                       |
| ---------------------------------------- | ------- | --------------------------------------------------------------------------- |
| Value and structural `match`             | Shipped | Expression-valued; replaces `switch`.                                       |
| Subjectless `match` for boolean branches | Shipped | Replaces `if`/`else`; `\| _ =>` is the fallback.                            |
| Or-patterns (`\| A \| B =>`)             | Shipped | Several patterns share one arm.                                             |
| Exhaustiveness checks                    | Shipped | Missing finite-union cases are diagnosed; the LSP can fill missing arms.    |
| Raw JavaScript `null` and `undefined`    | Shipped | Matched distinctly.                                                         |
| `when` guards                            | Shipped | The early-return form needs `allowEarlyReturns` in `funkscript.config.fun`. |

## JSX (`.funx`)

| Feature                                   | Status  | Notes                                                                                                    |
| ----------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `.funx` compiles to TSX                   | Shipped | Typed component props and attribute spreads.                                                             |
| React and Solid starters                  | Shipped | `init --template vite-react` and `init --template vite-solid`.                                           |
| Framework route and type-view integration | Partial | Opt-in type views for tools outside Vite. Framework behavior is outside FunkScript's tests.              |
| JSX syntax guide                          | Shipped | `.funx` source, TSX emission, expressions, fragments, component props, and spread limits are documented. |

## Interop

| Feature                                     | Status  | Notes                                                                                               |
| ------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `js` operator for Promises and native calls | Shipped | Failures are `JsInteropError`. Needs the `funkscript/js` runtime adapter at runtime.                |
| `ts { ... }` escapes and TypeScript types   | Shipped | Explicit boundary; `--no-ts` audits it away.                                                        |
| `as { ... }` AssemblyScript kernels         | Shipped | Compiles to WebAssembly with typed companions `.effect`, `.raw`, and `.scoped`; SIMD on.            |
| `funkscript/schema` | Shipped | [Import TypeScript, Zod and Valibot adapters together](../../guides/schemas/). |
| `funkscript/zod`                            | Shipped | [Decode with `fromZod` and `toZod`](../../guides/interop-zod/).                                                                              |
| `funkscript/record`                         | Shipped | `omit`, `optionalProperty`, and `propertyPresence`.                                                 |
| `funkscript/callback` | Partial | Checked sync/Void/Promise/Effect adapters and `decodeCheckedRecord`; generated decoders cover mixed callbacks, optional `Option` fields, defaults, rest parameters, `Array`/`Record` containers, richer tagged payloads, and verified data schemas. |
| `funkscript/valibot`                        | Shipped | [Sync and async decoding](../../guides/interop-valibot/) in both directions with nested errors and transformations. |
| `funkscript/prettier`                       | Shipped | Prettier plugin for FunkScript sources.                                                             |

## CLI

| Command                 | Status   | Notes                                                                                                                           |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `build`                 | Shipped  | TypeScript/TSX output, Bun executables (`--target bun`), and `--watch`. Watch rejects `--sourcemap`, `--bin`, and `--no-check`. |
| `emit`                  | Shipped  | Compile one file.                                                                                                               |
| `check`                 | Shipped  | `--json`, `--sarif`, `--fix`, `--idiomatic`, and `--warnings-as-errors`.                                                        |
| `tsc`                   | Shipped  | Runs the project's TypeScript compiler and maps diagnostics back to `.fun`.                                                     |
| `run`                   | Shipped  | Bundles and runs an entry. Arguments after `--` go to the program.                                                              |
| `test`                  | Shipped  | Vitest by default, or Bun with `--engine bun`.                                                                                  |
| `init` (alias `new`)    | Shipped  | Templates `effect-cli`, `bun-server`, `vite-react`, and `vite-solid`.                                                           |
| `repl`                  | Shipped  | Compiles input with project policies.                                                                                           |
| `lsp`                   | Shipped  | Language server on stdio.                                                                                                       |
| `fmt`                   | Shipped  | `--check`, `--diff`, and `--stdin`.                                                                                             |
| `doctor`                | Shipped  | Environment, config, and source checks; `--json`.                                                                               |
| `explain`               | Shipped  | Offline reference for keywords, constructs, effects, and operators.                                                             |
| `doc`                   | Shipped  | HTML, Markdown, or JSON API docs.                                                                                               |
| `query`                 | Shipped  | Resolved types, `Effect<A, E, R>` channels, typed holes, and escapes.                                                           |
| `pipeline-style`        | Shipped  | Converts pipeline stages to bare or qualified form.                                                                             |
| `clean`                 | Shipped  | Removes `dist/` and `.funkscript/`.                                                                                             |
| `version`               | Shipped  | Also `-v` and `--version`.                                                                                                      |
| `dev`, `preview`, `add` | Non-goal | Use Vite, your framework, and your package manager.                                                                             |

Run `funkscript --help` or `funkscript <command> --help` for flags. See [Tooling](../../guides/tooling/).

## Language server

| Capability                      | Status          | Notes                                                                                        |
| ------------------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| Diagnostics                     | Shipped         | Compiler and project-policy diagnostics with canonical codes and repair metadata.            |
| Single-frame diagnostics        | Shipped         | TypeScript diagnostics are source-mapped back to FunkScript and shown once.                  |
| Hover                           | Shipped         | Types, TypeScript docs, `///` docs, and construct explanations.                              |
| Go to definition and references | Shipped         | Follows named re-exports and aliases.                                                        |
| Rename                          | Shipped         | Follows JavaScript and TypeScript imports and re-exports. Review edits before applying them. |
| Completion                      | Shipped         | Members, pipeline stages after `\|>` and `\|>>`, and JSX context.                            |
| Signature help                  | Shipped         | Parameter types, overloads, and the active argument.                                         |
| Code actions and refactors      | Shipped         | Quick fixes, organize imports, pipeline stage refactors, and deferred pipeline conversion.   |
| Formatting                      | Shipped         | Document formatting with the project's formatter configuration.                              |
| Range formatting                | Shipped         | Formats the selected line or block while preserving surrounding whitespace and comments.     |
| Inlay hints                     | Shipped         | Inferred types for bindings, function returns, and effect binds.                             |
| Folding, selection, highlights  | Shipped         | Folds blocks and match arms; selection chains and reference highlights for the document.     |
| Semantic tokens, code lens      | Not implemented | No plan is recorded.                                                                         |

## Build and editor integrations

| Integration                               | Status  | Notes                                                                                                     |
| ----------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| Vite plugin (`funkscript/vite`)           | Shipped | In-memory compile in dev and build; policy options, `types`, and `serverBoundary`.                        |
| Generated type view                       | Shipped | Opt-in `.funkscript/types` for framework tools; see [Tooling](../../guides/tooling/).                          |
| Bun plugin (`funkscript/bun`)             | Shipped | Shares the policy options; `funkscript/bun/preload` is the preload entry.                                 |
| esbuild plugin (`funkscript/esbuild`)     | Shipped | Shares the policy options and resolves `.js` imports to `.fun`/`.funx` companions.                        |
| Server/client boundary (`serverBoundary`) | Shipped | Compile-time guard in Vite, Bun, and esbuild with configurable patterns; not a runtime security boundary. |
| VS Code extension                         | Shipped | Check, format, restart the server, and open generated TypeScript. In the repository's `editors/vscode`.   |

## Formatting

| Feature         | Status  | Notes                                                              |
| --------------- | ------- | ------------------------------------------------------------------ |
| `fmt` command   | Shipped | Rewrites, checks, or diffs files, directories, and globs.          |
| Prettier plugin | Shipped | `funkscript/prettier`.                                             |
| `format` config | Shipped | `indentSize` 1–8 (default 2) and `lineWidth` 40–240 (default 100). |

## Testing and documentation

| Feature                            | Status  | Notes                                                                                |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------------ |
| `funkscript/test` helpers          | Shipped | `describe`, `it`, `test`, `expect`, and lifecycle hooks over Vitest or Bun.          |
| Effect tests with `@effect/vitest` | Partial | Documented pattern; requires `@effect/vitest` in the project.                        |
| Doctests (runnable `///` examples) | Shipped | `funkscript test --doctest` checks documented `funkscript` fences in module context. |
| Fuzzing of lexer and parser        | Partial | Deterministic random and truncated-input harness; no coverage-guided fuzzer.         |
| `doc` and `explain`                | Shipped | API docs from source; offline language reference.                                    |

## Configuration

`funkscript.config.fun` accepts a literal exported record with `entry`, `format`,
`rules`, `boundaries` and `compiler`. Run `funkscript config show` to see defaults
or `funkscript config rules --file app/main.fun --json` for the rules affecting
one file. See [Project configuration](../configuration/).

## Templates and examples

- Templates: `effect-cli` (default), `bun-server`, `vite-react`, and `vite-solid`, scaffolded by `init`.
- Examples: 30 checked programs in the repository's `examples/` directory, from `hello.fun` to REST
  services, SQLite repositories, JSX apps, and AssemblyScript kernels.

## Not yet available

- `dev`, `preview`, and `add` CLI wrappers are not provided; use Vite and your package manager.
- The [Playground](../../playground/) runs single-file programs and previews generated TypeScript. Use the CLI for [full project checks](../../project/roadmap/#current-limits).
