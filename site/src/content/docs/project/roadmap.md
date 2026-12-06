---
title: Roadmap
description: Status of FunkScript capabilities that are partial, planned, or deliberately declined.
---

The [feature map](/reference/features/) is the complete status inventory. This page summarizes the
work that is not fully shipped. The repository's `docs/proposal.md` and `docs/pit-of-success.md`
record design history; they are not implementation contracts.

## Partial

These capabilities work, with a documented limit or an incomplete exposure:

- **Generic data-schema factories:** no defaults, recursive declarations, or generic applications in
  `SchemaInput`.
- **Generic and recursive tagged-union runtime schemas:** monomorphic tagged unions emit a
  `Schema.TaggedUnion` companion and decoder; generic and recursive tagged unions remain
  type-only at runtime.
- **Lexer and parser fuzzing:** a deterministic random and truncated-input harness runs in the
  test suite; there is no coverage-guided fuzzer yet.
- **Checked callback adapters (`funkscript/callback`):** only a narrow subset of callback-bearing
  records gets generated checks.
- **Valibot adapter (`funkscript/valibot`):** exported, with no user guide yet.
- **Server/client boundary (`serverBoundary`):** available in the plugins, not yet documented in depth.
- **Watch builds:** reject `--sourcemap`, `--bin`, and `--no-check`.
- **Leading `and` / `or` continuations:** not supported.
- **Framework integration:** route configuration and type views work, but framework behavior is outside
  FunkScript's own tests.
- **Effect tests:** the `@effect/vitest` pattern is documented, but it depends on the project's packages.

## Planned

These are described as future work and are not accepted or provided today:

- A browser playground that shows source and output side by side.
- Unicode identifiers (identifiers are ASCII-only).
- Complete companion-module resolution for bare pipeline stages (see the pipeline auto-resolution plan
  in the repository).

## Not implemented

No plan is recorded for these language-server capabilities: semantic tokens, code lens, and call
hierarchy.

## Declined and non-goals

These are deliberately not provided:

- `dev`, `preview`, and `add` CLI wrappers. Use Vite, your framework, and your package manager.
- An automatic explicit-return migration codemod. The compiler diagnoses missing returns instead.
- Classes, `new`, `this`, loops, ternaries, bitwise operators, TypeScript `as` casts, and other
  JavaScript forms. See the repository's `docs/rejected-syntax.md` for the alternatives.
