# Documentation map

## Current, verified documentation

The published guides and generated references are hosted at
<https://funkscript.denisangelov.xyz>. The site deploys from this repository through the
`Deploy docs site` GitHub Pages workflow; see [CI and release operations](ci-release.md#documentation-site).

Start with the [feature coverage map](feature-coverage.md) to find what FunkScript provides and
whether each feature is shipped, partial, or planned. It links to the authoritative source for each
item and does not repeat language rules.

The [language syntax guide](syntax.md) is the authoritative reference for language rules
implemented by the current compiler. It also includes explicitly marked **Planned** material;
those sections describe future work, not accepted syntax. The [generated language catalogue](reference/language.md)
is the catalogue of editor hover documentation, generated from `src/lsp/docs.ts` and used
by the language server. It complements the syntax guide; it does not define implemented
language rules.

- [Feature coverage map](feature-coverage.md) — categorized inventory of language, tooling, LSP, integration, and planned features.
- [CLI reference](reference/cli.md) — generated from `src/cli/commands.ts`.
- [Diagnostic code reference](reference/diagnostics.md) — stable codes, classifications, and explanations.
- [Package API](reference/api.md) — generated from `package.json` exports.
- [Checked foreign callbacks](callback-boundaries.md) — explicit runtime boundary adapters and their limits.
- [Valibot interoperability](interop-valibot.md) — supported directions, schema subset, and async limitation.
- [Language syntax guide](syntax.md) — authoritative guide to implemented syntax, with clearly marked planned material.
- [Numeric comparison contributor walkthrough](language-change-journey.md) — implementation guide for contributors; `syntax.md` remains the authoritative language reference.
- [Language catalogue](reference/language.md) — generated from the LSP documentation source and used for editor hover help.
- [Runnable example inventory](reference/examples.md) — generated from the `examples/` tree; every entry is compiled by `npm run test:examples`.
- [Tested language examples](reference/tested-examples.md) — generated from tested compiler contract snippets.
- [CI and release operations](ci-release.md) — operational workflow.
- [Tooling](tooling.md) and [toolchain](toolchain.md) — supported integration guidance.
- [Language compatibility policy](compatibility.md) — pre-1.0 breaking-change policy and the planned semver contract for 1.x.
- [Package entry point migration](package-entrypoint-migration.md) — replacements for removed duplicate import paths.

## Authoritative sources and drift maintenance

To prevent documentation drift, documentation facts are categorized into generated references, automated code-asserted facts, and intentionally manual guidance:

| Documentation Section                                                                     | Category      | Authoritative Source                                               | Automated Drift Protection                                                     |
| ----------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| CLI commands & flags (`docs/reference/cli.md`)                                            | Generated     | `src/cli/commands.ts` (`CLI_COMMANDS`)                             | `npm run docs:check`, `tests/cli-help.test.ts`                                 |
| Package entry points (`docs/reference/api.md`)                                            | Generated     | `package.json` (`exports`)                                         | `npm run docs:check`, `tests/reference-docs.test.ts`                           |
| Hover language catalogue (`docs/reference/language.md`)                                   | Generated     | `src/lsp/docs.ts` (`DOC_CATALOG`)                                  | `npm run docs:check`, `tests/lsp-docs.test.ts`                                 |
| Diagnostic codes (`docs/reference/diagnostics.md`)                                        | Code-asserted | `src/compiler/diagnostic-catalog.ts` (`DIAGNOSTIC_CATALOG`)        | `tests/diagnostic-catalog.test.ts`                                             |
| Example inventory (`docs/reference/examples.md`, `README.md`)                             | Generated     | `examples/` files                                                  | `npm run docs:check`, `npm run test:examples`                                  |
| Tested language examples (`docs/reference/tested-examples.md`)                            | Generated     | `tests/fixtures/language-contracts/`                               | `npm run docs:check`, `tests/reference-docs.test.ts`                           |
| Project facts (`README.md`)                                                               | Generated     | `package.json` (`version`, `dependencies.effect`)                  | `npm run docs:check`                                                           |
| Lexer keywords (`docs/syntax.md` §1.5, generated block)                                   | Code-asserted | `src/lexer/tokens.ts` (`KEYWORDS`)                                 | `npm run docs:check`, `tests/reference-docs.test.ts`, `tests/lsp-docs.test.ts` |
| Pipeline companions (`docs/syntax.md` §5.1, `docs/compatibility.md#4`)                    | Code-asserted | `src/compiler/pipelines/catalog.ts` (`PIPELINE_COMPANION_CATALOG`) | `tests/reference-docs.test.ts`                                                 |
| Repository scripts (`docs/tooling.md#package-scripts-in-this-repository`)                 | Code-asserted | `package.json` (`scripts`)                                         | `tests/reference-docs.test.ts`                                                 |
| Feature coverage (`docs/feature-coverage.md`)                                             | Manual        | Source files and docs linked from each row                         | Manual review; verify links against `src/` when features change                |
| Language semantics & grammar (`docs/syntax.md`)                                           | Manual        | Verified compiler tests in `tests/`                                | Manual review / test suite                                                     |
| Compatibility & deprecation policy (`docs/compatibility.md`)                              | Manual        | Human project decisions recorded in the 1.0 readiness plan          | Manual review against the published semver contract                            |
| Explicit-return migration decision (`docs/tooling.md#explicit-return-migration-decision`) | Manual        | Human project decisions (TASK-104, TASK-166)                       | Manual review against the documented non-goal                                  |
| Toolchain helper instructions (`docs/toolchain.md`)                                       | Manual        | `scripts/toolchain.{sh,ps1}`                                       | Tested in `tests/toolchain.test.ts`                                            |
| Benchmark baseline numbers (`docs/toolchain.md`)                                          | Manual        | Reference host runs (`AMD Ryzen AI 7 350`)                         | Host-dependent informational baselines                                         |

### Maintenance workflow

1. When adding or altering CLI commands, update `src/cli/commands.ts`.
2. When adding or altering hover documentation, update `src/lsp/docs.ts`.
3. When adding runnable examples in `examples/`, or updating package metadata, run `npm run docs:generate`.
4. Run `npm run docs:check` to verify that generated documentation matches current code before committing.
5. Automated test suites (`tests/reference-docs.test.ts`, `tests/cli-help.test.ts`, `tests/lsp-docs.test.ts`) assert keyword counts, companion module names, and package scripts.

## Proposals and historical reference

The remaining documents record design exploration, audits, or earlier language proposals. They
are useful context, but they are not the current implementation contract and their code fragments
are not validated as runnable examples. When they disagree with the current documentation, the
current verified documentation wins.

- [Interop ergonomics design exercise](design-interop-ergonomics.md) — candidate language changes grounded in Country Rank 2.
- [Tooling review](tooling-review.md) — snapshot of the project toolchain with prioritized recommendations; not an implementation contract.
- [Language proposal](proposal.md) — original design proposal; its Planned sections are candidates, not contracts.
- [Pit of success](pit-of-success.md) — design rationale and guardrail catalogue; implemented guardrails are cross-checked against [syntax.md](syntax.md) and [feature-coverage.md](feature-coverage.md).
- [Rejected syntax](rejected-syntax.md) — rejected alternatives and their replacements.
- [Pipeline auto-resolution plan](pipeline-auto-resolution-plan.md) — plan for resolving more bare pipeline stages.
- [Optional arguments](optional-arguments.md), [performance baseline](performance-baseline.md), and [review architecture proposal](review-architecture-proposal.md) — design notes and measurements.
- [Design: compatibility policy](design-compatibility-policy.md) and [design: explicit-return migration](design-explicit-return-migration.md) — decision records behind [compatibility.md](compatibility.md) and [tooling.md](tooling.md#explicit-return-migration-decision).
- [Language feature checklist](language-feature-checklist.md) — contributor checklist for syntax changes; [grammar.ebnf](grammar.ebnf) — formal grammar sketch that [syntax.md](syntax.md) appendix A summarizes.
- `DOGFOODING.md`, `llm-first-audit.md`, `cleanup-review-report.md`, `design-effect-comparison-functions.md`, `ast-spec.md`, and `prototypes/` — audits, experiments, and historical notes.
- [TypeScript schema conversion decision survey](design-typescript-schema.md) — historical decision brief preceding the implemented imported TypeScript schemas in [syntax.md](syntax.md) §8.4.
