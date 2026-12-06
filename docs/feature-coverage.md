# Feature coverage map

This page is a map of FunkScript features: what exists, how far it goes, and where the
authoritative description lives. It does not restate language rules. For syntax, read
[syntax.md](syntax.md); for commands, read the generated [CLI reference](reference/cli.md).

## Status labels

| Label               | Meaning                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Shipped**         | Implemented in the current compiler, CLI, LSP, or package, and covered by the linked source or docs.                                             |
| **Partial**         | Implemented with a documented limit, or implemented in code but not fully exposed (for example, not advertised by the server or not documented). |
| **Planned**         | Described as future work. Not accepted by the compiler or exposed by the CLI today.                                                              |
| **Not implemented** | No implementation, and no plan is recorded.                                                                                                      |
| **Non-goal**        | Deliberately not provided. Use the listed ecosystem tool instead.                                                                                |

Source paths are relative to the repository root. Doc links are relative to `docs/`.

## 1. Language and syntax

| Feature                                     | Status  | Description                                                                                                        | Source                                                                                            |
| ------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `.fun` and `.funx` source files             | Shipped | `.fun` compiles to TypeScript; `.funx` compiles to TSX and enables JSX.                                            | [syntax.md §1.1](syntax.md), `src/compiler.ts`                                                    |
| Indentation-based blocks                    | Shipped | Blocks are indentation-delimited; `effect { ... }` and `mut` blocks use braces where documented.                   | [syntax.md §1.2](syntax.md)                                                                       |
| Line comments (`//`) and `///` doc comments | Shipped | `//` only; consecutive `///` lines before a top-level binding become hover documentation.                          | [syntax.md §1.3](syntax.md), [tooling.md](tooling.md#hover-information)                           |
| Keywords (20) and banned keywords           | Shipped | Reserved keyword set; banned words (`let`, `class`, `if`, `try`, …) and symbols (`&&`, `\|\|`, `!`) get guidance.  | [syntax.md §1.5](syntax.md), `src/lexer/tokens.ts`                                                |
| Identifiers                                 | Partial | ASCII identifiers only; Unicode identifiers are planned.                                                           | [syntax.md §1.4](syntax.md)                                                                       |
| Template strings and raw strings            | Shipped | Interpolated strings; verbatim backtick strings with `\{`/`\}` brace escapes.                                      | [syntax.md §1.8](syntax.md), `examples/raw-strings.fun`                                           |
| Regular expression literals                 | Shipped | Regex literals are part of the lexical grammar.                                                                    | [syntax.md §1.7](syntax.md)                                                                       |
| Explicit returns (`=> value`)               | Shipped | Function and `effect` blocks end with an explicit `=>` return; single-expression bodies are implicit.              | [syntax.md §3.1.1](syntax.md)                                                                     |
| Function forms and generic parameters       | Shipped | Arrow functions with optional type parameters (`<A>(x: A) => …`); no `fn`, `function`, or braced-return shorthand. | [syntax.md §3](syntax.md)                                                                         |
| Calls and methods                           | Shipped | Ordinary call syntax and method calls; no `new`, `this`, or classes.                                               | [syntax.md §3.2–3.3](syntax.md)                                                                   |
| Operators and precedence                    | Shipped | `and`, `or`, `not`, equality and typed comparisons, no bitwise operators, no ternary.                              | [syntax.md §4](syntax.md)                                                                         |
| Numeric comparison helpers                  | Shipped | Typed numeric comparison shorthand.                                                                                | [syntax.md §4.2](syntax.md)                                                                       |
| Raw TypeScript escape (`ts { ... }`)        | Shipped | Explicit TypeScript boundary for declarations, expressions, and type annotations.                                  | [syntax.md §1.6](syntax.md), [tooling.md](tooling.md#enforce-funkscript-source-in-selected-paths) |
| Typed holes (`???`)                         | Shipped | Placeholder that is an error in `check` and `build` unless `allowHoles` is set; throws at runtime if reached.      | [syntax.md §12.4](syntax.md), [reference/language.md](reference/language.md)                      |
| Line continuations and leading operators    | Partial | Leading `and`/`or` continuation lines are not supported.                                                           | [tooling.md](tooling.md#pipeline-style-conversion)                                                |
| Generic function declarations               | Shipped | `<A, B>(a: A, b: B) => …` type parameters precede the parameter list.                                              | [syntax.md §3.1](syntax.md)                                                                       |

## 2. Mutability and updates

| Feature                                                  | Status  | Description                                                                               | Source                                                        |
| -------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Immutable bindings (`name = value`)                      | Shipped | Default binding form; values are deeply immutable at rest.                                | [syntax.md §2.1](syntax.md), §6.1                             |
| Local mutable drafts (`mut name = value`, `mut` blocks)  | Shipped | Mutative-backed copy-on-write drafts, scoped to the enclosing function or `effect` block. | [syntax.md §2.2](syntax.md), §6.2                             |
| Record spreads and dot-path updates (`{ ...x, a.b: 1 }`) | Shipped | Shallow and deep structural-sharing updates.                                              | [syntax.md §6.2](syntax.md)                                   |
| In-place array mutators                                  | Shipped | `push`, `pop`, `sort`, etc. are diagnosed outside a `mut` draft (`FS_INPLACE_MUTATION`).  | [syntax.md §6](syntax.md), `src/compiler/ast-safety-rules.ts` |
| Iteration without loops                                  | Shipped | Array pipelines and Effect iteration replace `for`/`while`; there are no loop statements. | [syntax.md §6.3–6.4](syntax.md)                               |

## 3. Schemas and data

| Feature                                                     | Status  | Description                                                                                                                       | Source                                           |
| ----------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Data-shape `schema` (Effect `Schema` plus static type)      | Shipped | One declaration produces a `Schema`, a static type, and constructors.                                                             | [syntax.md §8.1](syntax.md)                      |
| Tagged-union `schema` (`\| Variant(...)`)                   | Shipped | Algebraic data types built on `Data.TaggedEnum`; variant constructors and `_tag`.                                                 | [syntax.md §8.2](syntax.md)                      |
| Monomorphic tagged unions                                   | Partial | Tagged unions are monomorphic in V1; generic tagged unions are planned.                                                           | [syntax.md §8.2](syntax.md)                      |
| `error` declarations                                        | Shipped | Tagged error types for the Effect error channel.                                                                                  | [syntax.md §8.3](syntax.md)                      |
| Generic data-schema factories (`Page<Country>`)             | Partial | Schema factories with runtime schema arguments; no defaults, recursion, or generic applications in `SchemaInput`.                 | [syntax.md §8.1](syntax.md#generic-data-schemas) |
| Compile-time contracts (callback-bearing records)           | Shipped | Records with callback fields are contracts; they do not validate callbacks at runtime unless the checked adapters are used.       | [callback-boundaries.md](callback-boundaries.md) |
| Imported TypeScript schemas (`schema Name = from ts<Type>`) | Shipped | Generates a validating Schema from a TypeScript type; rejects `any`, `unknown`, functions, and built-in objects with diagnostics. | [syntax.md §8.4](syntax.md)                      |
| Schema constructors and refinements                         | Shipped | Constructors validate input; refinements use `\|> Schema.*`.                                                                      | [syntax.md §8.1](syntax.md)                      |
| JSON codecs (`decodeJson` / `encodeJson`)                   | Shipped | Ambient JSON decode and encode helpers over Effect Schema.                                                                        | [syntax.md §12.3.2](syntax.md)                   |
| Standard prelude                                            | Shipped | Ambient helpers documented with the Pit-of-Success guardrails.                                                                    | [syntax.md §12.3.2](syntax.md)                   |

## 4. Effects and services

| Feature                                      | Status  | Description                                                                            | Source                                                     |
| -------------------------------------------- | ------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `effect { ... }` blocks                      | Shipped | Lowers `<-` bindings to `Effect.gen`; scoped by default.                               | [syntax.md §9.1](syntax.md)                                |
| Unscoped effects (`effect (unscoped)`)       | Shipped | Opt-out of the default scope.                                                          | [syntax.md §9.1](syntax.md)                                |
| Bind and discard (`<-`, `_ <-`)              | Shipped | Yield a value or run an effect for its effect only.                                    | [syntax.md §9.2](syntax.md)                                |
| Non-final expression rule                    | Shipped | Non-final bare `Effect` expressions are rejected; control-flow lowering is documented. | [syntax.md §9.3](syntax.md)                                |
| Typed error recovery (`catch`, `catchTag`)   | Shipped | Recovers tagged failures; the error channel accumulates unions automatically.          | [syntax.md §9.5](syntax.md)                                |
| Defect demotion (`orDie`)                    | Shipped | Converts typed failures into defects.                                                  | [syntax.md §9.5](syntax.md)                                |
| `Effect` type alias                          | Shipped | Blessed Effect type aliases for signatures.                                            | [syntax.md §9.6](syntax.md), [§12.1](syntax.md)            |
| Entry modules and running effects            | Shipped | `main` or entry-configured modules may run effects (`FS_EFFECT_RUN` outside entries).  | [syntax.md §9.7](syntax.md), `src/compiler/entry-rules.ts` |
| Structured parallelism (`par`)               | Shipped | Structured concurrency block; early returns are rejected inside `par`.                 | [syntax.md §9.8](syntax.md)                                |
| Retries with jittered backoff (`retry`)      | Shipped | Schedule-based retry combinator.                                                       | [syntax.md §9.8](syntax.md)                                |
| `select`, channels, and long-running workers | Shipped | Channel and selection constructs for workers.                                          | [syntax.md §9.8](syntax.md)                                |
| Deferred effect constructors (`\|>>`)        | Shipped | Thunk pipelines delay evaluation; they do not run effects. See the pipelines section.  | [syntax.md §5](syntax.md)                                  |
| Resource scopes and finalizers               | Shipped | Scoped resources; `FS_PREMATURE_FINALIZER_CLOSE` guards immediate finalizer closure.   | [syntax.md §9.1](syntax.md)                                |
| Services (`service Name`) and layers         | Shipped | Interface declarations, `Layer` implementations, and `Effect.provide` composition.     | [syntax.md §10](syntax.md), `examples/greeter-service.fun` |
| Service-key checks                           | Shipped | Duplicate service tags are diagnosed.                                                  | [syntax.md §10](syntax.md)                                 |

## 5. Pipelines

| Feature                                              | Status  | Description                                                                                                                               | Source                                                               |
| ---------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Data-last pipeline (`\|>`)                           | Shipped | Passes the left value as the last argument, following Effect's convention.                                                                | [syntax.md §5](syntax.md)                                            |
| Type-directed companion resolution                   | Shipped | Bare stages resolve to `Array`, `Effect`, `Option`, `String`, and other companion modules from the piped type.                            | [syntax.md §5.1](syntax.md), `src/compiler/pipelines/catalog.ts`     |
| Ambiguity rejection (`PipelineResolutionError`)      | Shipped | Ambiguous bare stages are compile errors; the author must qualify them.                                                                   | [tooling.md](tooling.md#language-compatibility-policy)               |
| Deferred pipeline (`\|>>`)                           | Shipped | Passes `() => expression` to the receiving function; not memoized.                                                                        | [syntax.md §5](syntax.md)                                            |
| Pipe into `match` (`\|> match`)                      | Shipped | Matches the piped value directly.                                                                                                         | [syntax.md §7.2](syntax.md)                                          |
| Pipe into `catch`                                    | Shipped | Recovers tagged Effect failures in a pipeline.                                                                                            | [syntax.md §9.5](syntax.md)                                          |
| Bare vs. qualified stage style                       | Shipped | `pipeline-style` converts stages; the default formatter shortens safe stages.                                                             | [tooling.md](tooling.md#pipeline-style-conversion)                   |
| `barePipelines` policy                               | Shipped | Rejects redundant companion prefixes in configured paths.                                                                                 | [tooling.md](tooling.md#project-and-folder-policies)                 |
| Pipeline completions and refactorings in the LSP     | Shipped | Completions after `\|>` and `\|>>`; code actions to convert bare or qualified stages and to build deferred pipelines.                     | [tooling.md](tooling.md#pipeline-and-deferred-completions)           |
| Auto-resolution plan for complete companion coverage | Planned | Design plan in `pipeline-auto-resolution-plan.md` for resolving every companion stage; the current resolver covers the catalogue in §5.1. | [pipeline-auto-resolution-plan.md](pipeline-auto-resolution-plan.md) |

## 6. Pattern matching

| Feature                                 | Status  | Description                                                                                | Source                                                 |
| --------------------------------------- | ------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Value and structural `match`            | Shipped | Matches constructors, literals, and structures; expression-valued.                         | [syntax.md §7.2](syntax.md)                            |
| Subjectless `match` (boolean branching) | Shipped | Replaces `if`/`else` with guarded arms; `\| _ =>` is the fallback.                         | [syntax.md §7.1](syntax.md)                            |
| Or-patterns (`\| A \| B =>`)            | Shipped | Several patterns share one arm.                                                            | [syntax.md §7.2](syntax.md)                            |
| Patterns and constructor lowering       | Shipped | Lowers to `ts-pattern` and tagged-union matching.                                          | [syntax.md §7.3](syntax.md)                            |
| Exhaustiveness                          | Shipped | Finite unions must be covered (`FS_NON_EXHAUSTIVE_MATCH`); unreachable arms are diagnosed. | [syntax.md §7](syntax.md)                              |
| Raw JavaScript `null` and `undefined`   | Shipped | Matches nullish values distinctly.                                                         | [syntax.md §7.3](syntax.md), `examples/js-nullish.fun` |
| Guards (`when`)                         | Shipped | Guard clauses; the early-return form is gated by `allowEarlyReturns`.                      | [syntax.md §3.1.1](syntax.md), [§7](syntax.md)         |
| Fill missing match arms (LSP)           | Shipped | Code action that inserts missing variants.                                                 | [tooling.md](tooling.md)                               |

## 7. JSX (`.funx`)

| Feature                               | Status  | Description                                                                                                                                                 | Source                                                       |
| ------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `.funx` compiles to TSX               | Shipped | JSX elements, attributes, and typed component props compile to TSX.                                                                                         | [syntax.md §3.1](syntax.md), `examples/reactive-widget.funx` |
| Attribute spreads                     | Shipped | `<Button {...props} disabled={true} />`; spreads do not preserve record identity.                                                                           | [syntax.md §3.1](syntax.md)                                  |
| Single-expression JSX bodies          | Shipped | A single JSX body may return implicitly.                                                                                                                    | [syntax.md §3.1](syntax.md)                                  |
| Framework routes and type views       | Partial | Route configuration can reference `.funx` paths; type views for framework tools are opt-in. Framework-specific behavior is not tested by FunkScript itself. | [tooling.md](tooling.md#vite-and-framework-type-views)       |
| Starter templates for React and Solid | Shipped | `init --template vite-react` and `vite-solid`.                                                                                                              | [CLI reference](reference/cli.md)                            |
| JSX-aware completion in the LSP       | Shipped | Completion detects JSX context at the cursor.                                                                                                               | `src/lsp/completion.ts`                                      |
| A dedicated JSX syntax section        | Partial | JSX rules are spread across the syntax guide; there is no consolidated JSX section yet.                                                                     | [syntax.md](syntax.md)                                       |

## 8. Interop with TypeScript and JavaScript

| Feature                                                 | Status  | Description                                                                                                                                                    | Source                                                                              |
| ------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `js` operator for Promises and native calls             | Shipped | Lifts a foreign Promise or call into an Effect; failures are `JsInteropError`.                                                                                 | [syntax.md §10.1](syntax.md), `src/interop/js.ts`                                   |
| Runtime adapter `funkscript/js`                         | Shipped | Shared runtime for generated `js` code; applications need the package available at runtime.                                                                    | [CHANGELOG.md](../CHANGELOG.md), [api reference](reference/api.md)                  |
| `funkscript/callback` checked adapters                  | Partial | `checkedSync`, `checkedSyncVoid`, `checkedEffect`, and `decodeCheckedRecord` for explicit callback boundaries; only a narrow subset generates checked records. | [callback-boundaries.md](callback-boundaries.md)                                    |
| `funkscript/record` helpers                             | Shipped | `omit`, `optionalProperty`, and `propertyPresence` for typed records.                                                                                          | [examples/interop/README.md](../examples/interop/README.md)                         |
| `funkscript/zod` adapter                                | Shipped | `fromZod` and `toZod` convert between Zod and Effect Schema.                                                                                                   | [examples/interop/README.md](../examples/interop/README.md)                         |
| `funkscript/valibot` adapter                            | Partial | `toValibotSchema` and `fromValibotSchema` are exported; no user-facing guide yet.                                                                              | `src/interop/valibot.ts`, [package reference](reference/api.md)                     |
| `ts { ... }` escape and TypeScript types in annotations | Shipped | TypeScript boundary for expressions and type annotations; `--no-ts` audits it away.                                                                            | [syntax.md §1.6](syntax.md), [tooling.md](tooling.md)                               |
| AssemblyScript kernels (`as { ... }`)                   | Shipped | Exported functions compile to WebAssembly with typed TypeScript companions (`.effect`, `.raw`, `.scoped`); SIMD enabled.                                       | [syntax.md §13](syntax.md), [README](../README.md), `examples/assemblyscript-*.fun` |
| `funkscript/prettier` plugin                            | Shipped | Prettier plugin that formats FunkScript sources.                                                                                                               | [package reference](reference/api.md)                                               |

## 9. CLI commands and flags

The generated [CLI reference](reference/cli.md) is authoritative for the full flag list. Commands
below are shipped unless marked otherwise. The catalogue is `src/cli/commands.ts`.

| Command                 | Status   | Purpose                                                                               | Notes                                                                                                                                         |
| ----------------------- | -------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `build`                 | Shipped  | Emit TypeScript/TSX to `dist/`, or bundle a Bun executable (`--target bun`).          | `--watch`, `--engine auto\|bun\|esbuild`, `--fast`, `--sourcemap`, `--bin`, `--no-check`. Watch rejects `--sourcemap`, `--bin`, `--no-check`. |
| `emit`                  | Shipped  | Compile one file to TypeScript or TSX.                                                | `--out`, `--sourcemap`, `--bin`.                                                                                                              |
| `check`                 | Shipped  | Type-check with source-mapped diagnostics.                                            | `--json`, `--sarif`, `--fix`, `--idiomatic`, `--warnings-as-errors`.                                                                          |
| `tsc`                   | Shipped  | Run the project's TypeScript compiler and map diagnostics back to `.fun` sources.     | Forwards TypeScript options.                                                                                                                  |
| `run`                   | Shipped  | Bundle and run an entry with Node; arguments after `--` reach the program.            | `--engine`, `--fast`, `--no-check`.                                                                                                           |
| `test`                  | Shipped  | Run `.test.fun`/`.test.funx` and TypeScript tests through Vitest (default) or Bun.    | `--engine vitest\|bun`, `--watch`, `--run`, `--coverage`, `--ui`, `--reporter`, `--fast`.                                                     |
| `init` (alias `new`)    | Shipped  | Scaffold a project from a template. Also writes `.agents/skills/funkscript/SKILL.md`. | `--template effect-cli\|bun-server\|vite-react\|vite-solid`, `--force`.                                                                       |
| `repl`                  | Shipped  | Interactive REPL that compiles FunkScript and applies project policies.               | See [REPL](#10-repl).                                                                                                                         |
| `lsp`                   | Shipped  | Start the Language Server Protocol server on stdio.                                   | `--stdio`.                                                                                                                                    |
| `fmt`                   | Shipped  | Format, check, or diff files, directories, and globs; format stdin for editors.       | `--check`, `--diff`, `--stdin`, `--stdin-filepath`.                                                                                           |
| `doctor`                | Shipped  | Check Node, ES modules, compiler dependencies, config, sources, and type views.       | `--json`. Required failures exit nonzero.                                                                                                     |
| `explain`               | Shipped  | Offline reference for keywords, constructs, effects, and operators.                   | `--list`, `--json`.                                                                                                                           |
| `doc`                   | Shipped  | Generate HTML, Markdown, or JSON API docs from source and `///` comments.             | `--outDir` (default `docs/api`), `--format`, `--open`, `--json`.                                                                              |
| `query`                 | Shipped  | Inspect resolved types, `Effect<A, E, R>` channels, typed holes, or escape hatches.   | `--symbol`, `--escapes`, `--json`.                                                                                                            |
| `pipeline-style`        | Shipped  | Convert pipeline stages to bare or qualified form, preserving compiler output.        | `bare` or `qualified`.                                                                                                                        |
| `clean`                 | Shipped  | Remove generated output (`dist/`) and type-view directories (`.funscript/`).          | `--outDir`, `--dry-run`, `--json`.                                                                                                            |
| `version`               | Shipped  | Print the FunkScript version.                                                         | Aliases `-v`, `--version`.                                                                                                                    |
| `help`                  | Shipped  | Print help; `funkscript <command> --help` shows per-command usage.                    |                                                                                                                                               |
| `dev`, `preview`, `add` | Non-goal | Not provided. Use Vite, your framework, and your package manager directly.            | [tooling.md](tooling.md)                                                                                                                      |
| `migrate` (codemod)     | Non-goal | Automatic explicit-return rewrites were declined; the compiler diagnoses instead.     | [tooling.md](tooling.md#explicit-return-migration-decision)                                                                                   |

## 10. REPL

| Feature                    | Status  | Description                                                                           | Source                   |
| -------------------------- | ------- | ------------------------------------------------------------------------------------- | ------------------------ |
| Interactive evaluation     | Shipped | `funkscript repl` uses Node's REPL, compiles each input, and runs it in a VM context. | `src/cli/repl.ts`        |
| Project policy in the REPL | Shipped | The REPL loads `funscript.config.fun` and applies the same policies as `check`.       | [tooling.md](tooling.md) |

## 11. Language server (LSP)

Capabilities advertised in the `initialize` response (`src/lsp/server.ts`) and handlers registered alongside them.

| Capability                                          | Status          | Description                                                                                                                                                                                                                 | Source                                                     |
| --------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Diagnostics                                         | Shipped         | Full-document sync; compiler and project-policy diagnostics with canonical codes and repair metadata in `data`.                                                                                                             | [tooling.md](tooling.md#minimal-command-line-project)      |
| Hover                                               | Shipped         | Types, TypeScript dependency docs, `///` documentation, and construct explanations.                                                                                                                                         | [tooling.md](tooling.md#hover-information)                 |
| Go to definition                                    | Shipped         | Follows named re-exports and aliases.                                                                                                                                                                                       | [tooling.md](tooling.md#navigation-and-rename)             |
| References                                          | Shipped         | Workspace references for FunkScript symbols.                                                                                                                                                                                | `src/lsp/server.ts`                                        |
| Rename and prepare-rename                           | Shipped         | Follows JavaScript and TypeScript imports and re-exports; declines in unsafe cases; review edits before applying.                                                                                                           | [tooling.md](tooling.md#navigation-and-rename)             |
| Document and workspace symbols                      | Shipped         | Outline view and workspace symbol search.                                                                                                                                                                                   | `src/lsp/server.ts`                                        |
| Completion                                          | Shipped         | Triggers on `.`, `<`, `>`; pipeline stage completions after `\|>` and `\|>>`; JSX context.                                                                                                                                  | [tooling.md](tooling.md#pipeline-and-deferred-completions) |
| Signature help                                      | Shipped         | Triggers on `(` and `,`; parameter types, overloads, and active argument.                                                                                                                                                   | `src/lsp/signature-help.ts`                                |
| Code actions                                        | Shipped         | Quick fixes (add or remove imports, widen error types, fill match arms, boolean operator replacements, remove redundant pipeline prefix); organize imports; refactors (bare or qualified stages, deferred pipeline `\|>>`). | [tooling.md](tooling.md#pipeline-style-conversion)         |
| Document formatting                                 | Shipped         | Full-document formatting with the project's formatter configuration.                                                                                                                                                        | [tooling.md](tooling.md#pipeline-style-conversion)         |
| Range formatting                                    | Partial         | A range-formatting handler exists, but the server does not advertise `documentRangeFormattingProvider`, so clients will not request it.                                                                                     | `src/lsp/server.ts`                                        |
| Inlay hints                                         | Shipped         | Inferred types for bindings, function return types, and effect bindings; VS Code can hide them via its own settings.                                                                                                        | `src/lsp/inlay-hints.ts`                                   |
| Folding ranges                                      | Shipped         | Folds import groups, blocks, match arms, schemas, services, and effect/par blocks.                                                                                                                                           | `src/lsp/folding.ts`                                       |
| Selection ranges                                    | Shipped         | Identifier → expression → declaration → document chains; positions outside the AST fall back to line/document ranges.                                                                                                         | `src/lsp/selection.ts`                                     |
| Document highlights                                 | Shipped         | Highlights every reference to the symbol in the current document, keeping shadowed locals separate.                                                                                                                         | `src/lsp/highlights.ts`                                    |
| Unsaved interop buffers                             | Shipped         | `funscript/interopDocument` notifications provide unsaved JS/TS buffers to rename for non-VS Code clients.                                                                                                                  | [tooling.md](tooling.md#navigation-and-rename)             |
| Semantic tokens and code lens                       | Not implemented | Not implemented; no plan is recorded in the docs.                                                                                                                                                                           | `src/lsp/server.ts`                                        |

## 12. Build and integrations

| Integration                               | Status  | Description                                                                                                                                                                                                     | Source / doc                                                                  |
| ----------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Vite plugin (`funkscript/vite`)           | Shipped | In-memory compile of `.fun`/`.funx` in dev and build; options for `include`, `exclude`, `sourcemap`, policy flags, `types`, and `serverBoundary`.                                                               | [tooling.md](tooling.md#vite-and-framework-type-views), `src/plugins/vite.ts` |
| Generated type view (`types` option)      | Shipped | Opt-in `.funscript/types` view for framework tools outside Vite; requires `allowArbitraryExtensions` and `rootDirs`.                                                                                            | [tooling.md](tooling.md#vite-and-framework-type-views)                        |
| Server/client boundary (`serverBoundary`) | Partial | Compile-time checks that keep `*.server` modules out of client bundles. Implemented in the plugins; not documented in user guides yet.                                                                          | `src/plugins/server-boundary.ts`                                              |
| Bun plugin (`funkscript/bun`)             | Shipped | Bun build plugin with the shared policy options; `funkscript/bun/preload` is the Bun preload entry.                                                                                                             | `src/plugins/bun.ts`, `src/plugins/bun-preload.ts`                            |
| esbuild plugin (`funkscript/esbuild`)     | Shipped | esbuild plugin with policy options, `include`/`exclude`, `resolveJsToFun`, and `virtualSources`.                                                                                                                | `src/plugins/esbuild.ts`                                                      |
| Bun executable builds                     | Shipped | `build <entry> --target bun --out <file>` bundles reachable local imports into a Bun-runnable executable; one entry only; no `--watch`.                                                                         | [tooling.md](tooling.md#bun-executable-builds)                                |
| Incremental watch builds                  | Partial | `build --watch` type-checks and rebuilds; rejects `--sourcemap`, `--bin`, `--no-check`; untracked dependencies are rechecked periodically.                                                                      | [tooling.md](tooling.md#incremental-watch-builds)                             |
| VS Code extension (`editors/vscode`)      | Shipped | Language client for `.fun`/`.funx`: commands "Check Current File", "Format Current File", "Restart Language Server", "Open Generated TypeScript"; settings `funscript.serverPath` and `funscript.trace.server`. | [editor README](../editors/vscode/README.md)                                  |
| Playground                                | Planned | Browser playground with side-by-side source and output.                                                                                                                                                         | [proposal.md](proposal.md)                                                    |

## 13. Formatting

| Feature                                     | Status  | Description                                                                                            | Source                                             |
| ------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `fmt` command                               | Shipped | Rewrites in place, checks, or prints a diff; directory and glob scans skip hidden and generated paths. | [tooling.md](tooling.md)                           |
| Editor formatting via stdin                 | Shipped | `fmt --stdin --stdin-filepath` selects the nearest config.                                             | [tooling.md](tooling.md)                           |
| Prettier plugin                             | Shipped | `funkscript/prettier`.                                                                                 | [package reference](reference/api.md)              |
| `format` config (`indentSize`, `lineWidth`) | Shipped | `indentSize` 1–8 (default 2); `lineWidth` 40–240 (default 100). Width is a target, not a hard limit.   | [tooling.md](tooling.md#pipeline-style-conversion) |
| Default pipeline shortening                 | Shipped | Shortens qualified stages only when the bare form provably preserves meaning.                          | [tooling.md](tooling.md#pipeline-style-conversion) |

## 14. Testing and doctests

| Feature                                       | Status  | Description                                                                                                                                                                                                                                          | Source                                                                    |
| --------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `funkscript/test` universal helpers           | Shipped | `describe`, `it`, `test`, `expect`, `assert`, `vi`, and lifecycle hooks that delegate to Vitest or Bun.                                                                                                                                              | `src/testing/index.ts`                                                    |
| `funkscript test` command                     | Shipped | Discovers `.test.fun`/`.test.funx`; runs Vitest by default or Bun with `--engine bun`.                                                                                                                                                               | `src/cli/test.ts`, [CLI reference](reference/cli.md)                      |
| Effect tests with `@effect/vitest`            | Partial | Documented pattern with `it.effect` and `TestClock`; depends on the `@effect/vitest` package in the project.                                                                                                                                         | [language overview](../site/src/content/docs/guides/language-overview.md) |
| Compiler contract tests and language fixtures | Shipped | Repository tests for syntax, diagnostics, and tested language examples (`tests/`, `tests/fixtures/language-contracts/`).                                                                                                                             | [tested examples](reference/tested-examples.md)                           |
| Doctests (executable `///` examples)          | Shipped | `funkscript test --doctest` type-checks documented `funscript` fences in their module context without writing temporary files.                                                                                                                       | `src/cli/doctest.ts`, [CLI reference](reference/cli.md)                   |
| Fuzzing for lexer and parser                  | Planned | Listed as later work in the testing strategy.                                                                                                                                                                                                        | [proposal.md §7.8](proposal.md)                                           |

## 15. Documentation generation

| Feature                                | Status  | Description                                                                                                            | Source                                  |
| -------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `funkscript doc` API docs              | Shipped | HTML, Markdown, or JSON output from source files and `///` comments; `--open` for HTML.                                | `src/cli/doc.ts`, `src/tooling/doc.ts`  |
| `funkscript explain` offline reference | Shipped | Keyword, construct, effect, and operator reference generated from the LSP catalogue; `--list`, `--json`.               | `src/cli/explain.ts`, `src/lsp/docs.ts` |
| Generated repository references        | Shipped | `npm run docs:generate` and `npm run docs:check` regenerate and verify `docs/reference/*` and generated README blocks. | `scripts/generate-reference-docs.mjs`   |

## 16. Configuration

`funscript.config.fun` must contain one literal exported record (`export config = { ... }`). It is
parsed, never executed. Unknown fields and nonliteral values are errors.

| Field                  | Status  | Meaning                                                                                                              | Source / doc                                                         |
| ---------------------- | ------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `format`               | Shipped | `indentSize` and `lineWidth` for the formatter.                                                                      | [tooling.md](tooling.md#pipeline-style-conversion)                   |
| `entry`                | Shipped | Explicit entry-module paths that may run effects; without it, default entry detection applies.                       | [syntax.md §9.7](syntax.md)                                          |
| `noTs`                 | Shipped | Reject `ts { }` and `as { }` escapes and standalone JS/TS source in matching paths (or everywhere with `true`).      | [tooling.md](tooling.md#enforce-funkscript-source-in-selected-paths) |
| `noGlobalThis`         | Shipped | Reject references to `globalThis`.                                                                                   | [tooling.md](tooling.md#project-and-folder-policies)                 |
| `barePipelines`        | Shipped | Reject redundant companion prefixes in pipelines.                                                                    | [tooling.md](tooling.md#project-and-folder-policies)                 |
| `noDeepDestructure`    | Shipped | Limit structural destructuring depth (default 2 when enabled).                                                       | [tooling.md](tooling.md#project-and-folder-policies)                 |
| `maxDestructureDepth`  | Shipped | Integer from 1 to 10.                                                                                                | [tooling.md](tooling.md#project-and-folder-policies)                 |
| `effectOnly`           | Shipped | Directories where raw escapes, ambient side-effect APIs, and non-Effect imports are rejected.                        | [tooling.md](tooling.md#project-and-folder-policies)                 |
| `allowEarlyReturns`    | Shipped | Enables the early-return `when (...) =>` form.                                                                       | [syntax.md §3.1.1](syntax.md)                                        |
| `allowHoles`           | Shipped | Suppresses the typed-hole error in `check` and `build` (a boolean, or a list of paths); a reached hole still throws. | [syntax.md §12.4](syntax.md)                                         |
| `modularEffectImports` | Shipped | Rewrites named `effect` imports to per-module subpath imports.                                                       | `src/emitter/imports.ts`                                             |

## 17. Examples and templates

| Item                                   | Status  | Description                                                                             | Source                                                                                  |
| -------------------------------------- | ------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Runnable examples (`examples/`)        | Shipped | 27 checked examples, including services, HTTP, SQLite, JSX, and AssemblyScript kernels. | [examples/README.md](../examples/README.md), [example inventory](reference/examples.md) |
| Example application tests              | Shipped | `npm run test:examples` builds and runs the example applications.                       | `package.json` scripts                                                                  |
| `init` template `effect-cli` (default) | Shipped | Effect CLI starter; aliases `default`, `effect`, `cli`.                                 | [CLI reference](reference/cli.md)                                                       |
| `init` template `bun-server`           | Shipped | Bun HTTP server starter; aliases `bun`, `server`.                                       | [CLI reference](reference/cli.md)                                                       |
| `init` template `vite-react`           | Shipped | React starter; alias `react`.                                                           | [CLI reference](reference/cli.md)                                                       |
| `init` template `vite-solid`           | Shipped | Solid starter; alias `solid`.                                                           | [CLI reference](reference/cli.md)                                                       |
| Agent skill file                       | Shipped | Every scaffolded project receives `.agents/skills/funkscript/SKILL.md`.                 | `src/cli/init-skill.ts`                                                                 |

## 18. Limitations and non-goals

| Item                                                                    | Status   | Notes                                                                                       |
| ----------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| No runtime, package manager, bundler framework, or test runner          | Non-goal | Use Effect, Vite, Vitest or Bun, and npm/pnpm/Bun. See [tooling.md](tooling.md).            |
| No `dev`, `preview`, `add` CLI wrappers                                 | Non-goal | Use Vite, your framework, and your package manager directly.                                |
| No classes, `new`, `this`, `enum`, `interface`, `namespace`             | Non-goal | Use `schema`, `error`, and `service`.                                                       |
| No `if`/`else`, ternary, loops, bitwise operators, `null`               | Non-goal | Use `match`, Array pipelines, Effect iteration, `Option`.                                   |
| No TypeScript `as` casts (except AssemblyScript and import aliases)     | Non-goal | Use schema constructors and `ts` escapes.                                                   |
| No automatic explicit-return migration codemod                          | Non-goal | Declined; the compiler diagnoses missing `=>` returns.                                      |
| Unicode identifiers                                                     | Planned  | ASCII-only in V1.                                                                           |
| Generic tagged unions                                                   | Planned  | Tagged unions are monomorphic in V1.                                                        |
| Generic data-schema defaults, recursion, and `SchemaInput` applications | Partial  | Not supported; see [syntax.md §8.1](syntax.md#generic-data-schemas).                        |
| Single FunkScript code-frame in diagnostics                             | Planned  | Diagnostics currently show both FunkScript and generated TypeScript locations.              |
| Leading `and` / `or` line continuations                                 | Partial  | Not supported by the formatter or parser.                                                   |
| Watch mode with `--sourcemap`, `--bin`, or `--no-check`                 | Partial  | Rejected; use a one-shot `build` for those outputs.                                         |
| Doctests and playground                                                 | Planned  | See §14 and §12.                                                                            |
| Compile-time callback validation                                        | Partial  | Callback-bearing records are contracts; checked adapters cover the narrow supported subset. |

## Related docs

- [Syntax guide](syntax.md) — authoritative language rules, with planned material labelled.
- [Tooling guide](tooling.md) — project usage, policies, and integrations.
- [CLI reference](reference/cli.md) and [package reference](reference/api.md) — generated.
- [Compatibility policy](compatibility.md) — what may change between releases.
