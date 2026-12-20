# Documentation audit archive

Based on `docs/llm-first-audit.md`.

## Priorities

- P0: Align entry-point claims with repository and CLI
- P0: Migrate featured examples to canonical arrow syntax
- P1: Versioned consistency pass for syntax reference and examples
- P1: Label implemented vs proposed behavior
- P2: Reuse existing TypeScript/Prettier/Vitest tooling

## Follow-up tasks

- TASK-073: Migrate canonical showcase examples
- TASK-074: Label implemented versus proposed language behavior

## Status

- Labelling (P1, TASK-074): the [feature map](../../site/src/content/docs/reference/features.md) labels every listed feature as shipped,
  partial, planned, not implemented, or non-goal, and cross-links the repository's `docs/feature-coverage.md`.
- Entry-point and command claims (P0): the overview, tooling guide, and feature map now list the
  current command set, including `test`, and state that `dev`, `preview`, and `add` are not provided.
- Reference coverage (P1/P2): the site now includes the full generated language, CLI, package entry
  point, diagnostics, example, and tested-example references. `npm run docs:generate` regenerates
  both the repository references and their site copies, and `npm run docs:check` verifies they are
  current. FunkScript code fences use a local TextMate grammar for syntax highlighting.
- Consistency pass (P1): the generated language catalogue and syntax guide now agree on data-last
  `|>` semantics and tagged-union runtime support.
- Showcase migration (TASK-073): complete. The featured examples use canonical `=>` arrows and are
  checked by `fmt:check`, `docs:check`, and the example tests.
- Hosting: the Astro/Starlight site is deployed to GitHub Pages at
  <https://denisangelov.xyz/FunkScript/> by the `Deploy docs site` workflow. The canonical
  `site` URL enables sitemap generation, and `site/dist` is published as the Pages artifact.
- Open: expanding the language reference beyond the LSP hover catalogue.
