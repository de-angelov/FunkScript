---
title: Tooling
description: Check, format and test a project, configure the language server and inspect generated TypeScript.
---

The `funkscript` CLI stays small and composable. It does not create a proprietary project
layout or package format, and it does not provide `dev`, `preview`, or `add` — use Vite,
your framework, and your package manager for those.

Run `funkscript --help` for the authoritative command syntax. Browse the [CLI reference](../../reference/cli/) for flags and examples.

## CLI commands

### `check`

Type-check FunkScript sources and report diagnostics.

```sh
funkscript check src
funkscript check src --json          # machine-readable results
funkscript check src --sarif         # SARIF 2.1.0 for CI
funkscript check src --warnings-as-errors
```

`--json` returns `success`, error/warning counts, and diagnostics with source locations,
severity, code, message, explanation, and help text.

### `fmt`

Format or verify `.fun` and `.funx` files.

```sh
funkscript fmt src                   # rewrite files in place
funkscript fmt src --check           # verify, exit nonzero if changes are needed
funkscript fmt 'src/**/*.fun' --diff # print a unified patch
```

Directory and glob scans skip hidden paths, `node_modules`, `.git`, `.funkscript`, `dist`,
`build`, and `coverage`. For editor integrations, pipe source through
`funkscript fmt --stdin --stdin-filepath src/main.fun`; the filepath selects the nearest
formatting config. Add `--check` to check stdin without printing formatted output.

### `build`

Compile FunkScript to JavaScript or TypeScript.

```sh
funkscript build src/main.fun
funkscript build src --watch --outDir dist
funkscript build src/cli/bin.fun --target bun --out dist/cli/bin.js --sourcemap
```

`--watch` type-checks and rebuilds incrementally, writing only after a successful check.
It rejects `--sourcemap`, `--bin`, and `--no-check`. The `bun` target bundles reachable
local imports into an executable file with a shebang; npm imports stay external.

### `run`

Compile and execute an entry file with Node, bundling local imports first.

```sh
funkscript run src/main.fun
funkscript run src/main.fun -- --verbose   # arguments after -- go to the program
```

### `test`

Runs `.test.fun` and `.test.funx` files, and TypeScript tests, through Vitest (default) or
Bun (`--engine bun`). Arguments after the command are forwarded to the test engine:

```sh
funkscript test
funkscript test tests/math.test.fun
funkscript test --watch
funkscript test --engine bun
```

Write tests with the universal helpers from `funkscript/test` (`describe`, `it`, `expect`) so they
run under either engine. Effect tests use `it.effect` from `@effect/vitest`, and `TestClock` makes time
deterministic.

### Scaffolding, documentation, and inspection

- `funkscript init [dir] [--template effect-cli|bun-server|vite-react|vite-solid] [--force]` creates a
  project. `effect-cli` is the default; `new` is an alias. Each scaffold includes an agent skill at
  `.agents/skills/funkscript/SKILL.md`.
- `funkscript doc [files...] [--format html|markdown|json] [--outDir <dir>] [--open]` generates API
  documentation from source and `///` comments. The default output is `docs/api`.
- `funkscript explain [topic] [--list] [--json]` prints the offline reference for a keyword, construct,
  effect, or operator.
- `funkscript query [files...] [--symbol <name>] [--escapes] [--json]` shows resolved types, `Effect`
  channels, typed holes, and escape hatches.
- `funkscript repl` starts an interactive REPL that applies the project's policies.
- `funkscript doctor [--json]` checks the Node version, module mode, config, and source files.
- `funkscript tsc [options]` runs the project's TypeScript compiler and maps diagnostics to `.fun`.
- `funkscript clean [--outDir <dir>] [--dry-run]` removes `dist/`, `.funkscript/` and `.funkscript-cache/`.
- `funkscript lsp --stdio` starts the language server for editors.

Use `funkscript --help` or `funkscript <command> --help` for the exact flags.

## Language server (LSP)

The language server powers editor support for FunkScript:

- **Diagnostics** from the compiler and project policies.
- **Go to definition**, following named re-exports and aliases.
- **Rename** across FunkScript and supported JavaScript/TypeScript imports and re-exports.
- **Hover** with inferred types, TypeScript dependency docs, and `///` FunkScript docs.
- **Completion** for members, pipeline stages after `|>` and `|>>`, and JSX context; **signature help**
  for calls; **inlay hints** for inferred binding, return, and effect-bind types.
- **Code actions** for quick fixes (missing imports, unused imports, missing match arms, error types,
  boolean operators), organize imports, bare or qualified pipeline stages for the stage at the cursor or
  a selection, and conversion to a deferred pipeline (`|>>`).
- **Document and range formatting**, **document and workspace symbols**, and **references**. Range
  formatting applies the project's formatter to the selected line or block.

The server reads the workspace, including unopened files, and prefers unsaved editor
contents. It excludes dependency, build, and generated cache directories. Rename requires a
local workspace and declines when it cannot inspect source, avoid a binding collision, or
account for generated schema companions or dynamic namespace access — review edits before
applying them.

The VS Code extension synchronizes open JavaScript/TypeScript buffers automatically. Other
clients must send `funkscript/interopDocument` notifications (`upsert` on open/change,
`close` on close) so rename can see unsaved interop files.

## Formatter

The formatter accepts `.fun` and `.funx` sources and uses the nearest
`funkscript.config.fun` above each file:

```funkscript
export config = {
  format: {
    indentSize: 4
    lineWidth: 80
    pipelineStyle: "qualified"
  }
}
```

`indentSize` ranges from 1 to 8 and defaults to 2. `lineWidth` ranges from 40 to
240 and defaults to 100. The formatter uses the width as a target for records,
lists, and pipelines. `pipelineStyle` accepts `"bare"` (the default) and `"qualified"`.

The CLI, language server, and `funkscript/prettier` plugin use the same project
settings. Project indentation takes precedence over the editor tab size and
Prettier's `tabWidth`.

## Recommended workflow

1. `funkscript check <path>` — catch type and policy errors.
2. `funkscript fmt <path>` — format, then `funkscript fmt <path> --check` in CI.
3. `funkscript run <entry>` — run locally during development.
4. `funkscript test` — run FunkScript and TypeScript tests (Vitest by default, or `--engine bun`).
5. `funkscript build <entry>` — produce output for deployment.

In `package.json`, point scripts at explicit files or directories:

```json
{
  "type": "module",
  "scripts": {
    "check": "funkscript check src",
    "format": "funkscript fmt src",
    "format:check": "funkscript fmt src --check",
    "run": "funkscript run src/main.fun",
    "build": "funkscript build src/main.fun",
    "dev": "vite",
    "test": "vitest run"
  }
}
```

For web apps, the FunkScript Vite plugin compiles `.fun`/`.funx` in memory during
development and production builds; relative `.js` imports fall back to matching `.fun` and
`.funx` files. For tools that run outside Vite, enable the generated TypeScript view with
`funkscriptPlugin({ types: { include: ["app"] } })` and add `.funkscript/types` to `rootDirs`.
The view exposes exported types, including generated `fromTs` schema types, to
`import type { User } from "./model.fun"` consumers.

Bun and esbuild projects use `funkscript/bun` (or `funkscript/bun/preload`) and `funkscript/esbuild`.
All three plugins accept the same project policy options, and `serverBoundary` keeps `*.server`
modules out of client bundles.

## Project configuration

See [Project configuration](../../reference/configuration/) for formatting,
folder policies, authoring rules and comparing changes against Git.
