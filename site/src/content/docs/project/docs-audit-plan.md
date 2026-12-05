---
title: Docs Audit Plan
---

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

- Labelling (P1, TASK-074): the [feature map](/reference/features/) labels every listed feature as shipped,
  partial, planned, not implemented, or non-goal, and cross-links the repository's `docs/feature-coverage.md`.
- Entry-point and command claims (P0): the overview, tooling guide, and feature map now list the
  current command set, including `test`, and state that `dev`, `preview`, and `add` are not provided.
- Open: showcase migration (TASK-073) and a version-consistency pass for the syntax reference.
