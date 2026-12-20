---
title: Roadmap
description: See which capabilities are planned and where current features have limits.
---

## Planned

- **More pipeline companions.** Extend the set of modules that can resolve a bare stage from its input type.

These items have no announced release date. See the [changelog](../changelog/) for released changes.

## Current limits

- **Browser playground.** The [Playground](../../playground/) runs an exported `main` for up to five seconds and shows its output alongside the generated code. JSX results appear as text. Use a local project for network requests, files and additional packages. Full project type-checking and type-directed pipeline companion inference run in the CLI.
- **Schemas.** Generic record fields support defaults. Recursive or constrained tagged unions remain type-only. Use a non-recursive, unconstrained union when you need a generated runtime schema.
- **Foreign callbacks.** `funkscript/callback` checks sync, Void, Promise and Effect callbacks, including mixed contracts, optional `Option` fields, defaults, rest parameters, `Array`/`Record` containers and richer tagged payloads. Generic or recursive contracts and opposite-direction callbacks need explicit adapters.
- **Watch builds.** Run a separate production build for source maps or executable output. Watch mode rejects `--sourcemap`, `--bin` and `--no-check`.
- **Editors.** Use hover, completion and go-to-definition. Semantic tokens, code lenses and call hierarchy are unavailable.

See the [feature map](../../reference/features/) for the full list and
[compatibility](../../guides/compatibility/) for guidance on upgrading.
