---
title: Tooling
---

The `funkscript` CLI stays small and composable. It does not create a proprietary project
layout or package format, and it does not provide `dev`, `preview`, or `add` — use Vite,
your framework, and your package manager for those.

Run `funkscript --help` for the authoritative command syntax. The full reference lives in
`docs/tooling.md`.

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
- `funkscript clean [--outDir <dir>] [--dry-run]` removes `dist/` and `.funkscript/`.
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
  format: { indentSize: 2, lineWidth: 100 }
}
```

`indentSize` ranges from 1 to 8 (default 2) and `lineWidth` from 40 to 240 (default 100).
The width is a target for records, lists, and pipelines, not a hard limit. Project
indentation overrides the editor's tab size. The CLI `fmt` command and the language server
share the same configuration.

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

Bun and esbuild projects use `funkscript/bun` (or `funkscript/bun/preload`) and `funkscript/esbuild`.
All three plugins accept the same project policy options, and `serverBoundary` keeps `*.server`
modules out of client bundles.

## Project configuration

```funkscript
export config = {
  format: { pipelineStyle: "bare", lineWidth: 100 }
  rules: {
    maxMatchDepth: 2
    barePipelines: ["app/domain"]
    noDeepDestructure: ["app/domain"]
    allowEarlyReturns: false
    allowHoles: ["drafts"]
  }
  boundaries: {
    noTs: ["app/domain", "app/services"]
    noGlobalThis: true
    effectOnly: ["app/domain"]
  }
  compiler: { modularEffectImports: false }
}
```

Run these commands from the project root. `show` includes defaults and
directory lists. Add `--file` to resolve those lists for a specific file,
even before creating it. `rules` gives an agent the active restrictions,
diagnostic codes, fixes and a verification command. The separate `suggestions`
list contains optional review steps.

```sh
funkscript config show
funkscript config show --file app/domain/model.fun --json
funkscript config rules --file app/domain/model.fun --json
```

The default `rules.maxMatchDepth` is `2`. An outer match counts as one.
Entering an arm body adds one level, and each function starts over.
Set `1` for the previous strict limit or `0` for unlimited depth.
A `catch` arm adds a level, but the `catch` itself is exempt.
The same limits apply to `tailrec` functions.

Older flat keys remain valid. Declare each setting once. For example, using
both `maxMatchDepth` and `rules.maxMatchDepth` is an error. Keep `entry` at
the top level. In the report, `entry: null` indicates automatic entry detection
and `maxDestructureDepth: null` indicates no configured depth limit.

Use `funkscript check app/ --no-ts` in CI to reject TypeScript and AssemblyScript escapes
inside audited directories. Project-wide rules such as `noTs`, `noGlobalThis`,
`barePipelines`, `noDeepDestructure`, and `effectOnly` are configured in
`funkscript.config.fun` and applied by `check`, `build`, `run`, the LSP, and the plugins.

### Optional authoring rules

Add `strict: true` inside `rules` to enable twelve project-wide warnings. Each
rule accepts `"off"`, `"warning"` or `"error"`. Explicit settings win.
You can also enable individual rules with `strict` omitted.

```funkscript
export config = {
  rules: {
    strict: true
    requireExplicitExports: "error"
    noWildcardMatch: "off"
    maxParameters: 4
    maxPipelineLength: { limit: 6, severity: "error" }
  }
}
```

| Rule                     | What the checker reports                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noOrDie`                | Direct `Effect.orDie` calls and pipeline stages that convert failures into defects.                                                                                                                |
| `noSwallowedErrors`      | `Effect.ignore` and broad `catch`, `catchAll` or `catchCause` callbacks that directly return `Effect.succeed` or `Effect.void` without referencing the failure. Tagged recovery stays allowed.     |
| `noUnusedBindings`       | Unused private and local binding declarations. Prefix intentional discards with `_`.                                                                                                               |
| `requireExplicitExports` | Exported function expressions without a return annotation or binding type.                                                                                                                         |
| `noWildcardMatch`        | Top-level wildcard arms in value matches. Guards in subjectless matches and `catch` defaults are allowed.                                                                                          |
| `requireTailrec`         | Direct self-calls in named functions missing `tailrec`. The compiler always validates annotated functions.                                                                                         |
| `noConsole`              | Direct references to global `console` or `globalThis.console` in FunkScript. Raw escapes are opaque.                                                                                               |
| `preferOption`           | Explicit `JSOptional` and `JSNullish` types, including interop signatures. Keep this off if the project needs those signatures.                                                                    |
| `requireTypedErrors`     | String or number literals passed to `Effect.fail` and explicit broad `Unknown`, `String`, `Number` or `Boolean` error types, including union members. Aliases and inferred types are not expanded. |
| `maxFunctionLength`      | More than 50 source lines from function start through end.                                                                                                                                         |
| `maxParameters`          | More than 5 function parameters.                                                                                                                                                                   |
| `maxPipelineLength`      | More than 8 stages after the initial value.                                                                                                                                                        |

For the last three rules a positive integer sets a warning limit. Use a
record with `limit` and `severity` to set both. A severity alone uses the
built-in limit. Existing depth settings are independent of `strict`.

The twelve checks default to off. With no opt-in, literal failures keep the
existing `FS_UNTYPED_ERROR` warning. Setting `requireTypedErrors` explicitly
or enabling `strict` gives this rule control of that warning too.

Run `funkscript check --json` for diagnostics. Warnings allow a successful
check unless you pass `--warnings-as-errors`. These checks run during type
checking. Emit-only transforms and commands that skip checks cannot enforce
them.

### Compare a change with Git

```sh
funkscript check src --against origin/main --json
```

`--against` compares a locally available commit with the working tree,
including uncommitted changes. It never checks out the ref. Pass a directory
to catch deleted files and untracked additions there. With no paths the
command checks `src` if present on either side, otherwise the project root.
The current sources must pass type checking first. In JSON, check
`comparison.completed` before relying on the comparison.

These three rules run only with `--against`. They default to `"warning"`
regardless of `strict`. Set individual entries under `rules` to `"error"`
for CI or `"off"` to skip them. `--warnings-as-errors` also applies.

| Rule                    | What changes trigger a diagnostic                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `preservePublicApi`     | An exported name disappears from a file, or its kind or displayed type changes. New exports are allowed.                                                     |
| `preserveErrorChannels` | An existing export gains, loses or changes its top-level Effect error channel, including a function returning an Effect.                                     |
| `noNewEscapes`          | Added or edited raw TypeScript or `js` interop, including duplicate occurrences. Moving an unchanged escape within the same declaration and file is allowed. |

The checker compares type strings from the query engine. A parameter rename
can trigger review, and changes behind an unchanged alias can be missed.
Both snapshots use the installed dependencies and current TypeScript settings.
File renames count as removals and additions. Escape comparisons use the
full source span, so edits inside an escape can trigger review even when
behavior stays the same.

Each JSON finding includes `symbol`, `before`, `after` and `changeId`.
After reviewing an intentional change, pass its exact ID with
`--accept-change <id>`. Use a comma-separated list for multiple findings.
The CLI rejects unmatched IDs and lists accepted IDs in `comparison.accepted`.
An acknowledgement applies only to that invocation.
