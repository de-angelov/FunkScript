---
name: funkscript-dev
description: >-
  Contribute safely to the FunkScript compiler, LSP, formatter, CLI, plugins,
  and VS Code extension in this repository. Use when modifying compiler passes,
  AST nodes, CLI commands, LSP handlers, or tests in the FunkScript codebase.
---

# FunkScript Compiler & Tooling Development

Use this skill when editing the FunkScript implementation itself (`src/`, `editors/vscode/`, `scripts/`, `tests/`).

## Key Files & Architecture

Read [CODEBASE.md](../../../CODEBASE.md) for the full module map. Core pipeline:

- `src/lexer/` → `src/parser/` → `src/ast/types.ts`
- `src/compiler/` (`check.ts`, `query.ts`, `escape-audit.ts`, `diagnostics-json.ts`, `pipelines/`, `schemas/`, `rules/`)
- `src/emitter/` → `src/formatter/` → `src/plugins/` (`vite.ts`, `bun.ts`, `esbuild.ts`)
- `src/lsp/` (`server.ts`, `completion.ts`, `definition.ts`, `hover.ts`, `inlay-hints.ts`, `code-action-worker.ts`, `navigation.ts`)
- `src/cli/` (`commands.ts`, `index.ts`, `check.ts`, `query.ts`, `explain.ts`, `init.ts`, `init-skill.ts`)
- `editors/vscode/` (bundled via `esbuild` into `dist/extension.bundle.js`)

## Mandatory Rules When Editing

1. **Effect v4 style & ESLint:** Import Effect modules explicitly (e.g. `import * as Effect from "effect/Effect"`), avoid `any`, and keep `--max-warnings=0` clean.
2. **Keep generated docs & skills in sync:** Run `npm run docs:generate` after changing `src/cli/commands.ts`, `src/lsp/docs.ts`, `package.json` exports, or `examples/`. After editing application skills, run `node scripts/sync-init-skills.mjs` to refresh `src/cli/init-skill.ts`. Check the generated templates with `tests/cli-init.test.ts`.
3. **Format & pre-commit:** Run `npx prettier --write` on touched `.ts` files and `npm run fmt:check` on `.fun`/`.funx` files. Husky pre-commit runs `.lintstagedrc.json` + `tsc --noEmit`.
4. **Workspace & release safety:** Never stage or commit board workspaces. Before pushing to `main`, check `gh run list --limit 3` — do not push while `.github/workflows/release.yml` is in flight (`BASE_SHA` guard).

## Verification Gates (Match `.github/workflows/ci.yml`)

Use `npm run test:fast` (~5s) for rapid lexer/parser/formatter/LSP iteration, then verify full CI gates before pushing:

```sh
npm run build            # tsc + editors/vscode esbuild bundle
npm run check            # tsc --noEmit --noUnusedLocals --noUnusedParameters
npm run docs:check       # verifies docs/reference/* and README.md generated sections
npm run fmt:check        # formats check on src, examples, tests/fixtures/formatter
npm run fmt:ts:check     # prettier --check 'src/**/*.ts'
npm run lint             # eslint src editors/vscode/src --max-warnings=0
npm run check:idiomatic  # enforces ts { } boundary rules
npm run knip             # checks unused files, exports, dependencies (ignores untracked board workspaces)
npm run prettier:check   # markdown/prettier plugin checks
npm run test:fast        # ~5s core unit suite
npm test                 # main vitest suite
npm run test:examples    # example builds + sqlite + rest-server + init tests
npm run package:check    # npm pack + isolated consumer smoke test
```
