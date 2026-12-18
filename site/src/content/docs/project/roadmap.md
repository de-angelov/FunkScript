---
title: Roadmap
description: Status of FunkScript capabilities that are partial, planned, or deliberately declined.
---

The [feature map](../../reference/features/) is the complete status inventory. This page summarizes the
work that is not fully shipped. The repository's archived `docs/archive/language-proposal.md` and `docs/pit-of-success.md`
record design history; they are not implementation contracts.

See the repository's [FunkScript 1.0 readiness plan](https://github.com/de-angelov/FunkScript/blob/main/docs/roadmap-1.0.md)
for the stable-surface contract and release gates.

## Partial

These capabilities work, with a documented limit or an incomplete exposure:

- **Generic data-schema factories:** no recursive declarations or generic applications in
  `SchemaInput`; field defaults are supported.
- **Recursive and constrained tagged-union runtime schemas:** non-recursive, unconstrained
  generic unions emit schema factories; recursive and constrained tagged unions remain type-only.
- **Lexer and parser fuzzing:** a deterministic random and truncated-input harness runs in the
  test suite; there is no coverage-guided fuzzer yet.
- **Checked callback adapters (`funkscript/callback`):** only a narrow subset of callback-bearing
  records gets generated checks.
- **Valibot adapter (`funkscript/valibot`):** supported Effect AST conversion is partial; the
  synchronous validation direction and unsupported schema nodes are documented in the
  [Valibot guide](../../guides/interop-valibot/).
- **Framework type views:** framework route/type-view behavior is opt-in and framework-specific
  behavior is outside FunkScript's test suite.
- **Watch builds:** reject `--sourcemap`, `--bin`, and `--no-check`.
- **Effect tests:** the `@effect/vitest` pattern is documented, but it depends on the project's packages.

## Planned

These are described as future work and are not accepted or provided today:

- A browser playground that shows source and output side by side.
- Companion coverage beyond the current pipeline catalog (see the auto-resolution plan in the
  repository).

## Not implemented

No plan is recorded for these language-server capabilities: semantic tokens, code lens, and call
hierarchy.

## Declined and non-goals

These are deliberately not provided:

- `dev`, `preview`, and `add` CLI wrappers. Use Vite, your framework, and your package manager.
- An automatic explicit-return migration codemod. The compiler diagnoses missing returns instead.
- Classes, `new`, `this`, loops, ternaries, bitwise operators, TypeScript `as` casts, and other
  JavaScript forms. See the repository's `docs/rejected-syntax.md` for the alternatives.
