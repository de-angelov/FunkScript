# FunkScript 1.0 readiness plan

This plan defines the work needed to move FunkScript from its current experimental
`0.2.x` releases to a stable `1.0.0`. It is a readiness plan, not a promise that
every feature listed in the coverage map will be implemented before 1.0.

## Current state

FunkScript already has a substantial language and toolchain: `.fun` and `.funx`
sources, schemas and tagged unions, pattern matching, typed pipeline companion
resolution, Effect blocks and services, immutable updates, TypeScript interop,
CLI and LSP tooling, build plugins, and a VS Code extension. The [feature coverage
map](feature-coverage.md) is the source of truth for individual feature status.
See the [stable-core audit](stable-core-audit.md) for the review of feature scope
versus the package API and 1.0 compatibility promise.

The project is still explicitly experimental. The npm package is `0.2.27` and the
VS Code extension is `0.1.22`. The release workflow verified and published both
artifacts successfully, including their release tags. The compatibility policy
previously said `0.1.x`; that stale status has now been corrected.

## 1.0 principles

1. **Support implemented behavior.** 1.0 covers implemented and exposed syntax,
   compiler behavior, runtime helpers, and package entry points. Partial
   features are supported within their documented limits; planned and
   unimplemented features are outside the guarantee.
2. **Make unsupported behavior legible.** Every partial or unsupported feature
   must be documented with its boundary and, where practical, a diagnostic or
   explicit escape hatch.
3. **Keep generated and hand-written documentation aligned.** Syntax, CLI,
   package exports, examples, compatibility promises, and release status must
   agree with the implementation.
4. **Gate releases in CI.** Run the full release verification in GitHub Actions;
   do not require a developer to rerun the resource-heavy full suite locally.
5. **No feature-count target.** A stable 1.0 does not require implementing
   features that are explicitly planned or unimplemented.

## Work plan

### Phase 1 — Set the 1.0 contract

- [x] Approve the stable-surface principle: support all implemented and exposed
      behavior, with the documented boundaries of partial features.
- [x] Inventory the syntax, CLI commands, package entry points, project config,
      public compiler/tooling exports, and generated-output compatibility rule.
- [ ] Settle and publish supported Node, npm, TypeScript, Effect, Vite, esbuild,
      Bun, VS Code, and AssemblyScript versions from the verified compatibility
      matrix.
- [x] Include `.funx`/JSX, AssemblyScript interop, watch mode, and implemented
      integrations in the 1.0 support scope; document their limits.
- [x] Set the 1.x policy: semver for documented language behavior and public
      APIs, with deprecation where practical; upstream changes do not bypass it.
- [ ] State and verify the supported platform/runtime matrix and minimum
      dependency versions.
- [x] Define generated TypeScript/TSX semantics and source-map guarantees.

**Exit:** a concise compatibility contract exists and the stable-surface list is
reviewed against actual exports and CLI behavior.

#### Inventory and initial proposal

The repository currently exposes the following surfaces. The project decision is
to support implemented and exposed behavior in 1.0; this inventory still needs
an implementation audit to catch undocumented limits and compatibility gaps.

| Surface                                     | Current evidence                                                                                                         | Initial 1.0 proposal                                                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.fun` language and documented semantics    | Syntax guide, feature map, language-contract fixtures                                                                    | Support all implemented language behavior; preserve documented limits and fix contradictions before release.                                                        |
| `.funx` and JSX                             | Compiler, extension language registration, partial JSX documentation                                                     | Support implemented `.funx`/JSX behavior; document the supported subset and its limits.                                                                             |
| `funkscript` CLI                            | Generated command catalogue and CLI reference                                                                            | Support all implemented, documented commands and flags, including advanced modes.                                                                                   |
| `funkscript` package root                   | `src/index.ts` re-exports compiler, parser, AST, lexer, emitter, diagnostics, formatter, and tooling APIs                | Treat current root exports as public for 1.0. Audit them; remove or reshape unsuitable exports before 1.0 if needed, since pre-1.0 breaking changes are acceptable. |
| Package subpath exports                     | Generated API reference lists 13 subpaths                                                                                | Support all implemented package subpaths; document behavior and peer/dependency requirements.                                                                       |
| Vite, Bun, esbuild integrations             | Exported subpaths and feature map                                                                                        | Support implemented integration APIs, with tested version ranges and clear optional-dependency behavior.                                                            |
| VS Code extension and LSP                   | Extension manifest and documented language-server features                                                               | Support implemented extension and LSP behavior; document unsupported LSP capabilities.                                                                              |
| Config, generated TS/type view, source maps | CLI flags, config, compiler and tooling docs                                                                             | Support implemented documented formats and behavior; state generated-output compatibility expectations.                                                             |
| AssemblyScript/WebAssembly escape           | Documented `as {}` integration and optional peer                                                                         | Support the implemented AssemblyScript/WebAssembly integration and publish a tested compatibility matrix.                                                           |
| Runtime/toolchain baseline                  | `engines.node >=20`, npm `>=10`; Effect v4 target; TypeScript 5.9 dev dependency plus `typescript71` compiler dependency | Node 20+ and npm 10+ are current package minimums; verify and document exact supported TypeScript and Effect ranges before 1.0.                                     |

#### Current public inventory

- **Source language:** `.fun` and `.funx`, including the implemented JSX subset;
  documented syntax and semantics are the contract. Raw `ts {}` and
  `as {}`/AssemblyScript boundaries are supported with their documented escape
  semantics.
- **Package root:** `src/index.ts` re-exports AST types, compiler/checking/query
  APIs, diagnostics, emitter, errors, formatter, lexer/tokens, LSP, parser,
  plugins, and doc tooling. The root also exports namespace objects for the
  Prettier, Zod, Bun, Vite, LSP, and doc integrations. Exact named exports are
  generated from the built declarations and need review before 1.0.
- The root's direct source modules are `src/ast/types.ts`, `src/compiler.ts`,
  `src/compiler/{check,diagnostics-json,escape-audit,incremental-build,query}.ts`,
  `src/emitter/emitter.ts`, `src/errors.ts`, `src/formatter/index.ts`,
  `src/formatter/prettier.ts`, `src/interop/zod.ts`, `src/lexer/{lexer,tokens}.ts`,
  `src/lsp/index.ts`, `src/parser/parser.ts`, `src/plugins/{bun,vite}.ts`, and
  `src/tooling/doc.ts`. Their declarations, plus the 13 package specifiers below,
  define the complete 1.0 API surface.
- **Package subpaths:** `.`, `./prettier`, `./record`, `./zod`, `./valibot`,
  `./vite`, `./bun`, `./bun/preload`, `./esbuild`, `./test`, `./callback`,
  `./js`, and `./runtime`.
- **CLI commands:** `build`, `emit`, `check`, `tsc`, `run`, `test`, `init` (alias
  `new`), `repl`, `lsp`, `fmt`, `doctor`, `explain`, `doc`, `query`,
  `pipeline-style`, `clean`, `help`, and `version`. The generated CLI reference
  is the authoritative list of flags and arguments.
- **Project configuration:** `src/compiler/project-config.ts` and the tooling guide define
  `entry`, `noTs`, `noGlobalThis`, `barePipelines`,
  `noDeepDestructure`, `maxDestructureDepth`, `effectOnly`, `allowEarlyReturns`,
  `allowHoles`, `modularEffectImports`, and `format` (`indentSize`, `lineWidth`,
  `pipelineStyle`). Compiler/plugin options such as `include`, `exclude`, and
  `sourcemap` are separate from the project config format.
- **Implemented limitations included in scope:** recursive/generic data-schema
  edges; recursive and constrained tagged-union runtime schemas; narrow checked
  callback shapes; watch mode's unsupported sourcemap/bin/no-check flags;
  opt-in framework type views; and the documented limits of adapters and JSX.
  The feature coverage map remains the detailed per-feature record.
- **Explicitly outside 1.0 scope because they are not implemented:** browser
  playground, semantic tokens, code lens, coverage-guided fuzzing, and the
  `dev`/`preview`/`add` wrappers and migration codemod listed as non-goals.

**Public API rule:** every import specifier in `package.json#exports`, plus all
named exports reachable through those entry points, is public in 1.0. Unexported
source files are implementation details. Before the API freeze, remove any
unwanted exports and add stable documentation for the retained root and subpath
symbols. No such removal should occur after 1.0 except through semver.

**Generated output rule:** generated `.ts`/`.tsx` must preserve documented
program behavior, type-checking intent, module imports, and runtime interop.
Whitespace, temporary helper names, and other unadvertised formatting details
are not compatibility guarantees. When source maps are requested, mappings must
point back to the originating FunkScript source; exact map serialization is not
stable API.

#### Toolchain evidence and open compatibility item

The current declared baseline is Node.js `>=20`, npm `>=10`, Effect `^4.2.1`,
Vite `^5.4.21 || ^6 || ^7`, and AssemblyScript `^0.28.21`. CI runs the full job
on the latest Node LTS and the package consumer check on Node 20; it uses the
locked versions of Effect, Vite, and AssemblyScript, and installs the latest
Bun. VS Code declares `^1.91.0`. These declarations are broader than the
versions actually covered by CI, so they are not yet evidence that every
version in each range is compatible.

TypeScript is a release blocker. Production code currently imports the
`typescript71` `7.1.0-beta` API, while repository development also depends on
TypeScript `^5.9.3`; there is no version matrix. TypeScript 7.1 has reached
release candidate, but has not yet reached stable as of this plan
([official RC announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/)).
Before 1.0, replace the beta dependency with a stable supported compiler API,
choose the minimum consumer TypeScript version, and add CI coverage for the
published support range. Until then, do not claim a stable TypeScript support
matrix.

#### Decisions recorded

The project owner approved supporting everything implemented and exposed in
the 1.0 release, including AssemblyScript. Partial features are included with
their documented limits. Because there are no existing users to preserve, the
project may make breaking changes before 1.0 to remove inconsistencies or shape
the public API. The 1.x compatibility policy should then use semver: breaking
changes to documented language behavior and public APIs require a major release;
additions may ship in minor releases. Effect upstream changes do not override
that rule automatically.

Remaining Phase 1 work: verify that generated declarations match the documented
public API and settle exact toolchain versions. The current CI evidence does not
validate the full ranges declared in package manifests, and the TypeScript
compiler API is still beta.

### Phase 2 — Close the documentation and scope gaps

- [x] Update `docs/compatibility.md` from the stale `0.1.x` wording to the actual
      pre-1.0 policy, and make it describe the intended 1.x guarantees.
- [x] Keep experimental status messaging until the 1.0 release and link this plan
      from the README in the meantime.
- [x] Review every **Partial**, **Planned**, and **Not implemented** row in
      `docs/feature-coverage.md`. For each, choose one of: complete before 1.0,
      exclude from the stable contract, or remove/defer the feature claim.
- [x] Review user-facing boundaries that can cause surprises: generic schema
      limitations, recursive/constrained tagged-union schemas, callback checked
      adapters, framework type views, and watch-build limits.
- [x] Add focused JSX guidance, describe Valibot conversion boundaries, and
      document the server-boundary plugin guard and its security limit.
- [x] Check the language guide, generated references, site guides, package API
      reference, examples, and README for contradictory syntax or version claims.
- [ ] Add a migration guide from the final pre-1.0 release to 1.0 if any breaking
      changes are needed.

**Exit:** every advertised capability has an accurate status, and a user can
identify the supported core without reconciling contradictory docs.

For 1.0, implemented partial features stay in scope with their current limits
documented. Planned and unimplemented rows, playground, broader pipeline
companion coverage, semantic tokens, code lens, and call hierarchy are excluded
from 1.0; the existing `dev`/`preview`/`add` wrappers and migration codemod remain
non-goals.

### Phase 3 — Validate the stable core

- [ ] Audit parser, type inference, pipeline/effect resolution, schema emission,
      source maps, formatter, and compiler diagnostics against the stable-surface
      list. Fix correctness bugs that violate documented behavior.
- [ ] Ensure every stable syntax feature has a representative language-contract
      example, negative/diagnostic coverage where relevant, and generated reference
      coverage using the existing checklist.
- [ ] Verify package exports and declaration files for the documented public API;
      confirm the documented root and subpath exports are present and internal
      source modules are not exposed as package entry points.
- [ ] Check CLI behavior and exit codes for the commands promised stable.
- [ ] Validate interop boundaries and emitted JavaScript/TypeScript against the
      supported runtime/dependency matrix.
- [ ] Review security and reliability edges of raw TypeScript/AssemblyScript
      blocks, compiler plugins, generated file writes, and project configuration.

**Exit:** no known release-blocking mismatch remains between the stable contract
and compiler output, types, diagnostics, or package contents.

Existing focused coverage provides a starting point for the audit; this is a file
inventory, not a claim that the suites have been rerun for 1.0:

| Area                                        | Existing focused coverage                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language contracts, lexer, and parser       | `tests/language-contracts.test.ts`, `tests/lexer.test.ts`, `tests/parser.test.ts`, `tests/lexer-jsx.test.ts`, `tests/parser-jsx.test.ts`, `tests/conformance-pipeline.test.ts`    |
| Pipelines and effects                       | `tests/pipeline.test.ts`, `tests/pipeline-catalog.test.ts`, `tests/thunk-pipeline.test.ts`, `tests/lsp-thunk-pipeline.test.ts`, `tests/catch-pipeline.test.ts`                    |
| Schemas and imports                         | `tests/schema.test.ts`, `tests/generic-schema-defaults.test.ts`, `tests/generic-tagged-schemas.test.ts`, `tests/imported-schemas.test.ts`, `tests/reexport-schema.test.ts`        |
| Source maps and formatting                  | `tests/sourcemap.test.ts`, `tests/formatter.test.ts`, `tests/funx-formatter.test.ts`, `tests/formatter-bare-pipelines.test.ts`                                                    |
| Diagnostics and package surface             | `tests/diagnostic-catalog.test.ts`, `tests/diagnostics-json.test.ts`, `tests/package-entrypoints.test.ts`, `tests/public-api-types.test.ts`, `tests/real-package-interop.test.ts` |
| CLI type views and mapped TypeScript checks | `tests/cli-typegen.test.ts`, `tests/vite-type-view.test.ts`, `tests/tsc-mapping.test.ts`                                                                                          |
| AssemblyScript and foreign schema adapters  | `tests/assemblyscript.test.ts`, `tests/interop-zod.test.ts`, `tests/valibot-interop.test.ts`, `tests/interop-record-algebra.test.ts`                                              |

The focused suites must be reviewed against the final stable-surface inventory;
presence alone does not prove complete coverage. Do not rerun the resource-heavy
full suite locally. Use focused local reproduction for a specific failure and
the full CI workflow for release gates.

### Phase 4 — Make release verification dependable

- [ ] Obtain a green complete CI run on the intended release commit, including
      full tests, build, type checks, formatting, lint, generated docs, site, and
      package-consumer checks.
- [x] Keep heavy suites in CI; when CI fails, reproduce only the focused failing
      test locally, then rerun the full suite in CI.
- [x] Verify the release workflow can build and package npm and VS Code artifacts,
      publish with trusted publishing, and create the expected tags.
- [x] Confirm the published npm tarball can be installed and used from a clean
      consumer project; confirm the VSIX installs and activates.
- [ ] Confirm release notes, changelog, version numbers, tags, and docs-site
      version/status agree.
- [ ] Exercise the documented recovery path for a partial publish failure in a
      safe pre-release/dry-run context, where the workflow supports it.

**Exit:** release workflow and artifacts are verified end to end, with no
unresolved CI failure or manual undocumented release step.

Evidence: the [0.2.27 / VS Code 0.1.22 release run](https://github.com/de-angelov/FunkScript/actions/runs/49916226564)
passed the 12-check release validation, extension grammar tests, package
verification, publication, and both tag jobs. Repeat the full gate on the 1.0
release candidate; this earlier pass does not certify later changes.

### Phase 5 — Release candidate and 1.0

- [ ] Publish a `1.0.0-rc.1` (or equivalent prerelease) for users to try against
      representative FunkScript projects.
- [ ] Collect compatibility and migration feedback; fix only release-blocking
      issues, publishing another candidate if necessary.
- [ ] Freeze the 1.0 contract and changelog, then publish npm `1.0.0` and the
      corresponding VS Code extension version.
- [ ] Update README, site, compatibility policy, and project status to stable
      only after publication succeeds.
- [ ] Start the 1.x compatibility policy: treat changes outside the documented
      compatibility allowances as breaking changes.

**Exit:** published artifacts, tags, docs, and support policy all identify the
same 1.0 release.

## Explicitly not required for 1.0

These are not release blockers unless Phase 1 decides otherwise:

- A browser playground.
- `dev`, `preview`, or package-manager `add` wrappers.
- An automatic migration codemod.
- Complete generic recursive schema support or recursive tagged-union runtime
  schemas, if the limits are clearly documented and diagnostics are sound.
- Semantic tokens/code lens, coverage-guided fuzzing, or broader framework route
  integrations.
- Content-addressed definition storage or cross-machine compilation caching.

## Release-blocking checklist

Do not declare 1.0 ready until all are true:

- [ ] Stable-surface inventory and 1.x compatibility policy are published.
- [ ] Partial/planned feature rows are explicitly resolved for 1.0 scope.
- [ ] README, compatibility policy, generated docs, and site agree on status.
- [ ] Stable-core audit has no known release-blocking correctness issue.
- [ ] Full CI is green on the release commit.
- [ ] npm and VS Code artifacts are verified and published, with matching tags
      and release notes.
- [ ] A user can follow the installation and migration/release documentation
      without relying on unpublished instructions.
