# FunkScript tooling

This page describes how to use the published CLI in a project. The command surface is
generated directly from code in the [CLI reference](reference/cli.md).

## Supported CLI commands

`funkscript --help` and the generated [CLI reference](reference/cli.md) are the source of
truth for command syntax.

The CLI does not currently provide `dev`, `preview`, or `add`.
Use Vite for web development and builds, Vitest for JavaScript/TypeScript tests, and npm,
pnpm, or Bun to manage dependencies.

`funkscript run src/main.fun -- --verbose` passes arguments after `--` to the program.
The command bundles local FunkScript imports before starting Node, so imported modules do
not need separate build steps.

`funkscript fmt src --check` formats or checks every `.fun` and `.funx` file below a directory.
Use `npm run fmt:check` for the repository-wide formatter check. It scans source-bearing roots
(`src`, `examples`, and `tests/fixtures/formatter`), so new FunkScript files in those trees are
included automatically while intentionally invalid parser and migration fixtures stay out.
Directory and glob scans skip hidden paths, `node_modules`, `.git`, `.funkscript`, and common
generated output directories (`dist`, `build`, and `coverage`).
Quoted globs work too: `funkscript fmt 'src/**/*.fun' --diff` prints a unified patch and exits
nonzero when formatting changes are needed. For editor integrations, pipe source through
`funkscript fmt --stdin --stdin-filepath src/main.fun`; the filepath selects the nearest formatting
config. Use `--check` with stdin to check without writing formatted text to stdout.
Add `--explain-pipelines` to report skipped pipeline rewrites to stderr with
their original file, line, column, and reason.

For CI, `funkscript check src --json` emits a JSON object containing `success`, error and warning
counts, and diagnostics with source locations, severity, code, message, explanation and help text.
Use `--sarif` for SARIF 2.1.0 output. Add `--warnings-as-errors` to make warnings fail the command.
Language-server diagnostics expose the same canonical code, explanation, suggested action, and
repair hints in their `data` field. Their standard LSP `code` remains the original compiler or
TypeScript code for compatibility; LSP positions use zero-based lines and columns.
The language server offers versioned quick fixes for boolean operator replacements. It recomputes
those edits against the current document and declines stale or inconsistent diagnostic data. Other
repair hints remain available as metadata for clients; some require type information or a choice
between alternatives before they can be applied safely.

Run `funkscript doctor` to check the Node version, package module mode, compiler dependencies,
FunkScript config, source files, duplicate `.fun`/`.funx` stems, and generated type-view manifest.
During the TypeScript 7 migration, it reports the running compiler's legacy checker and native
tooling versions separately from the TypeScript version resolved by the project. A version
difference is a warning because project `tsc` and FunkScript tooling may report different results;
the project does not need to install the compiler's internal `typescript71` alias itself.
It also compares the running compiler with the project installation and reports an explicit
workspace VS Code server setting. Different installations are reported even when their version
strings match, since their contents may differ. The VS Code status bar identifies the server actually running;
`doctor` cannot inspect the editor process or user-level VS Code settings.
`--json` returns the same checks in machine-readable form; required failures exit nonzero.

### Other commands

- `funkscript test` runs `.test.fun`/`.test.funx` and TypeScript tests through Vitest by default, or Bun with `--engine bun`. Use the universal helpers from `funkscript/test` in tests that must run under either engine.
- See the [agent workflow](agents.md) for a complete edit, diagnostic repair and verification example.
- `funkscript init [directory] [--template effect-cli|bun-server|vite-react|vite-solid]` scaffolds a project; `effect-cli` is the default and `new` is an alias. Each scaffold includes `.agents/skills/funkscript/SKILL.md`.
- `funkscript repl` starts an interactive REPL that compiles input with the project's policies.
- `funkscript lsp --stdio` starts the language server for editors; see the [feature map](feature-coverage.md#11-language-server-lsp) for its capabilities.
- `funkscript explain [topic] [--list] [--json]` prints the offline reference, and `funkscript query` inspects resolved types, `Effect<A, E, R>` channels, typed holes, and escape hatches (`--symbol`, `--escapes`, `--json`).
- `funkscript doc` generates HTML, Markdown, or JSON API documentation from source and `///` comments; the default output directory is `docs/api`.
- `funkscript clean` removes `dist/`, `.funkscript/` and `.funkscript-cache/`; use `--dry-run` to preview.

### Bun executable builds

Use `funkscript build <entry.fun> --target bun --out <path.js>` to compile one entry and bundle
its reachable local `.fun`/`.funx` imports into a Bun-runnable JavaScript executable. The bundle
has a Bun shebang and is marked executable. npm package imports remain external, so install the
application's runtime dependencies as usual; the built program does not invoke or require the
FunkScript compiler at runtime. `--sourcemap` writes a linked source map. The Bun target accepts
one entry file and does not support `--watch`.

```sh
funkscript build src/cli/bin.fun --target bun --out dist/cli/bin.js --sourcemap
bun run dist/cli/bin.js
```

## Navigation and rename

Go to definition follows named re-exports, including aliases. Rename respects the
boundaries between exported names and local aliases. The language server reads
FunkScript files in the editor's workspace, including unopened files, and uses unsaved
editor contents when available. It excludes dependency, build and generated cache
directories. Rename follows supported JavaScript and TypeScript imports and re-exports
using TypeScript's language service; an existing local alias or re-export name may be
preserved. Rename requires a local workspace and declines when it cannot inspect source,
resolve a potentially relevant import, avoid a binding collision, or account for an
in-use generated schema companion or dynamic namespace access. Review the proposed edits before applying them.
References outside the workspace and unsupported module resolution are not indexed.
The VS Code extension synchronizes open JavaScript and TypeScript buffers for rename.
Other LSP clients must send `funkscript/interopDocument` notifications to provide those
unsaved buffers; otherwise the server reads their contents from disk. Send
`{ "kind": "upsert", "textDocument": { "uri": ..., "languageId": ..., "version": ..., "text": ... } }`
on open and change, and `{ "kind": "close", "uri": ... }` on close.

## Hover information

The language server provides type information for unambiguous symbols and
documentation from TypeScript dependencies. Add consecutive `///` lines
immediately before a top-level binding to include its FunkScript documentation:

```funkscript
// / Greet someone by name.
export greet = (name: String) => "Hello, {name}!"
```

Hovering a record-schema declaration identifies it as a data schema, a generic
data-schema factory, or a compile-time contract. Contract hover explicitly notes
that callbacks and data are not validated by the declaration.

Hover also explains language constructs and resolved pipeline operations. When
the server cannot safely distinguish shadowed symbols or compile an incomplete
document, type information may be unavailable.

## Pipeline and deferred completions

Typing `|>` or `|>>` triggers pipeline completions:

- After `|>`, when the input type is known, the server suggests bare operations from the resolved `effect` or `effect/http` companion module with their signatures and descriptions; when unknown, it suggests unambiguous bare stages and `Module.operation` disambiguations.
- After `|>>`, the server suggests the six deferred Effect constructors (`sync`, `try`, `promise`, `tryPromise`, `suspend`, `failSync`) and visible or imported functions with an explicit zero-argument thunk parameter.

## Minimal command-line project

In FunkScript source, use brace-delimited `effect { ... }` as the canonical form for Effect sequencing.

Install FunkScript and the runtime libraries your source imports in a normal Node project.
Add scripts that point to files or directories explicitly:

```json
{
  "type": "module",
  "scripts": {
    "check": "funkscript check src",
    "format": "funkscript fmt src/main.fun",
    "format:check": "funkscript fmt src/main.fun --check",
    "start": "funkscript run src/main.fun",
    "build": "funkscript build src/main.fun",
    "dev": "vite",
    "test": "vitest run"
  }
}
```

A basic workflow is `npm run check`, `npm run format`, `npm start`, `npm run dev`,
`npm run build`, and `npm test`. The compiler's formatter accepts `.fun` source files.
Vite and Vitest run from the project's own configuration and scripts; configure the
FunkScript Vite plugin if the app imports `.fun` modules. For output beyond compiling
FunkScript files to TypeScript, configure Vite or another standard bundler directly.

### Vite and framework type views

The Vite plugin compiles `.fun` and `.funx` in memory for development and production
builds. Relative `.js` imports first resolve normally; if the target does not exist,
the plugin tries the corresponding `.fun` and `.funx` files. Existing JavaScript and
TypeScript resolution keeps priority.

For framework tools that run outside Vite, opt in to a generated TypeScript view:

```ts
import { defineConfig } from "vite";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin({ types: { include: ["app"] } })],
});
```

Enable arbitrary-extension resolution and add the generated directory to your existing
`rootDirs` in `tsconfig.json` (retain any framework-provided root directories):

```json
{
  "compilerOptions": {
    "allowArbitraryExtensions": true,
    "rootDirs": [".", "./.react-router/types", "./.funkscript/types"]
  }
}
```

The plugin generates `.funkscript/types` before Vite starts, builds, or a framework loads
its Vite configuration, and refreshes the view when development files change. Ignore
that directory in version control. `include` accepts project-relative directories or
files; `outDir` changes the cache directory and must also be reflected in `rootDirs`.
Use distinct output directories for configurations with different source sets. The cache
is generated and must not contain hand-edited files. A `.fun` and `.funx` with the same
stem in the source set are rejected because their JavaScript-style import is ambiguous.
The view exposes exported TypeScript types, including types generated for `fromTs`
schemas, so TypeScript consumers can use `import type { User } from "./model.fun"`.

When framework type generation runs without starting Vite, generate the view explicitly
with the CLI before the framework's generator and TypeScript check:

```sh
funkscript typegen app
react-router typegen
funkscript tsc
```

`funkscript typegen` defaults to scanning `app/` and writing `.funkscript/types/`;
pass more files or directories as positionals to change the source set. Use
`--outDir <dir>` to select a different output directory and include that directory in
`rootDirs`. This is useful in project scripts, for example:

```json
{
  "scripts": {
    "typecheck": "funkscript typegen app && react-router typegen && funkscript tsc"
  }
}
```

A React Router route can use the actual `.funx` path in its route configuration. Keep
server-only dependencies referenced only by server route exports so React Router can
remove them from the client bundle. TypeScript diagnostics in the generated view can
still refer to cache paths; Vite runtime source maps point back to the FunkScript source.
Run the framework's normal type generation before its TypeScript check. This type view
is not a declaration-only publishing build and does not replace `funkscript check`.

### Bun, esbuild, and server boundaries

`funkscript/bun` exports `funkscriptBunPlugin` (also the default export), and `funkscript/bun/preload`
is the Bun preload entry. `funkscript/esbuild` exports `funkscriptEsbuildPlugin`. Both accept the same
policy options as the Vite plugin (`noTs`, `noGlobalThis`, `barePipelines`, `maxDestructureDepth`,
`maxMatchDepth`, `allowEarlyReturns`, `banShadowing`, `allowEffectReturnBind`, `allowHoles`, `modularEffectImports`), plus `include`, `exclude`, `sourcemap`, `types`, and
`serverBoundary`. The esbuild plugin also resolves `.js` imports to companion `.fun`/`.funx` files
(`resolveJsToFun`, default on) and accepts `virtualSources`.

`serverBoundary` (on the Vite, Bun, and esbuild plugins) enables compile-time checks that keep
server-only modules out of client bundles. Its defaults match `*.server` modules; `serverPatterns`
and `allowedImporters` adjust them. Like the other policy checks, it is a build-time guard rather
than a security boundary.

The CLI command surface is intentionally small and composable. It does not create a
proprietary project layout or package format.

## Package scripts in this repository

The repository's own scripts are defined in `package.json`: `build`, `check`, `typecheck`, `typecheck:ts7`, `benchmark`, `benchmark:signature-help`, `test`,
`test:fast`, `test:unit`, `test:examples`, `test:init`, `test:bun`, `test:watch`, `fmt`, `fmt:check`, `fmt:ts`, `fmt:ts:check`, `lint`, `lint:fix`, `prettier:check`, `docs:generate`,
`docs:check`, `docs:test`, `site:check`, `playground:build`, `playground:check`, `check:idiomatic`, `knip`, `package:check`, `verify`, `pr:check`, and `prepare`. They are repository scripts,
not additional `funkscript` CLI commands. `test:init` exercises generated projects and is also run by `test:examples`.
`test:bun` runs the Bun executable smoke test plus the Bun loader and in-process run regressions. `site:check` installs the
site dependencies, builds the Astro site, and verifies every internal link and anchor.

`playground:check` regenerates the browser compiler and declarations in memory
and checks them against the committed files.

The [AI coding benchmark](../benchmarks/ai/README.md) scores single-file model
submissions against compiler diagnostics and runtime assertions. Run
`node benchmarks/ai/run.mjs --list` to print the prompts.

`benchmark:signature-help` measures signature help against an application project. Build first, then pass the project root;
optional `--file` and `--marker` values select a source file and cursor marker. Add `--force-recompile true` to measure
compiler cache misses as well as the default warm edit path:

```sh
npm run build
npm run benchmark:signature-help -- --project /path/to/project
npm run benchmark:signature-help -- --project /path/to/project --file src/page.funx --marker useMemo( --force-recompile true
```

## Language compatibility policy

Before 1.0, FunkScript may remove obsolete constructs and historical shims immediately rather than maintaining them across deprecation windows or hiding them behind edition flags. After 1.0, breaking changes to documented behavior follow the semver policy. See [Language and ecosystem compatibility policy](compatibility.md) for the full policy specification.

The policy governs three key evolutionary areas:

### 1. Effect aliases

Obsolete Effect compatibility aliases are avoided to remain synchronized with upstream Effect v4 public exports. FunkScript enforces canonical names (such as `forkChild` instead of obsolete `fork`). Use `catch` in place of `catchAll`.

```funkscript
# Obsolete alias (rejected):
export recover = task |> catchAll((err) => Effect.succeed("fallback"))

# Canonical Effect operation:
export recover = task |> catch((err) => Effect.succeed("fallback"))
```

### 2. Breaking syntax changes

Outdated syntax and deprecated grammar constructs are statically rejected with actionable error diagnostics citing the canonical form, rather than supported through multi-release deprecation warnings or language edition configurations.

For example, function blocks and effect blocks enforce the explicit return invariant (`=> value`). Trailing bare expressions without `=>` are rejected by the parser:

```funkscript
# Outdated syntax (rejected by parser):
sum = (a: Number, b: Number) => {
  a + b
}

# Canonical syntax with explicit return:
sum = (a: Number, b: Number) => {
  => a + b
}
```

### 3. Newly ambiguous pipeline operations

FunkScript disallows heuristic guessing, fallback priority, or companion precedence orders. If an untyped or unproven receiver type causes a bare pipeline stage to match multiple candidate companion modules in the catalog (such as `map` existing in `Array`, `Effect`, and `Option`), the compiler raises a compile-time `PipelineResolutionError` requiring explicit qualification.

```funkscript
# Ambiguous bare call without a proven receiver type (rejected at compile time):
# Error: map is ambiguous for this pipeline; the receiver type does not prove a companion. Type or decode the receiver, or write a qualified stage such as Array.map(...), Effect.map(...), or Option.map(...).
export process = (data) => data |> map((x) => x + 1)

# Canonical disambiguated call with explicit companion qualification:
export process = (data) => data |> Array.map((x) => x + 1)
```

## Explicit-return migration decision

Under the human-approved decision for TASK-104 and TASK-166, FunkScript has **declined automatic CLI codemod commands** (such as `funkscript migrate`) that perform unattended rewrites. Instead, the language enforces immediate, actionable compiler diagnostics for explicit returns.

### Decision rationale and compatibility policy

In alignment with FunkScript's [pre-1.0 compatibility policy](compatibility.md):

- FunkScript may make breaking changes before 1.0 to establish its public language and API contract.
- No automated CLI command (such as `funkscript migrate`) performs automatic silent rewrites on build.
- Historical migration shims and legacy return AST properties have been retired; this remains a documented non-goal for 1.0.
- Codebases rely strictly on immediate, actionable compiler diagnostics (`ParseError: Function block must end with an explicit '=> returnValue'` and `ParseError: Effect block must end with an explicit '=> returnValue'`) to guide developers during manual updates.

### Ambiguous cases and safety risks

Automated mechanical insertion of `=>` was rejected because semantic equivalence cannot be proven safely across several syntactic contexts:

1. **Side effects vs. return values in function blocks**
   In multi-statement functions, a trailing expression may be executed purely for side effects with an intended `Unit` or `void` return:

   ```funkscript
   # Ambiguous legacy block:
   saveState = (state: State) =>
     serialized = serialize(state)
     writeDisk(serialized)
   ```

   Mechanically rewriting the final line to `=> writeDisk(serialized)` alters the inferred return type and leaks internal state, breaking caller contracts when the author intended the return value to be discarded.

2. **Yield (`<-`) vs. discard (`_ <-`) vs. return (`=>`) in effect blocks**
   In FunkScript `effect` blocks, returning an expression with `=>` does not execute or yield it; it returns the unyielded `Effect` generator:

   ```funkscript
   # Ambiguous legacy effect block:
   program = effect {
     user <- fetchUser()
     Console.log("Done")
   }
   ```

   If a codemod mechanically prepends `=> Console.log("Done")`, `Console.log` is **never executed** at runtime, causing a silent defect. The developer's intent may instead have been:

   ```funkscript
   program =
     effect {
       user <- fetchUser()
       _ <- Console.log("Done")
       => Void
     }
   ```

   A mechanical migration tool cannot deduce whether an effect expression should be yielded, discarded, or returned.

3. **Trailing binding declarations**
   If a legacy block ends with an assignment such as `result = compute()`, prepending `=>` produces a syntax error (`=> result = compute()`). Synthesizing an additional statement (`result = compute()` followed by `=> result`) risks returning private state or dead assignments where `compute()` was only called for side effects.

4. **Syntactic exemptions and expression bodies**
   - Multi-statement function blocks ending in `match` or `effect` expressions are exempt from `=>` in the parser (for example, a trailing `match x ...` is accepted as the final block expression).
   - Single-expression lambdas (`sum = (a, b) => a + b`) are expression bodies and do not use `=>` in the body.
     Blind mechanical insertion risks corrupting valid syntax or introducing redundant tokens.

5. **Mechanical irreversibility**
   Because `=> expr` is identical for hand-authored code and migrated code, an automated transformation is mechanically irreversible. Version control (`git`) serves as the sole rollback mechanism for manual code updates.

### Enforce FunkScript source in selected paths

Use `--no-ts` when reviewing or generating FunkScript and requiring application code to stay in FunkScript:

```bash
funkscript check app/ --no-ts
funkscript build app/ --no-ts
funkscript emit app/main.fun --no-ts
funkscript run app/main.fun --no-ts
```

This rejects `ts { ... }` declarations, expressions, and type annotations, as well as `as { ... }` AssemblyScript blocks. For directories passed to `check` or `build`, it also rejects standalone JavaScript, TypeScript, and AssemblyScript source files, including `.d.ts`, `.d.mts`, `.d.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`, and `.as`. It checks hidden folders and symlinks but skips `.git`, `node_modules`, and `.funkscript`. Explicit file arguments are checked individually. Normal checking follows local FunkScript imports and applies the rule to those files too. `--no-ts` remains active with `build --no-check` and `run --no-check`, but skipping the check also skips its traversal of imported FunkScript files; check the whole project explicitly when enforcing a project-wide policy. The compiler API accepts `{ noTs: true }` in `compileString`, `checkString`, and type-check options.

Vite, Bun, and esbuild integrations can enable the same check with `funkscriptPlugin({ noTs: true })`, `funkscriptBunPlugin({ noTs: true })`, or `funkscriptEsbuildPlugin({ noTs: true })`.

This is an opt-in audit, not a filesystem permission system: it cannot stop an editor or LLM from creating a file, and it cannot detect code hidden in other file formats. Run `funkscript check app/ --no-ts` in CI or after edits to reject violations within that directory. JavaScript imports, `js` interop, imported TypeScript schemas, and external dependencies remain available; code outside audited paths is not checked. Compiled TypeScript output is also found by a later directory audit, so use a separate output directory outside the audited source tree. The compiler API and plugins reject embedded escapes but do not scan directories for standalone files.

### Project and folder policies

Add `funkscript.config.fun` to the project root (the working directory for CLI and Bun, or the configured Vite root):

```funkscript
export config = {
  format: { pipelineStyle: "bare", lineWidth: 100 }
  rules: {
    maxMatchDepth: 2
    barePipelines: ["app/domain"]
    maxDestructureDepth: { limit: 2, paths: ["app/domain"] }
    allowEarlyReturns: false
    banShadowing: true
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

Remove `compiler.exportFromUnknown` from older configurations. The compiler
no longer generates `UserFromUnknown`. Import `User` and call
`decodeSync(User, input)` in FunkScript or `Schema.decodeUnknownSync(User)(input)`
in TypeScript with `Schema` from `effect`. Both throw on invalid input.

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

`rules.allowEffectReturnBind` defaults to `true`. Set it to `false` to require
`name <- operation()` followed by `=> name` instead of the combined
`=> name <- operation()` shorthand.

`rules.banShadowing` defaults to `true`. It rejects an inner value binding that
reuses a name from an enclosing scope with an `FS_POLICY` error. The policy
covers function parameters, block, effect and `par` bindings, match-arm
patterns, `mut` draft parameters, destructured bindings, and names from
top-level bindings, imports, schemas, errors and services. Type parameters do
not conflict with value bindings. Prefix intentionally unused names with `_` to
opt them out, or set `rules.banShadowing` to `false` to allow shadowing again.

Use only `entry`, `format`, `rules`, `boundaries` and `compiler` at the top level.
Move flat settings into their groups. For example, put `noTs` under `boundaries`,
`maxMatchDepth` under `rules`, and `modularEffectImports` under `compiler`.
In the report, `entry: null` indicates automatic entry detection
and `maxDestructureDepth: null` indicates no configured depth limit.

Set `rules.maxDestructureDepth` to an integer from 1 to 10 for a project-wide limit.
Use `{ limit: 2, paths: ["app/domain"] }` to restrict only the listed directories.
Omit the setting for unlimited depth. Replace `noDeepDestructure: true` with
`rules: { maxDestructureDepth: 2 }`. For an old directory list, use the scoped
record above and retain any custom limit. Replace `--no-deep-destructure` with
`--max-destructure-depth 2`. The numeric flag overrides the project limit for all files
in that invocation.

`noTs`, `noGlobalThis`, `barePipelines`, `allowEarlyReturns` and `allowHoles` accept `true` to apply everywhere, `false` to disable the rule, or arrays of project-relative directories. `banShadowing`, `allowEffectReturnBind` and `maxMatchDepth` are project-wide boolean or numeric settings. `effectOnly` accepts an array of project-relative directories. Paths must not escape the project root. Policies apply to descendants of those directories; multiple restrictions combine. Boolean CLI flags can enable a project-wide restriction but cannot disable a configured policy. The config is parsed as a single literal exported record; it is never executed. Unknown options, nonliteral values and invalid paths are errors.

`barePipelines` enforces shorter, cleaner pipeline expressions by rejecting redundant companion module prefixes (e.g. `|> String.replace(...)`, `|> String.trim`, `|> String.toLowerCase`, `|> Array.map(...)`). Because FunkScript infers the piped companion type automatically, prefixing the module name adds noise; `barePipelines` forces concise bare forms like `|> replace(...) |> trim |> toLowerCase`. Non-pipeline direct calls (`String.trim(s)`) remain allowed. `noGlobalThis` rejects references to `globalThis`, including indexed access and aliases. Property names and string values with the same spelling are allowed. Raw TS or AssemblyScript blocks are not inspected by this rule; combine it with `noTs` when needed. `maxDestructureDepth` limits nesting in parameters, `let` bindings, match patterns, and effect binds. `noTs` applies the escape restrictions and standalone-source audit described above to matching paths. `effectOnly` prohibits raw TS/AssemblyScript escapes, JS interop expressions, common ambient side-effect APIs (including `globalThis`, `fetch`, `process`, `console`, and timers), and non-Effect package imports. Imports from `effect`, `effect/*`, and `@effect/*` are permitted. Relative imports must resolve to FunkScript within a configured Effect-only directory; list shared directories too if they need to be used. Pure ordinary functions remain allowed.

`check`, `build`, `emit`, `run`, and the REPL load this policy automatically. `funkscript tsc` checks project FunkScript policies before invoking TypeScript. The language server applies the nearest project policy during type diagnostics; a config edit takes effect on the next diagnostic pass. Vite, Bun, and esbuild plugin compilation also applies policies. Use `funkscript check app/` in CI to audit standalone source files in the selected tree; plugin transforms inspect FunkScript source but do not audit all files on disk. Programmatic compiler and type-checker users can pass policy options explicitly.

These are source-level discipline checks, not a proof of purity or a security boundary. Effect packages and allowed code can still perform side effects (including inside callbacks), indirect behavior is not exhaustively analyzed, and files outside audited paths are not policed. Protect the config and run the check in CI if the policy must be enforced against code changes.

### Optional authoring rules

Add `strict: true` inside `rules` to enable the opt-in project-wide warnings. Each
rule accepts `"off"`, `"warning"` or `"error"`. Explicit settings win.
You can also enable individual rules with `strict` omitted. Separately,
`requireCheckedCallbacks` defaults to `"warning"` and can be escalated to `"error"`
to reject callback contracts that have no generated checked decoder.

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

| Rule                      | What the checker reports                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noOrDie`                 | Direct `Effect.orDie` calls and pipeline stages that convert failures into defects.                                                                                                                      |
| `noSwallowedErrors`       | `Effect.ignore` and broad `catch`, `catchAll` or `catchCause` callbacks that directly return `Effect.succeed` or `Effect.void` without referencing the failure. Tagged recovery stays allowed.           |
| `noUnusedBindings`        | Unused private and local binding declarations. Prefix intentional discards with `_`.                                                                                                                     |
| `requireExplicitExports`  | Exported function expressions without a return annotation or binding type.                                                                                                                               |
| `noWildcardMatch`         | Top-level wildcard arms in value matches. Guards in subjectless matches and `catch` defaults are allowed.                                                                                                |
| `requireTailrec`          | Direct self-calls in named functions missing `tailrec`. The compiler always validates annotated functions.                                                                                               |
| `noConsole`               | Direct references to global `console` or `globalThis.console` in FunkScript. Raw escapes are opaque.                                                                                                     |
| `preferOption`            | Explicit `JSNullish` types, including interop signatures. Keep this off if the project needs those signatures.                                                                                           |
| `requireTypedErrors`      | String or number literals passed to `Effect.fail` and explicit broad `Unknown`, `String`, `Number` or `Boolean` error types, including union members. Aliases and inferred types are not expanded.       |
| `noBrandWidening`         | Effect-branded primitives stored in explicitly typed primitive bindings, returned through primitive annotations or assigned to contextually typed record fields.                                         |
| `noSentinelValue`         | A two-arm Option match returns an ID in `Some` and zero or empty text in `None`.                                                                                                                         |
| `noDuplicateSchema`       | Same-module record schemas with identical fields and types in any order. Skips single-field records, generic parameters, defaults and inline refinements.                                                |
| `noInvalidState`          | Related Boolean flags for a request or session, such as `isLoading` and `isLoaded`, that may describe exclusive states.                                                                                  |
| `noLossyFallback`         | A `Schema.decodeUnknownOption` result defaults to zero, empty text, an empty collection or an empty record through `getOrElse` or a `None` branch.                                                       |
| `requireCheckedCallbacks` | Callback-bearing contracts for which no checked decoder was generated, with the specific unsupported reason. Defaults to `"warning"`; set to `"error"` to treat unchecked callback boundaries as unsafe. |
| `maxFunctionLength`       | More than 50 source lines from function start through end.                                                                                                                                               |
| `maxParameters`           | More than 5 function parameters.                                                                                                                                                                         |
| `maxPipelineLength`       | More than 8 stages after the initial value.                                                                                                                                                              |

For the last three rules a positive integer sets a warning limit. Use a
record with `limit` and `severity` to set both. A severity alone uses the
built-in limit. Existing depth settings are independent of `strict`.

The opt-in checks default to off. `requireCheckedCallbacks` defaults to a
warning independently of `strict`. With no opt-in,
literal failures keep the existing `FS_UNTYPED_ERROR` warning. Setting
`requireTypedErrors` explicitly or enabling `strict` gives this rule control of
that warning too.

For a focused domain review, start with `noBrandWidening: "error"` and
`noLossyFallback: "warning"` in `rules`. The brand check uses the inferred
Effect brand. It leaves arithmetic and ordinary primitive function arguments
alone. The other four checks use local syntax. The fallback check follows one
local decoder binding and skips arbitrary helpers. Review the intent before
changing code. For example, an unavailable optional tag list might reasonably
default to `[]`, while a malformed feed should surface an error. Identical
schemas can also represent independent contracts that will evolve separately.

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
The baseline includes tracked local TypeScript sources. Both snapshots use the
installed dependencies and current TypeScript settings.
File renames count as removals and additions. Escape comparisons use the
full source span, so edits inside an escape can trigger review even when
behavior stays the same.

Each JSON finding includes `symbol`, `before`, `after` and `changeId`.
After reviewing an intentional change, pass its exact ID with
`--accept-change <id>`. Use a comma-separated list for multiple findings.
The CLI rejects unmatched IDs and lists accepted IDs in `comparison.accepted`.
An acknowledgement applies only to that invocation.

### Pipeline style conversion

The default formatter shortens qualified `|>` and `|>>` stages when the compiler can prove the bare stage preserves their meaning. Set `format.pipelineStyle` to `"qualified"` to keep inferred module prefixes, or to `"bare"` to request concise stages. The formatter retains ambiguous, shadowed, reserved, or unresolvable names. When analysis cannot run, formatting still proceeds without changing those stages.

Use `funkscript pipeline-style bare src/` to shorten eligible companion stages in files or directories, or `funkscript pipeline-style qualified src/` to make inferred companion stages explicit. The command reports each skipped candidate with its source location and reason. The language server also offers **Use bare pipeline stages** and **Qualify pipeline stages** as refactoring actions for the stage at the cursor or stages in a selection. The conversion checks generated TypeScript and leaves ambiguous, shadowed, or otherwise behavior-changing stages untouched. Files that cannot compile are reported and left unchanged.

Library callers can pass `onPipelineSkip` to `format(source, options)` to
receive each skipped stage's original offsets and reason code. The language
server logs skip reasons when formatting a document and includes them in the
data for code actions that apply a partial rewrite.

The language server also offers **Convert to deferred pipeline (|>>)** on a
single-expression, zero-argument thunk passed to a directly named function or a
supported `Effect` constructor. The action retains parentheses and the qualified
callee to preserve the surrounding expression and name resolution. Multi-statement
thunks, record overloads, and other member calls are left unchanged.

### Formatter preferences

Set formatter preferences under `format` in `funkscript.config.fun`.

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
lists, and pipelines. `pipelineStyle` defaults to `"bare"` and also accepts
`"qualified"`. The formatter normalizes `and` and `or` continuations to leading style.

`funkscript fmt`, the language server, and the `funkscript/prettier` plugin read
the nearest config above the file. A project `indentSize` takes precedence over
the editor tab size and Prettier's `tabWidth`. If the project omits
`indentSize`, the editor or Prettier can supply its indentation preference.

To measure conversion on a representative file without changing it, build FunkScript and run `node scripts/benchmark-pipeline-style.mjs path/to/file.fun bare`. The report includes elapsed time, converted and skipped stages, and peak process memory; compare results on the same machine and input.

### Incremental watch builds

Run `funkscript build --watch` to typecheck and rebuild while source or tracked package dependencies change. It watches `src/` by default, writes TypeScript into `dist/` by default, and accepts source files or directories and `--outDir` or `--out`. The cache exists only while the watch process runs. Stop it with Ctrl+C. Existing project policies and strict flags still apply; generated outputs are written only after a successful, current check. Removing an input does not delete an existing output file. Untracked dependencies—including Node built-ins, unresolved packages, TypeScript interop, JSX, and extended TypeScript configs—are rechecked periodically rather than cached. Watch mode currently rejects `--sourcemap`, `--bin`, and `--no-check`.
