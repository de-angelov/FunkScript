---
title: "Package Entry Points"
description: "Importable funkscript package entry points and the implementation modules they resolve to."
---

Package: `funkscript`.

See the [public API guide](https://github.com/de-angelov/FunkScript/blob/main/docs/public-api.md) for supported usage and stability guarantees.

| Import                   | Implementation                  |
| ------------------------ | ------------------------------- |
| `funkscript`             | `./dist/index.js`               |
| `funkscript/prettier`    | `./dist/formatter/prettier.js`  |
| `funkscript/record`      | `./dist/interop/record.js`      |
| `funkscript/zod`         | `./dist/interop/zod.js`         |
| `funkscript/valibot`     | `./dist/interop/valibot.js`     |
| `funkscript/vite`        | `./dist/plugins/vite.js`        |
| `funkscript/bun`         | `./dist/plugins/bun.js`         |
| `funkscript/bun/preload` | `./dist/plugins/bun-preload.js` |
| `funkscript/esbuild`     | `./dist/plugins/esbuild.js`     |
| `funkscript/test`        | `./dist/testing/index.js`       |
| `funkscript/callback`    | `./dist/interop/callback.js`    |
| `funkscript/js`          | `./dist/interop/js.js`          |
| `funkscript/runtime`     | `./dist/interop/runtime.js`     |
