---
title: "CLI Reference"
description: "Compact command index, flag tables and exact usage examples for the generated funkscript command catalogue."
---

FunkScript CLI. This page is generated from [the CLI command catalogue](https://github.com/de-angelov/FunkScript/blob/main/src/cli/commands.ts).

## Command index

- [`funkscript build`](#funkscript-build) — Build FunkScript files to TypeScript or TSX in dist/ by default, or bundle one entry and its local modules as a Bun executable.
- [`funkscript emit`](#funkscript-emit) — Compile one FunkScript file to TypeScript or TSX.
- [`funkscript check`](#funkscript-check) — Statically type-check files with the TypeScript API, optionally fix formatting and pipeline styles, watch for changes with a warm checker session, and emit machine-readable diagnostics.
- [`funkscript tsc`](#funkscript-tsc) — Run the project's TypeScript compiler and map type-view diagnostics to FunkScript sources.
- [`funkscript typegen`](#funkscript-typegen) — Generate TypeScript views of FunkScript files for TypeScript and framework tooling outside Vite; defaults to app/ and .funkscript/types/.
- [`funkscript run`](#funkscript-run) — Bundle and run a FunkScript program and its local imports with Node.js.
- [`funkscript test`](#funkscript-test) — Run unit and integration tests across FunkScript (.fun/.funx) and TypeScript modules; --doctest instead checks documented FunkScript expressions and exits without starting Vitest or Bun.
- [`funkscript init`](#funkscript-init) — Scaffold a new FunkScript project with configured scripts, dependencies, and examples.
- [`funkscript repl`](#funkscript-repl) — Start the interactive REPL.
- [`funkscript lsp`](#funkscript-lsp) — Start the Language Server Protocol server.
- [`funkscript fmt`](#funkscript-fmt) — Format FunkScript files, directories or globs; check formatting, show a unified diff, or format source from standard input.
- [`funkscript config`](#funkscript-config) — Show effective configuration or file-specific authoring rules and fixes.
- [`funkscript doctor`](#funkscript-doctor) — Check project prerequisites and FunkScript configuration.
- [`funkscript explain`](#funkscript-explain) — Display reference documentation, syntax, and examples for a language keyword, construct, effect, or operator.
- [`funkscript doc`](#funkscript-doc) — Generate documentation and interactive API reference from FunkScript source files and doc comments.
- [`funkscript query`](#funkscript-query) — Inspect resolved types, Effect<A, E, R> channels, typed holes, or AST escape hatches.
- [`funkscript pipeline-style`](#funkscript-pipeline-style) — Convert pipeline stages while preserving compiler output.
- [`funkscript clean`](#funkscript-clean) — Remove generated build output, type-view and cache directories (dist/, .funkscript/ and .funkscript-cache/).
- [`funkscript help`](#funkscript-help) — Show the command overview or per-command usage and examples.
- [`funkscript version`](#funkscript-version) — Display the FunkScript version.

For a failing check, [work through a diagnostic](../diagnostics/#fix-a-missing-match-arm) or inspect [project rules](../configuration/).

## Commands

### `funkscript build`

```text
funkscript build <file.fun|file.funx...> [--target bun] [--out <file>] [--outDir <dir>] [--sourcemap] [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--bin] [--watch] [--engine <auto|bun|esbuild>] [--fast]
```

Build FunkScript files to TypeScript or TSX in dist/ by default, or bundle one entry and its local modules as a Bun executable.

| Flag                              | Purpose                                                   |
| --------------------------------- | --------------------------------------------------------- |
| `--no-ts`                         | Reject TypeScript and AssemblyScript escapes.             |
| `--no-global-this`                | Reject `globalThis` access.                               |
| `--bare-pipelines`                | Require bare pipeline stages where companions are proven. |
| `--max-destructure-depth <value>` | Limit destructuring depth to 1 through 10 levels.         |
| `--target <value>`                | Choose the build target (for example `bun`).              |
| `--out <value>`                   | Write generated output to a file.                         |
| `--outDir <value>`                | Write output to a directory.                              |
| `--engine <value>`                | Select the runner or bundler engine.                      |
| `--sourcemap`                     | Emit source maps for generated files.                     |
| `--no-check`                      | Skip static checking before running or building.          |
| `--bin`                           | Emit an executable entry with a shebang.                  |
| `--watch`                         | Keep running and react to file changes.                   |
| `--fast`                          | Use the fast compilation path.                            |

```sh
funkscript build src/Button.funx --sourcemap
```

```sh
funkscript build src/cli/bin.fun --target bun --out dist/cli/bin.js
```

### `funkscript emit`

```text
funkscript emit <file.fun|file.funx> [--out <file.ts|file.tsx>] [--sourcemap] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--bin]
```

Compile one FunkScript file to TypeScript or TSX.

| Flag                              | Purpose                                                   |
| --------------------------------- | --------------------------------------------------------- |
| `--no-ts`                         | Reject TypeScript and AssemblyScript escapes.             |
| `--no-global-this`                | Reject `globalThis` access.                               |
| `--bare-pipelines`                | Require bare pipeline stages where companions are proven. |
| `--max-destructure-depth <value>` | Limit destructuring depth to 1 through 10 levels.         |
| `--out <value>`                   | Write generated output to a file.                         |
| `--sourcemap`                     | Emit source maps for generated files.                     |
| `--bin`                           | Emit an executable entry with a shebang.                  |

```sh
funkscript emit src/main.fun --out src/main.ts --sourcemap
```

### `funkscript check`

```text
funkscript check [file.fun|file.funx...] [--fix] [--watch] [--idiomatic] [--json|--sarif] [--warnings-as-errors] [--against <git-ref>] [--accept-change <id>] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>]
```

Statically type-check files with the TypeScript API, optionally fix formatting and pipeline styles, watch for changes with a warm checker session, and emit machine-readable diagnostics.

| Flag                              | Purpose                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| `--against <value>`               | Compare exported types, error channels and escapes with a Git ref. |
| `--accept-change <value>`         | Acknowledge a `--against` change ID.                               |
| `--no-ts`                         | Reject TypeScript and AssemblyScript escapes.                      |
| `--no-global-this`                | Reject `globalThis` access.                                        |
| `--bare-pipelines`                | Require bare pipeline stages where companions are proven.          |
| `--max-destructure-depth <value>` | Limit destructuring depth to 1 through 10 levels.                  |
| `--idiomatic`                     | Run idiomatic FunkScript checks.                                   |
| `--json`                          | Emit machine-readable JSON output.                                 |
| `--sarif`                         | Emit SARIF diagnostics.                                            |
| `--warnings-as-errors`            | Treat warnings as errors.                                          |
| `--fix`                           | Apply formatting and safe pipeline fixes.                          |
| `--watch`                         | Keep running and react to file changes.                            |

```sh
funkscript check examples/shapes.fun
```

```sh
funkscript check src/ --fix
```

```sh
funkscript check src --watch
```

```sh
funkscript check src --sarif --warnings-as-errors
```

```sh
funkscript check src --against origin/main --json
```

### `funkscript tsc`

```text
funkscript tsc [TypeScript options]
```

Run the project's TypeScript compiler and map type-view diagnostics to FunkScript sources.

```sh
funkscript tsc --noEmit
```

### `funkscript typegen`

```text
funkscript typegen [files or directories...] [--outDir <dir>]
```

Generate TypeScript views of FunkScript files for TypeScript and framework tooling outside Vite; defaults to app/ and .funkscript/types/.

| Flag               | Purpose                      |
| ------------------ | ---------------------------- |
| `--outDir <value>` | Write output to a directory. |

```sh
funkscript typegen
```

```sh
funkscript typegen app
```

```sh
funkscript typegen app tests --outDir .cache/fun-types
```

### `funkscript run`

```text
funkscript run <file.fun|file.funx> [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--max-destructure-depth <n>] [--engine <auto|bun|esbuild>] [--fast] [-- arg... ]
```

Bundle and run a FunkScript program and its local imports with Node.js.

| Flag                              | Purpose                                                   |
| --------------------------------- | --------------------------------------------------------- |
| `--no-ts`                         | Reject TypeScript and AssemblyScript escapes.             |
| `--no-global-this`                | Reject `globalThis` access.                               |
| `--bare-pipelines`                | Require bare pipeline stages where companions are proven. |
| `--max-destructure-depth <value>` | Limit destructuring depth to 1 through 10 levels.         |
| `--no-check`                      | Skip static checking before running or building.          |
| `--engine <value>`                | Select the runner or bundler engine.                      |
| `--fast`                          | Use the fast compilation path.                            |

```sh
funkscript run examples/hello.fun
```

```sh
funkscript run src/main.fun -- --verbose
```

### `funkscript test`

```text
funkscript test [filters...] [--doctest] [--watch] [--run] [--engine <vitest|bun>] [--coverage] [--ui] [--reporter <name>] [--no-check] [--fast]
```

Run unit and integration tests across FunkScript (.fun/.funx) and TypeScript modules; --doctest instead checks documented FunkScript expressions and exits without starting Vitest or Bun.

| Flag                 | Purpose                                                |
| -------------------- | ------------------------------------------------------ |
| `--doctest`          | Check documented `///` examples instead of test files. |
| `--watch`            | Keep running and react to file changes.                |
| `--run`              | Run tests once instead of staying in watch mode.       |
| `--engine <value>`   | Select the runner or bundler engine.                   |
| `--coverage`         | Enable test coverage reporting.                        |
| `--ui`               | Open the test runner UI.                               |
| `--reporter <value>` | Choose the test reporter.                              |
| `--no-check`         | Skip static checking before running or building.       |
| `--fast`             | Use the fast compilation path.                         |

```sh
funkscript test
```

```sh
funkscript test tests/native-funkscript.test.fun
```

```sh
funkscript test --doctest
```

```sh
funkscript test --doctest src/math.fun
```

```sh
funkscript test --watch
```

```sh
funkscript test --engine bun
```

### `funkscript init`

```text
funkscript init [directory] [--template <template>] [--force]
```

Scaffold a new FunkScript project with configured scripts, dependencies, and examples.

| Flag                 | Purpose                          |
| -------------------- | -------------------------------- |
| `--template <value>` | Choose the starter template.     |
| `--force`            | Overwrite a non-empty directory. |

Aliases: `new`.

```sh
funkscript init my-app
```

```sh
funkscript init my-server --template bun-server
```

```sh
funkscript init my-ui --template vite-react
```

```sh
funkscript init --template vite-solid
```

### `funkscript repl`

```text
funkscript repl
```

Start the interactive REPL.

```sh
funkscript repl
```

### `funkscript lsp`

```text
funkscript lsp [--stdio]
```

Start the Language Server Protocol server.

| Flag      | Purpose                              |
| --------- | ------------------------------------ |
| `--stdio` | Use standard input/output transport. |

```sh
funkscript lsp --stdio
```

### `funkscript fmt`

```text
funkscript fmt <file|directory|glob...> [--check|--diff] [--explain-pipelines] | fmt --stdin [--check|--diff] [--stdin-filepath <path>] [--explain-pipelines]
```

Format FunkScript files, directories or globs; check formatting, show a unified diff, or format source from standard input.

| Flag                       | Purpose                                 |
| -------------------------- | --------------------------------------- |
| `--check`                  | Check formatting without writing files. |
| `--diff`                   | Show a unified formatting diff.         |
| `--explain-pipelines`      | Explain pipeline resolution changes.    |
| `--stdin`                  | Read source from standard input.        |
| `--stdin-filepath <value>` | Set the filename for `--stdin` input.   |

```sh
funkscript fmt 'src/**/*.fun' --diff
```

```sh
funkscript fmt --stdin --stdin-filepath src/main.fun
```

### `funkscript config`

```text
funkscript config show [--file <path>] [--json] | config rules --file <path> [--json]
```

Show effective configuration or file-specific authoring rules and fixes.

| Flag             | Purpose                             |
| ---------------- | ----------------------------------- |
| `--file <value>` | Resolve configuration for one file. |
| `--json`         | Emit machine-readable JSON output.  |

```sh
funkscript config show
```

```sh
funkscript config show --json
```

```sh
funkscript config rules --file src/main.fun --json
```

### `funkscript doctor`

```text
funkscript doctor [--json]
```

Check project prerequisites and FunkScript configuration.

| Flag     | Purpose                            |
| -------- | ---------------------------------- |
| `--json` | Emit machine-readable JSON output. |

```sh
funkscript doctor --json
```

### `funkscript explain`

```text
funkscript explain [topic] [--list] [--json]
```

Display reference documentation, syntax, and examples for a language keyword, construct, effect, or operator.

| Flag     | Purpose                            |
| -------- | ---------------------------------- |
| `--list` | List available topics.             |
| `--json` | Emit machine-readable JSON output. |

```sh
funkscript explain
```

```sh
funkscript explain effect
```

```sh
funkscript explain match
```

```sh
funkscript explain schema
```

```sh
funkscript explain --list
```

### `funkscript doc`

```text
funkscript doc [files or directories...] [--outDir <dir>] [--format <html|markdown|json>] [--open] [--json]
```

Generate documentation and interactive API reference from FunkScript source files and doc comments.

| Flag               | Purpose                                     |
| ------------------ | ------------------------------------------- |
| `--outDir <value>` | Write output to a directory.                |
| `--format <value>` | Choose `html`, `markdown` or `json` output. |
| `--open`           | Open generated documentation in a browser.  |
| `--json`           | Emit machine-readable JSON output.          |

```sh
funkscript doc
```

```sh
funkscript doc src/ --outDir docs/html
```

```sh
funkscript doc --format markdown --outDir docs
```

```sh
funkscript doc --open
```

### `funkscript query`

```text
funkscript query [files or directories...] [--symbol <name>] [--escapes] [--json]
```

Inspect resolved types, Effect<A, E, R> channels, typed holes, or AST escape hatches.

| Flag               | Purpose                               |
| ------------------ | ------------------------------------- |
| `--symbol <value>` | Inspect one symbol.                   |
| `--escapes`        | List raw TypeScript and `js` escapes. |
| `--json`           | Emit machine-readable JSON output.    |

```sh
funkscript query examples/greeter-service.fun --json
```

```sh
funkscript query examples/shapes.fun --escapes
```

### `funkscript pipeline-style`

```text
funkscript pipeline-style <bare|qualified> <file or directory...>
```

Convert pipeline stages while preserving compiler output.

```sh
funkscript pipeline-style bare src/
```

### `funkscript clean`

```text
funkscript clean [--outDir <dir>] [--dry-run] [--json]
```

Remove generated build output, type-view and cache directories (dist/, .funkscript/ and .funkscript-cache/).

| Flag               | Purpose                            |
| ------------------ | ---------------------------------- |
| `--outDir <value>` | Write output to a directory.       |
| `--dry-run`        | List files that would be removed.  |
| `--json`           | Emit machine-readable JSON output. |

```sh
funkscript clean
```

```sh
funkscript clean --outDir build --dry-run
```

```sh
funkscript clean --json
```

### `funkscript help`

```text
funkscript help [command]
```

Show the command overview or per-command usage and examples.

```sh
funkscript help
```

```sh
funkscript help check
```

### `funkscript version`

```text
funkscript version
```

Display the FunkScript version.

Aliases: `-v`, `--version`.

```sh
funkscript version
```
