---
title: Overview
description: What FunkScript is, what it can do today, how the repository is organized, and how to get started.
---

FunkScript is a compact, indentation-based language that compiles to readable TypeScript for the
[Effect](https://effect.website) v4 ecosystem. It is a notation for building typed programs with
Effect, [ts-pattern](https://github.com/gvergnaud/ts-pattern), and
[Mutative](https://github.com/unadlib/mutative): it keeps their semantics and the emitted code
visible, while making effects, schemas, pipelines, pattern matching, and immutable updates less
ceremonial.

FunkScript is not a replacement runtime, package manager, framework, or test runner. The generated
code is ordinary TypeScript that still uses Effect, Vite, Vitest, and npm/pnpm/Bun directly.

**Status:** experimental compiler and tooling under active development.

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h
```

That source compiles to TypeScript built on `Data.TaggedEnum`, `Schema`, and `ts-pattern`. There is
no hidden custom runtime or standard library behind the output, so it stays readable, debuggable,
and portable.

## Core ideas

- **Effect-first:** `effect { ... }` turns `<-` bindings into `Effect.gen` sequencing.
- **Schemas and data:** one `schema` declaration covers records, refinements, tagged unions, and
  type aliases.
- **Expression-oriented control flow:** `match` is exhaustive branching; `when` is the guard.
- **Immutable by default:** use record spreads for updates and explicit `mut` blocks when a
  structural-sharing draft is the clearest tool.
- **Escape hatch, not a second language:** use raw `ts { ... }` blocks when TypeScript is the right
  boundary, and `as { ... }` blocks for AssemblyScript/WebAssembly kernels.

## What works today

- Compile `.fun` and `.funx` sources to TypeScript and TSX.
- Type-check sources with source-mapped diagnostics, including `--json` and `--sarif` output.
- Format FunkScript source and use the formatter through Prettier.
- Run programs locally through the CLI, bundling reachable local imports.
- Use schemas, tagged unions, pattern matching, pipelines, effects, JSX, and services.
- Integrate through the Vite plugin, esbuild and Bun plugins, and the VS Code extension.
- Run `.test.fun` and `.test.funx` tests with `funkscript test`, through Vitest by default or Bun.
- Use the language server for diagnostics, hover, definition, references, rename, completion,
  signature help, code actions, formatting, and inlay hints.
- Enforce project policies such as `noTs`, `effectOnly`, and `barePipelines` with
  `funkscript.config.fun`.
- Embed high-performance WebAssembly kernels written in AssemblyScript with typed call, `.effect`,
  `.raw`, and `.scoped` companions.

The command surface is small and composable: `check`, `fmt`, `build`, `run`, `emit`, `test`, `init`,
`repl`, `lsp`, `doctor`, `explain`, `doc`, `query`, `pipeline-style`, `tsc`, and `clean`. There are no
`dev`, `preview`, or `add` wrappers; use Vite, your framework, and your package manager for those
concerns. The [feature map](../../reference/features/) lists each feature with its status, the
[tooling guide](../../guides/tooling/) covers workflows, and the generated `docs/reference/cli.md` gives
exact syntax.

## Architecture

```text
src/cli/          CLI commands and command catalogue
src/compiler/     Static checking and compilation
src/emitter/      TypeScript and TSX generation
src/formatter/    Formatter and Prettier plugin
src/lsp/          Language Server Protocol support
src/plugins/      Vite, Bun, and esbuild integrations
editors/vscode/   VS Code extension
examples/         Runnable examples, showcases, and applications
docs/             Language, tooling, and generated references
tests/            Compiler, CLI, formatter, LSP, and integration coverage
```

Documentation lives in `docs/`: `docs/syntax.md` is authoritative for language rules,
`docs/tooling.md` covers project usage, and `docs/reference/` holds generated CLI, API, language,
and example references. Run `npm run docs:generate` after changing the CLI catalogue or package
exports; CI runs `npm run docs:check` and fails on stale references.

## Getting started

### Create your first app

```sh
npx funkscript init my-app
cd my-app
npm install
npm start
```

If you scaffolded with FunkScript 0.2.28, use `npm run run` instead of `npm start`.

Open `src/main.fun` and add a name to the list. Run the app again to see the
new greeting, then run `npm test` to check the greeting function.

### Applications and starters

| Example                                                                      | What to explore                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [FunkScript User Login](https://github.com/de-angelov/FunkScript-user-login) | Compare the [Bun](https://github.com/de-angelov/FunkScript-user-login/tree/main/bun) and [Node.js](https://github.com/de-angelov/FunkScript-user-login/tree/main/node) servers. Both render `.funx` pages and share PostgreSQL sessions. |
| [Country Rank 2](https://github.com/de-angelov/country-rank2)                | See how the FunkScript Vite plugin connects React Router loaders in `.fun` to searchable rankings in `.funx`.                                                                                                                            |
| Bun HTTP server                                                              | Run `npx funkscript init my-server --template bun-server`, then `cd my-server`, `bun install` and `bun run dev`. Open [localhost:3000](http://localhost:3000) and edit `src/index.fun`.                                                  |

### Build the compiler from a checkout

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

### In a Node project

Install FunkScript plus the runtime libraries your source imports, then point scripts at explicit
files or directories:

```json
{
  "type": "module",
  "scripts": {
    "check": "funkscript check src",
    "format": "funkscript fmt src --check",
    "start": "funkscript run src/main.fun",
    "build": "funkscript build src/main.fun",
    "dev": "vite",
    "test": "vitest run"
  }
}
```

A typical loop is `check`, `format`, `start`, `dev`, `build`, and `test`. Add the Vite plugin when the
app imports `.fun` modules:

```ts
import { defineConfig } from "vite";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin()],
});
```

For framework tooling that runs outside Vite, enable `types: { include: ["app"] }` in the plugin and
add the generated `.funkscript/types` directory to your `rootDirs`; see the tooling guide for details.

### Next steps

- Read the [syntax guide](../../guides/syntax/) for implemented language rules.
- Read the [tooling guide](../../guides/tooling/) for the CLI, editor, and build integrations.
- Review the [compatibility policy](../../guides/compatibility/) before relying on a construct.
- Browse `examples/` for runnable programs, from `hello.fun` to REST services and JSX apps.
