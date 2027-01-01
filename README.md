<p align="center">
  <img src="https://raw.githubusercontent.com/de-angelov/FunkScript/main/site/src/assets/hero-logo.svg" alt="FunkScript hexagonal pipe logo with retro sunset" width="240">
</p>

<h1 align="center">FunkScript</h1>

<p align="center">
  <img alt="Status: experimental" src="https://img.shields.io/badge/status-experimental-B33A6E?style=flat-square">
  <img alt="npm version" src="https://img.shields.io/npm/v/funkscript?style=flat-square&color=7E36B2">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-401E50?style=flat-square">
  <img alt="Effect ^4.2.1" src="https://img.shields.io/badge/Effect-%5E4.2.1-2A7F80?style=flat-square">
</p>

> A compact, indentation-based language that compiles to readable TypeScript for the Effect v4 ecosystem.

FunkScript is a notation for building typed TypeScript programs with [Effect](https://effect.website),
[ts-pattern](https://github.com/gvergnaud/ts-pattern), and [Mutative](https://github.com/unadlib/mutative).
It keeps their semantics and emitted code visible, while making effects, schemas, pipelines, pattern
matching, and immutable updates less ceremonial.

**Status:** experimental compiler and tooling under active development.
See the [1.0 readiness plan](docs/roadmap-1.0.md) for the stable-surface contract,
remaining work, and release gates.

<!-- GENERATED: project-facts -->
## Generated project facts

- Package: `funkscript` `0.6.4`
- Runtime: Effect `^4.2.1`
- Source extensions: `.fun`, `.funx`
- Example source files: 31

The exact command surface is generated from the implementation in the [CLI reference](docs/reference/cli.md). The keyword and operator index used by editor hover help is generated in the [language index](docs/reference/language.md).
<!-- /GENERATED: project-facts -->

## Why FunkScript?

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h
```

That becomes ordinary TypeScript built on `Data.TaggedEnum`, `Schema`, and `ts-pattern`.
The output remains readable and debuggable. JavaScript interop uses a small shared
`funkscript/js` runtime adapter, so projects using that feature need the FunkScript package
available at runtime.

The package and CLI are named `funkscript`. Projects use `funkscript.config.fun`
and the VS Code settings use the `funkscript.` prefix.

## Create your first app

```sh
npx --yes funkscript@latest init my-app
cd my-app
npm install
npm start
```

The `@latest` tag avoids reusing an older cached starter. To pin the release
shown in the documentation header, replace `@latest` with that version.
If you scaffolded with FunkScript 0.2.28, use `npm run run` instead of `npm start`.

Open `src/main.fun` and add a name to the list. Run the app again to see the
new greeting, then run `npm test` to check the greeting function.

## Working with a coding agent

Start with the [agent workflow](docs/agents.md) for a starter task, a real JSON
diagnostic and a typed recovery example. Every template includes the
[authoring skill](.agents/skills/funkscript/SKILL.md) and focused skills for
domain modeling, functional refactoring and data access. For chat tools, share
[llms.txt](https://denisangelov.xyz/FunkScript/llms.txt) to find the relevant source.

## Applications and starters

| Example | What to explore |
| --- | --- |
| [RealWorld Conduit](https://github.com/de-angelov/realworld-funkscript) | Run a publishing app with an Effect API, SQLite, server-rendered pages and an Effect UI SPA. [Trace an article request](https://denisangelov.xyz/FunkScript/guides/applications/#realworld-conduit). |
| [FunkScript User Login](https://github.com/de-angelov/FunkScript-user-login) | Compare the [Bun](https://github.com/de-angelov/FunkScript-user-login/tree/main/bun) and [Node.js](https://github.com/de-angelov/FunkScript-user-login/tree/main/node) servers. Both render `.funx` pages and share PostgreSQL sessions. |
| [Country Rank 2](https://github.com/de-angelov/country-rank2) | See how the FunkScript Vite plugin connects React Router loaders in `.fun` to searchable rankings in `.funx`. |
| Bun HTTP server | Run `npx funkscript init my-server --template bun-server`, then `cd my-server`, `bun install` and `bun run dev`. Open [localhost:3000](http://localhost:3000) and edit `src/index.fun`. |

## What works today

The [feature coverage map](docs/feature-coverage.md) lists every feature with its status and source.
In brief:

- **Language:** `.fun` sources and `.funx` JSX; `schema` records, refinements, tagged unions, and
  `error` declarations; bare pipelines (`|>`, `|>>`, `|> match`, `|> catch` with tagged arms and
  optional final catch-all) across Effect, Option, Result, Array, String, and inline Schema
  combinators (`|> optionalKey`, `|> NullOr`, `|> check(makeFilter(...))`); `effect` blocks with
  `par`, `retry`, channels, and direct `Service.method(...)` accessors; immutable data with deep
  dot-path updates and `mut` drafts; typed holes (`???`).
- **Escapes and interop:** `ts { }` and `as { }` (AssemblyScript/WebAssembly) blocks, imported
  TypeScript schemas (`Name = fromTs(Type)`), the `js` operator,
  `funkscript/schema` with [Zod](https://github.com/de-angelov/FunkScript/blob/main/docs/interop-zod.md)
  and [Valibot](https://github.com/de-angelov/FunkScript/blob/main/docs/interop-valibot.md)
  adapters, and `funkscript/record` and `funkscript/callback` helpers.
- **CLI:** `build`, `emit`, `run`, `check` (`--watch`, `--json`, `--sarif`, `--fix`, `--against`),
  `fmt`, `test`, `init` with four templates, `repl`, `lsp`, `doctor`, `explain`, `doc`, `query`,
  `pipeline-style`, `tsc`, `clean`, and `version`.
- **Build and editor integrations:** Vite, Bun, and esbuild plugins; Bun executable builds; watch
  builds and warm `check --watch`; project policies in `funkscript.config.fun`; the generated
  TypeScript type view; and the VS Code extension.
- **Language server:** diagnostics, hover, go to definition, references, rename, symbols,
  completion (including pipeline stages and `|> catch` error tags), signature help, code actions
  (including fill-missing `match` and `catch` arms), document and range formatting, folding,
  selection ranges, document highlights, and inlay hints.

Not available or still planned: a browser playground and
`dev`/`preview`/`add` wrappers (use Vite and your package manager).

Local modules can be imported by their source paths, for example
`import { User } from "./user.fun"`, `import { Page } from "./page.funx"`,
or `import { helper } from "./helper.ts"`. When emitting TypeScript, these
paths become `.js` specifiers for the compiled JavaScript modules. Existing
`.js` specifiers are also supported.

The exact CLI surface is generated from the implementation: see the [CLI reference](docs/reference/cli.md).
Package entry points are likewise generated in the [API reference](docs/reference/api.md).
For language rules accepted by the compiler, [the syntax guide](docs/syntax.md) is authoritative;
sections marked **Planned** describe future work. The generated [language catalogue](docs/reference/language.md)
comes from `src/lsp/docs.ts` and supplies editor hover help.

## Installation

Install FunkScript in a project:

```sh
npm install -D funkscript
```

For a global `funkscript` command, run this from any directory.

```sh
npm install -g funkscript
```

FunkScript targets the Effect v4 ecosystem, so projects also need `effect` and the
relevant `@effect/*` packages; see the generated [API reference](docs/reference/api.md)
for package entry points.

## Build the compiler from a checkout

```sh
git clone https://github.com/de-angelov/FunkScript.git
cd FunkScript
npm ci
npm run build

# Inspect the commands compiled from the current source.
node dist/cli/index.js --help

# Run a small example.
node dist/cli/index.js run examples/hello.fun
```

Use `npm run docs:generate` after changing the CLI catalogue or package exports. CI runs
`npm run docs:check` and fails if generated references are stale.

For npm releases and trusted publishing setup, see [Publishing FunkScript](docs/npm-publishing.md).

## Core ideas

- **Effect-first:** `effect { ... }` turns `<-` bindings into `Effect.gen` sequencing, `par { ... }`
  runs bounded concurrent fibers, `Service.method(...)` resolves services directly, and `|> catch`
  recovers tagged errors (with an optional final catch-all arm).
- **Bare pipelines and minimal imports:** `|>` resolves companion operations (`Array`, `Effect`,
  `Option`, `Result`, `String`, `Schema`, etc.) from the receiver type, with `Effect`, `Option`,
  and `Result` types built in.
- **Schemas and data:** one `schema` declaration covers records, refinements, tagged unions,
  error unions, and type aliases, and bare inline combinators (`|> optionalKey`, `|> NullOr`,
  `|> check(makeFilter(...))`) compose schemas in expressions without raw `Schema.*` boilerplate.
- **Expression-oriented control flow:** `match` is exhaustive branching with `when` guards. Value
  constructors stay explicitly qualified (`Option.some`, `Result.succeed`), while patterns stay
  short (`| Some(v) =>`, `| None =>`).
- **Immutable by default:** use record spreads, deep dot-path updates, and explicit `mut` blocks
  when a structural-sharing draft is the clearest tool.
- **Escape hatch, not a second language:** use explicit raw `ts` / `as` blocks and `js` interop
  when TypeScript or JavaScript is the right boundary.

For the current, verified contract and runnable source examples, read the
[documentation map](docs/README.md).

## Examples

<!-- GENERATED: example-inventory -->
| [`examples/assemblyscript-numeric.fun`](examples/assemblyscript-numeric.fun) | `FunkScript` |
| [`examples/assemblyscript-primes.fun`](examples/assemblyscript-primes.fun) | `FunkScript` |
| [`examples/bank-account.fun`](examples/bank-account.fun) | `FunkScript` |
| [`examples/crypto-password.fun`](examples/crypto-password.fun) | `FunkScript` |
| [`examples/fibonacci.fun`](examples/fibonacci.fun) | `FunkScript` |
| [`examples/github-api-client.fun`](examples/github-api-client.fun) | `FunkScript` |
| [`examples/greeter-service.fun`](examples/greeter-service.fun) | `FunkScript` |
| [`examples/hello.fun`](examples/hello.fun) | `FunkScript` |
| [`examples/http-forms-cookies.fun`](examples/http-forms-cookies.fun) | `FunkScript` |
| [`examples/js-nullish.fun`](examples/js-nullish.fun) | `FunkScript` |
| [`examples/js-ts-interop.fun`](examples/js-ts-interop.fun) | `FunkScript` |
| [`examples/markdown-task-manager.fun`](examples/markdown-task-manager.fun) | `FunkScript` |
| [`examples/order-fulfillment.fun`](examples/order-fulfillment.fun) | `FunkScript` |
| [`examples/pipeline-helpers.fun`](examples/pipeline-helpers.fun) | `FunkScript` |
| [`examples/raw-strings.fun`](examples/raw-strings.fun) | `FunkScript` |
| [`examples/reactive-widget.funx`](examples/reactive-widget.funx) | `FunkScript JSX` |
| [`examples/regex.fun`](examples/regex.fun) | `FunkScript` |
| [`examples/rest-api-server.fun`](examples/rest-api-server.fun) | `FunkScript` |
| [`examples/schema-derivation.fun`](examples/schema-derivation.fun) | `FunkScript` |
| [`examples/service-shape.fun`](examples/service-shape.fun) | `FunkScript` |
| [`examples/shapes.fun`](examples/shapes.fun) | `FunkScript` |
| [`examples/solid-demo/app.funx`](examples/solid-demo/app.funx) | `FunkScript JSX` |
| [`examples/sql-tagged-templates.fun`](examples/sql-tagged-templates.fun) | `FunkScript` |
| [`examples/sqlite-repository.fun`](examples/sqlite-repository.fun) | `FunkScript` |
| [`examples/tailrec.fun`](examples/tailrec.fun) | `FunkScript` |
| [`examples/todo-dashboard.funx`](examples/todo-dashboard.funx) | `FunkScript JSX` |
| [`examples/todo-http.fun`](examples/todo-http.fun) | `FunkScript` |
| [`examples/todo-service.fun`](examples/todo-service.fun) | `FunkScript` |
| [`examples/ts-schema-validation.fun`](examples/ts-schema-validation.fun) | `FunkScript` |
| [`examples/typed-recovery.fun`](examples/typed-recovery.fun) | `FunkScript` |
| [`examples/user-login-domain.fun`](examples/user-login-domain.fun) | `FunkScript` |
<!-- /GENERATED: example-inventory -->

## Development

```sh
npm ci
npm run build
npm run fmt:check
npm run prettier:check
npm test -- --reporter=basic
```

For the CI-equivalent local gate, run `npm run pr:check`. It builds, verifies generated docs,
checks formatting, and runs the test suite. The GitHub workflow uses the same order and rejects
stale generated references.

## Project map

```text
src/cli/          CLI commands and command catalogue
src/compiler/     Static checking and compilation
src/emitter/      TypeScript and TSX generation
src/formatter/    Formatter and Prettier plugin
src/lsp/          Language Server Protocol support
src/plugins/      Vite, Bun, and esbuild plugins, server-boundary, and type-view
editors/vscode/   VS Code extension
examples/         Runnable examples, showcases, and applications
docs/             Language, tooling, and generated references
tests/            Compiler, CLI, formatter, LSP, and integration coverage
```

## Documentation

- [Hosted documentation](https://denisangelov.xyz/FunkScript/) — the Astro/Starlight site for guides and generated references.
- [Feature coverage map](docs/feature-coverage.md) — every feature, its status (shipped, partial, planned), and its source.
- [CLI reference](docs/reference/cli.md) — generated from the command catalogue.
- [Package entry points](docs/reference/api.md) — generated from `package.json` exports.
- [Language syntax guide](docs/syntax.md) — authoritative reference for implemented language rules; planned material is labeled.
- [Language catalogue](docs/reference/language.md) — generated from `src/lsp/docs.ts` and used for language-server hover help.
- [Example inventory](docs/reference/examples.md) — generated from the runnable example tree.
- [Documentation map](docs/README.md) — separates current verified docs from proposals/history.
- [Tooling guide](docs/tooling.md) — use FunkScript in a normal Node project.
- [Language compatibility policy](docs/compatibility.md) — compatibility guarantees, deprecation lifecycle, and pipeline ambiguity policy.
- [CI and release operations](docs/ci-release.md) — maintainer workflow.

## High-Performance WebAssembly Kernels (AssemblyScript)

A top-level `as { ... }` block embeds high-performance WebAssembly routines written in [AssemblyScript](https://www.assemblyscript.org/). Exported functions are compiled to WebAssembly at FunkScript compile time and exposed locally as typed TypeScript functions:

```funkscript
as { export function square(value: f64): f64 { return value * value; } }

export result = square(12)
export safeResult = square.effect(12)
```

### Capabilities & Ergonomics

- **Rich Data Boundary:** Supports numeric primitives (`i32`, `u32`, `i64`, `u64`, `f32`, `f64`), booleans, strings, typed arrays (`Float64Array`, etc.), classes with nested struct fields, and multi-value return tuples (`[f64, f64]`).
- **128-bit SIMD Support:** Vector instructions (`v128`, `f64x2`, `f32x4`, `i32x4`) are enabled out of the box for SIMD-accelerated math routines.
- **Zero-Copy Memory Chaining:** The `.raw(...)` method allows chaining Wasm kernel calls with zero linear-memory reallocations using `WasmHandle<T>` pointers.
- **Managed Scope Lifecycle:** The `.scoped(...)` companion integrates seamlessly with Effect `Scope`, automatically releasing and resetting Wasm linear memory on scope completion or fiber interruption.
- **Dual Execution Modes:** Direct synchronous calls `fn(...)` provide maximum throughput; lazy `fn.effect(...)` companions validate inputs and return Effects with typed error channels (`WasmInputError`, `WasmTrapError`, `WasmInitializationError`).

See [examples/assemblyscript-numeric.fun](examples/assemblyscript-numeric.fun) and [examples/assemblyscript-primes.fun](examples/assemblyscript-primes.fun) for runnable programs.

## Scope and non-goals

FunkScript is not a replacement runtime, package manager, or bundler framework. Use the
TypeScript ecosystem directly for those concerns: Effect for runtime services, Vite or
Bun/esbuild for web development, and npm/pnpm/Bun for packages. The CLI does not
currently provide `dev`, `preview`, or `add` (`init`/`new`, `test`, and `doctor` are
implemented).

## License

FunkScript is licensed under the [MIT License](LICENSE).
