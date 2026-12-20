---
title: Contributing
description: Report a problem, improve an example or work on the FunkScript compiler.
---

## Report a problem

Run `npx funkscript doctor` in your project. [Open an issue](https://github.com/de-angelov/FunkScript/issues)
with the compiler version, the smallest failing program, the command you ran
and the result you expected. Include the diagnostic code and remove secrets.

## Try a change locally

```sh
git clone https://github.com/de-angelov/FunkScript.git
cd FunkScript
npm ci
npm run build
node dist/cli/index.js run examples/hello.fun
```

The [codebase guide](https://github.com/de-angelov/FunkScript/blob/main/CODEBASE.md)
maps the parser, checker, emitter and editor integrations. Add a focused test
for the behavior you change. See [language contracts](https://github.com/de-angelov/FunkScript/blob/main/docs/language-contracts-contributing.md)
for how executable examples become reference documentation.

## Improve the docs

Edit a guide under `site/src/content/docs`. For generated references, update
the [source mapped by the generator](https://github.com/de-angelov/FunkScript/blob/main/scripts/sync-site-reference-docs.mjs).
Run `npm run docs:generate` and `npm run site:check`. Describe the user-visible
change in the Unreleased section of the changelog.
