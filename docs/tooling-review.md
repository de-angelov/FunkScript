# FunkScript tooling review: what to improve next

**Status:** Historical review snapshot (`0.2.3`), updated with `0.2.7` status notes. The recommendations
below do not define current language or CLI behavior; see [`docs/reference/cli.md`](reference/cli.md)
and [`docs/tooling.md`](tooling.md) for the current contract.

**Reviewed:** `/root/funkscript` at commit `348d686` (package `0.2.3`), 2026-11-22 (status updated for `0.2.7`).

**Scope:** Project workflow, CLI, formatter, diagnostics, LSP, documentation generation,
incremental builds, and developer onboarding. Language semantics and runtime behavior are out of
scope except where they affect tooling.

**Secondary checkout:** `/root/funkscript-pipeline` is a shallow clone at `887868a`, five commits
behind the main checkout, with an uncommitted `src/tooling/pipeline-style.ts`. It is not a separate
project. If it is intentional, convert it to a Git worktree; otherwise remove it to avoid reviewing
or building stale code.

---

## Executive summary

FunkScript's **language tooling is already strong**. The compiler has spans, source maps, stable
diagnostic codes, explanations, and suggested fixes. The LSP covers diagnostics, hover,
completion, definition, references, rename, and formatting. The formatter has a Prettier plugin.
Project policies (`noTs`, `noGlobalThis`, `barePipelines`, `maxDestructureDepth`, `effectOnly`) are ahead
of most young languages. Incremental watch builds, benchmarks, conformance tests, and a package
smoke test are in place.

The weak layer was **project tooling** in that 0.2.3 snapshot. Elixir and Gleam are project-oriented toolchains: they scaffold, format, test, document, and build a project as a unit. Subsequent releases up to `0.2.7` shipped graph-aware `build` (`dist/` default, `--engine auto|bun|esbuild`) and `run`, unified version/help/flags (`CLI_COMMANDS`), project-wide `fmt`, `check --json`/`--sarif`/`--warnings-as-errors`, `explain`, `query`, `init` (`new`), `test`, `doctor`, `doc`, `clean`, and LSP signature help, inlay hints, and `|>>` refactoring; `dev`, `preview`, and `add` remain unimplemented.

The most urgent fixes are not new language features. They are:

1. Make `build` and `run` understand the local module graph.
2. Preserve relative output paths and fail on collisions.
3. Make version, help, and flag parsing a single contract.
4. Load one project config from every entry point.
5. Make diagnostics consumable by CI (`--json`, `--sarif`, `--warnings-as-errors`, `--explain`).
6. Add project-wide `fmt`, `doctor`, and `clean`.
7. Add `new` and `test`, the two biggest onboarding gaps.

---

## What is already strong

- **Compiler diagnostics:** `TypeCheckDiagnostic` carries `diagnosticCode`, `explanation`,
  `suggestedAction`, `category`, `code`, and a source frame. The diagnostics table in
  [`syntax.md`](syntax.md) documents many `FS_*` codes.
- **Source maps and spans:** every AST node carries a span, and emitted TypeScript is mapped back
  to `.fun`/`.funx` for diagnostics and stack traces.
- **LSP:** diagnostics, hover, completion, signature help (`src/lsp/signature-help.ts`), inlay hints (`src/lsp/inlay-hints.ts`), definition, references, prepare-rename, rename, document/workspace symbols, formatting, and code actions (including pipeline-style conversion and `Convert to deferred pipeline (|>>)`).
- **Formatter:** canonical printer plus a Prettier plugin; format-on-save defaults in the VS Code
  extension.
- **Project policies:** `funkscript.config.fun` supports `noTs`, `noGlobalThis`,
  `barePipelines`, `maxDestructureDepth`, `effectOnly`, and formatter width/indent settings.
- **Incremental builds:** `funkscript build --watch` uses an `IncrementalBuildSession`, package
  fingerprints, and dependency keys.
- **Verification:** conformance/golden fixtures, example-app builds, language-contract tests,
  generated reference docs, a CI gate, and a packed-consumer smoke test.
- **Real consumers:** `country-rank2` uses the Vite plugin and `funkscript tsc` in a React Router
  app; `slopboss2` uses `funkscript check`, `funkscript build`, and JSON entry-module configuration.

This foundation is better than most young languages have. The recommendations below are about
finishing the toolchain, not repairing the compiler.

---

## P0 — correctness and trust

### 1. `build` and `run` do not understand the module graph _(Shipped by `0.2.7`)_

**Evidence.** `check` follows local imports through `collectCliFiles`
(`src/cli/typecheck.ts`), but `build` and `run` do not.

```sh
# src/lib.fun is imported by src/main.fun, but only main.ts is emitted.
funkscript build src/main.fun --outDir out
# ✓ Built out/main.ts

# run copies only the entry file into .funkscript-cache.
funkscript run src/main.fun
# ERR_MODULE_NOT_FOUND ... .funkscript-cache/lib.js
```

**Why it matters.** A project tool must compile the project graph. `gleam build` and `mix compile`
do this. FunkScript's current behavior works only for single-file programs or for directory builds
that happen to include every local file.

**Recommendation.**

- Reuse `collectCliFiles` (or a shared graph collector) in `build` and `run`.
- Emit every reachable `.fun`/`.funx` file, not just the entry file.
- For `run`, use the Vite/Bun loader or bundle with esbuild into a temporary directory with source
  maps, so relative imports resolve.
- Pass program arguments after `--`: `funkscript run src/main.fun -- arg1 arg2`.

### 2. `--outDir` flattens paths and silently overwrites _(Shipped by `0.2.7`)_

**Evidence.** `src/cli/index.ts` computes `path.basename(filePath, path.extname(filePath))`, so
two files with the same basename collide.

```sh
funkscript build src/a/main.fun src/b/main.fun --outDir out --no-check
# ✓ Built out/main.ts
# ✓ Built out/main.ts   # second silently wins
```

**Why it matters.** Real layouts have `src/cli/main.fun` and `src/orchestrator/main.fun`. Flattening
also makes consumer layouts like `slopboss2`'s `src/cli` + `src/orchestrator` imports
unrepresentable in `dist/`. Watch mode already detects collisions (`src/cli/build-watch.ts`);
non-watch mode should behave the same way.

**Recommendation.**

- Compute output paths relative to a source root: `src/a/main.fun` → `dist/a/main.ts`.
- Detect duplicate destinations before writing and fail with the list of conflicting inputs.
- Align watch mode and one-shot builds on the same layout function.

### 3. Inconsistent output defaults _(Shipped by `0.2.7`: `build` defaults to `dist/`)_

**Evidence (0.2.3 snapshot).** Non-watch `build` wrote `.ts` next to `.fun`; watch mode defaulted to `dist/`
(`src/cli/index.ts`). In `0.2.7`, one-shot `build` defaults to `dist/` (`src/cli/build.ts`).

**Why it matters.** Generated TypeScript in the source tree pollutes the repository, can be picked
up by `--no-ts` audits, and differs between `build` and `build --watch`.

**Recommendation.** Default one-shot `build` to `dist/`; keep `emit` as the file-level
stdout/next-to-source command. If backward compatibility matters, add `--outDir .` explicitly.

### 4. Version, help, and flags are not a single contract _(Shipped by `0.2.7`)_

**Evidence (0.2.3 snapshot).**

```sh
funkscript --version
# funkscript 0.1.0        # package.json was 0.2.3 (0.2.7 now reads FUNKSCRIPT_VERSION from src/version.ts)

funkscript help fmt
# printed global help, not fmt help (now dispatches command help from CLI_COMMANDS)

funkscript check file.fun --json
# --json was silently ignored (now validated and supported)
```

In `0.2.3`, hardcoded `0.1.0` appeared in `src/cli/index.ts`, `src/cli/repl.ts`, and `src/lsp/server.ts`.
Flag parsing was ad hoc. `0.2.7` centralizes `CLI_COMMANDS` and `validateCliArgs` in `src/cli/commands.ts`
and reads `FUNKSCRIPT_VERSION` from `src/version.ts`.

**Why it matters.** A toolchain should have one source of truth for its version, help text, and
flags. Elixir/Mix and Gleam expose a typed command surface; FunkScript should too.

**Recommendation.**

- Generate a version constant from `package.json` at build time, or read it once at runtime.
- Put flag specifications in `src/cli/commands.ts` next to `CLI_COMMANDS`, and parse once.
- Support `funkscript help <command>` and `funkscript <command> --help`.
- Reject unknown flags with a non-zero exit code and a suggestion.
- Support `--` to separate command flags from program arguments.

### 5. Project config is split and not applied everywhere

**Evidence.** There are two config surfaces:

- `funkscript.config.fun` for policies and formatting (`src/compiler/project-config.ts`).
- A JSON project file for `entry` modules (`src/compiler/check.ts`).

`docs/tooling.md` documents only the first. It also states that `tsc`, the REPL, and the language
server do not load project policy. Consumer `slopboss2` already uses JSON to configure entry
modules.

**Why it matters.** The editor, CLI, and CI can disagree about `noTs`/`effectOnly`, which undermines
the "same errors everywhere" guarantee that Elixir/Gleam users expect.

**Recommendation.**

- Merge `entry` into `funkscript.config.fun` and retire the JSON project file.
- Load the config from every entry point: `check`, `build`, `emit`, `run`, `tsc`, the REPL, and the
  LSP.
- Add project metadata needed by the toolchain: `source`, `outDir`, `entry`, `test`, `docs`,
  `include`, `exclude`.
- Validate a FunkScript compiler version range at startup, analogous to `gleam.toml`'s compiler
  requirement or `mix.exs`'s Elixir requirement.
- Reload config when `funkscript.config.fun` changes in the editor.

### 6. Diagnostics are rich but not CI-native

**Evidence.** `TypeCheckDiagnostic` already has `diagnosticCode`, `explanation`,
`suggestedAction`, `category`, and `frame`, but the CLI prints only `formattedOutput`. Warnings are
counted and `success` is `errorCount === 0`, so warnings never fail `check`.

**Why it matters.** CI, code scanning, and editors need machine-readable output. Elixir and Gleam
treat compiler warnings as first-class and make them actionable in CI.

**Recommendation.**

- Add `funkscript check --json` with a stable schema:
  `{ file, line, column, endLine, endColumn, severity, code, message, explanation, help }`.
- Add `--sarif` for GitHub code scanning and other CI consumers.
- Add `--warnings-as-errors` and `--max-warnings N`.
- Add `--explain FS_NESTED_EFFECT` backed by a generated diagnostics registry.
- Add `--quiet`, `--no-color`, and `NO_COLOR` support.

---

## P1 — onboarding and the daily loop

### 7. No scaffolding

`funkscript new` and `funkscript init` are missing. This is the biggest onboarding gap versus
`mix new` and `gleam new`.

**Recommendation.**

- `funkscript new <name>` with templates for an app, a library, and a CLI.
- Generate a normal project: `package.json`, `tsconfig.json` (strict), `vite.config.ts` with the
  FunkScript plugin, `funkscript.config.fun`, `src/main.fun`, `tests/main.test.fun`, `.gitignore`,
  README, and a CI workflow.
- Include a passing test and a `main` that works with `funkscript run`/`funkscript dev`.
- `funkscript init` adds the same integration to an existing project without overwriting files;
  require `--force` for replacements.

### 8. Test story (partially implemented)

`funkscript test` wraps Vitest or Bun. The standalone `funkscript test --doctest` mode checks fenced
`funkscript` expressions in `///` comments and exits without starting either test runner. Positional
`.fun`/`.funx` arguments limit doctest discovery; without them it scans the project. Each expression
is checked as a generated binding in its documented file's import and declaration context.

**Recommendation.**

- Continue improving `*.test.fun` and `*.test.funx` discovery and publish a `funkscript/vitest`
  preset so projects can run Vitest directly.
- Pass through Vitest flags: `--run`, `--watch`, `--coverage`, `--update`, filters.
- Typecheck tests by default; `--no-check` skips.
- Consider statement blocks or executable examples if doctest use cases need more than expressions.

### 9. `fmt` is not project-wide

`funkscript fmt examples` fails with `EISDIR`; there is no `--stdin` or `--diff`; and
`package.json`'s `fmt:check` hardcodes every file.

**Recommendation.**

- Accept files, directories, and globs.
- Add `--check`, `--diff`, `--stdin`, and `--stdin-filepath`.
- Exclude `node_modules`, `.git`, build output, and generated type views.
- Replace the hardcoded `fmt:check` list with `funkscript fmt --check src examples tests` (after
  directory support).
- Decide whether the formatter remains configurable. The design docs say "no config"; the current
  implementation supports `indentSize` and `lineWidth`. Either remove the config or document the
  deviation as intentional.

### 10. `doctor` and `clean` (`implemented`)

**Recommendation.**

- `funkscript doctor` checks Node/package-manager versions, `type: module`, Effect/TypeScript
  versions, tsconfig strictness and module resolution, Vite plugin registration, config validity,
  duplicate `.fun`/`.funx` stems, stale `.funkscript/types`, and missing dependencies.
- Support `--json` for automation and exit non-zero on errors.
- `funkscript clean` removes `.funkscript`, `.funkscript-cache`, and configured build output. Never
  delete source.

### 11. `dev`, `preview`, and `add` are not implemented (`build` uses Bun/esbuild)

The early proposal planned `dev`, `preview`, and `add` CLI wrappers. In the current CLI,
`dev`, `preview`, and `add` are intentionally not provided (`funkscript --help` directs users
to Vite/npm/pnpm/Bun), while `init` (`new`), `test`, `doctor`, `doc`, and `build` (with
`--engine auto|bun|esbuild`) are implemented.

---

## P2 — ecosystem polish

### 12. LSP quick fixes and richer language features _(Partially shipped by `0.2.7`)_

In `0.2.3`, code actions were only "Format document" and pipeline-style conversion
(`src/lsp/server.ts`). By `0.2.7`, `textDocument/signatureHelp` (`src/lsp/signature-help.ts`),
`textDocument/inlayHint` (`src/lsp/inlay-hints.ts`), and the `Convert to deferred pipeline (|>>)`
code action (`src/lsp/thunk-pipeline.ts`) have shipped. Remaining candidates:

- Diagnostic-driven quick fixes: wrap in `mut`, add `<-`, bound concurrency, add missing import,
  remove unused import, organize imports.
- Folding ranges, selection ranges, document highlights, and semantic tokens.
- Incremental text sync instead of full-document sync.
- Config reload when `funkscript.config.fun` changes.
- `workspace/executeCommand` for editor commands such as check-file and format-file.

### 13. User-facing documentation generation _(`funkscript doc` shipped by `0.2.7`)_

`funkscript doc` (`src/cli/doc.ts`, `src/tooling/doc.ts`) is now implemented and renders HTML,
Markdown, or JSON API documentation from `///` doc comments and FunkScript exports. (`funkscript explain`
documents language constructs and keywords.) Remaining candidates:

- `funkscript doc --check` to fail on undocumented public exports.
- Link diagnostic codes in CLI output to their explanations.
- Run doctests in CI.

This is the ExDoc / `gleam docs build` equivalent.

### 14. Persistent incremental cache and faster watch

Watch mode reuses an `IncrementalBuildSession`, but one-shot `check`/`build` do not reuse a cache.
Pipeline checks can take roughly a second per file because of the TypeScript context.

**Recommendation.**

- Add a persistent cache keyed by source hash, tsconfig, package fingerprint, and compiler version.
- Reuse the TypeScript program/context across files in one invocation.
- Replace the 2-second polling loop with `fs.watch`/chokidar plus a polling fallback.
- Aim for sub-100 ms no-op checks and sub-200 ms watch rebuilds on small projects.

### 15. Unify typechecking

Consumer `country-rank2` uses `funkscript tsc` because React Router type generation matters; other
users use `funkscript check`. These are two paths that can disagree.

**Recommendation.**

- Make `funkscript check` use the generated type view when the project config requires it, or
- Add `funkscript tsc --watch` with continuous diagnostic mapping.
- Document clearly when to use `check` versus `tsc`, and make the LSP use the same engine.

### 16. Internal tooling

- Extract command implementations from the 560-line `src/cli/index.ts` into typed
  `src/cli/commands/<name>.ts` modules with a shared `Command` interface.
- Replace the multiple ad-hoc AST walkers in `check.ts`, `idiomatic.ts`, and `emitter.ts` with a
  shared typed visitor.
- Add property-based parser/formatter round-trip tests.
- Add shell completions (bash, zsh, fish, PowerShell) generated from the command catalogue.
- Add editor setup docs for Neovim, Helix, Emacs, and Zed; consider a tree-sitter grammar.

---

## Practices to copy from Elixir and Gleam

| Concern   | Elixir / Mix                          | Gleam                       | FunkScript recommendation                      |
| --------- | ------------------------------------- | --------------------------- | ---------------------------------------------- |
| Scaffold  | `mix new`                             | `gleam new`                 | `funkscript new` and `init`                    |
| Format    | `mix format --check-formatted`, stdin | project-wide `gleam format` | project-wide `fmt`, `--stdin`, `--diff`        |
| Test      | `mix test`, `doctest`                 | `gleam test`                | `funkscript test` plus doctests                |
| Typecheck | `mix compile --warnings-as-errors`    | compiler warnings           | `check --warnings-as-errors`, JSON/SARIF       |
| Docs      | `mix docs` / ExDoc                    | `gleam docs build`          | `funkscript docs` from `///`                   |
| REPL      | `iex -S mix`                          | Gleam REPL                  | project-aware `repl` with `:doc` and `:type`   |
| Lint/fix  | Credo, `mix xref`, Dialyzer           | `gleam fix`                 | `funkscript lint`/`fix`, `--explain`           |
| Config    | `mix.exs`, `.formatter.exs`           | `gleam.toml`                | one `funkscript.config.fun`, loaded everywhere |
| Deps      | Hex, `mix deps`                       | `gleam add`, `gleam deps`   | delegate to npm; `doctor` validates            |
| Release   | `mix release`                         | `gleam export`              | Vite/`build --target node`, package check      |

### What not to copy

- Do not build a package registry or a new lockfile format. npm/pnpm/Bun is the ecosystem.
- Do not build a separate test framework. Wrap Vitest.
- Do not add a runtime. Emitted TypeScript is the product.
- Do not add a Mix-style arbitrary task framework. Keep the CLI small and composable.
- Do not add more formatter configuration unless there is a demonstrated need.

---

## Suggested roadmap

### First slice (P0) — status update (`0.2.7`)

1. Version, help, and flag contract — implemented (`src/cli/commands.ts`, `src/version.ts`).
2. Graph-aware `build` with relative output paths, collision detection, and `dist/` default — implemented (`src/cli/build.ts`).
3. Graph-aware `run` with bundling and `--` argument passthrough — implemented (`src/cli/run.ts`).
4. Project-wide `fmt` with `--check`, `--stdin`, and `--diff` — implemented (`src/cli/fmt.ts`); `fmt:check` scans `src`, `examples`, and `tests/fixtures/formatter`.
5. `check --json`, `--sarif`, `--warnings-as-errors`, and `funkscript explain` — implemented (`src/cli/check.ts`, `src/cli/explain.ts`).
6. `doctor` and `clean` — implemented (`src/cli/doctor.ts`, `src/cli/clean.ts`).

### Next milestone (P1) — status update (`0.2.7`)

7. `funkscript init` (`new` alias) — implemented.
8. `funkscript test` with `.fun` discovery — implemented.
9. `dev`, `preview`, and `add` — intentionally not provided in CLI (`build` uses Bun/esbuild); only ecosystem docs/config alignment remains.
10. Config unification and LSP/REPL/`tsc` parity — implemented (`project-config.ts`).

### Later (P2) — status update (`0.2.7`)

11. LSP quick fixes and richer language features — `signatureHelp`, `inlayHint`, and `|>>` code action implemented; diagnostic quick fixes, folding/semantic tokens, incremental sync remain open.
12. `funkscript doc` and `funkscript test --doctest` — implemented; docs `--check` remains open.
13. Persistent incremental cache and faster watch.
14. Typechecking unification and internal CLI/AST tooling.

---

## Appendix: consumer observations

- `slopboss2` uses JSON to configure `entry` modules and a custom purity script. Its build
  lists three files explicitly and flattens them into `dist/`, which cannot represent its
  `src/cli` + `src/orchestrator` imports. This is a concrete case for graph-aware builds and
  preserved output paths.
- `country-rank2` uses the Vite plugin and `funkscript tsc` in a React Router app; `funkscript check --idiomatic` and `scripts/check-idiomatic.mjs` now provide the built-in fast idiomatic audit (`src/tooling/idiomatic.ts`).
- Both consumers work around missing project commands with npm scripts and custom files. A
  first-class project CLI would remove that duplication.

---

## Related documents

- [`pit-of-success.md`](pit-of-success.md) §3 — the intended Go-like developer experience.
- [Archived language proposal](archive/language-proposal.md) §7 — the original tooling design and defaults.
- [`tooling.md`](tooling.md) — current CLI usage and policies.
- [`toolchain.md`](toolchain.md) — optional developer toolchain helper and benchmarks.
- [`syntax.md`](syntax.md) — authoritative language reference and diagnostics table.
