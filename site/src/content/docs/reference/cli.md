---
title: "CLI Reference"
description: "The generated funkscript command catalogue, with usage lines and short examples for each command."
---

:::note[Generated from the repository]
This page is generated from [`docs/reference/cli.md`](https://github.com/de-angelov/FunkScript/blob/main/docs/reference/cli.md) and may change with releases. Edit the repository source and regenerate rather than editing this page.
:::

FunkScript CLI. This page is generated from [the CLI command catalogue](https://github.com/de-angelov/FunkScript/blob/main/src/cli/commands.ts).

## Commands

### `funkscript build`

```text
funkscript build <file.fun|file.funx...> [--target bun] [--out <file>] [--outDir <dir>] [--sourcemap] [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--bin] [--watch] [--engine <auto|bun|esbuild>] [--fast]
```

Build FunkScript files to TypeScript or TSX in dist/ by default, or bundle one entry and its local modules as a Bun executable.

```sh
funkscript build src/Button.funx --sourcemap
```

```sh
funkscript build src/cli/bin.fun --target bun --out dist/cli/bin.js
```

### `funkscript emit`

```text
funkscript emit <file.fun|file.funx> [--out <file.ts|file.tsx>] [--sourcemap] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--bin]
```

Compile one FunkScript file to TypeScript or TSX.

```sh
funkscript emit src/main.fun --out src/main.ts --sourcemap
```

### `funkscript check`

```text
funkscript check [file.fun|file.funx...] [--fix] [--idiomatic] [--json|--sarif] [--warnings-as-errors] [--against <git-ref>] [--accept-change <id>] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure]
```

Statically type-check files with the TypeScript API, optionally fix formatting and pipeline styles, and emit machine-readable diagnostics.

```sh
funkscript check examples/shapes.fun
```

```sh
funkscript check src/ --fix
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
funkscript run <file.fun|file.funx> [--no-check] [--no-ts] [--no-global-this] [--bare-pipelines] [--no-deep-destructure] [--engine <auto|bun|esbuild>] [--fast] [-- arg... ]
```

Bundle and run a FunkScript program and its local imports with Node.js.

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

```sh
funkscript lsp --stdio
```

### `funkscript fmt`

```text
funkscript fmt <file|directory|glob...> [--check|--diff] | fmt --stdin [--check|--diff] [--stdin-filepath <path>]
```

Format FunkScript files, directories or globs; check formatting, show a unified diff, or format source from standard input.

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

```sh
funkscript doctor --json
```

### `funkscript explain`

```text
funkscript explain [topic] [--list] [--json]
```

Display reference documentation, syntax, and examples for a language keyword, construct, effect, or operator.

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

Remove generated build output and type-view directories (dist/ and .funkscript/).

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
