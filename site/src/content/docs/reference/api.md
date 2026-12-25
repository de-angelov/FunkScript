---
title: "Package Entry Points"
description: "Choose an import for a compiler tool, build plugin, validator, test or JavaScript integration."
---

Package: `funkscript`.

For schema adapters, [choose a schema](../../guides/schemas/) or go directly to [Zod](../../guides/interop-zod/) or [Valibot](../../guides/interop-valibot/).

See the [public API guide](https://github.com/de-angelov/FunkScript/blob/main/docs/public-api.md) for supported usage and stability guarantees.

## Usage by import

### `funkscript`

Embed the compiler in a Node tool. Run the returned Effect to get TypeScript.

```ts
import { compileString } from "funkscript";
const program = compileString("export answer = 42");
```

### `funkscript/prettier`

Register the formatter in prettier.config.mjs.

```ts
import plugin from "funkscript/prettier";
export default { plugins: [plugin] };
```

### `funkscript/record`

Remove an internal field without changing the source record.

```ts
import { omit } from "funkscript/record";
const profile = omit({ name: "Ada", internal: true }, ["internal"]);
```

### `funkscript/schema`

Convert validators with `fromZod`, `toZod`, `fromValibot` and `toValibot`. In FunkScript, you can also import `fromTs` here for `User = fromTs(UserType)`. The compiler erases that import.

```ts
import { z } from "zod";
import { fromZod, toValibot } from "funkscript/schema";
const Name = fromZod(z.string().trim());
const FormName = toValibot(Name);
```

### `funkscript/zod`

Decode an existing Zod validator in Effect.

```ts
import { z } from "zod";
import { fromZod } from "funkscript/zod";
const Name = fromZod(z.string().trim().min(1));
```

### `funkscript/valibot`

Expose an Effect decoder to a Valibot form.

```ts
import { Schema } from "effect";
import { toValibot } from "funkscript/valibot";
const Quantity = toValibot(Schema.FiniteFromString);
```

### `funkscript/vite`

Add the compiler to vite.config.ts for development and production builds.

```ts
import { funkscriptPlugin } from "funkscript/vite";
export default { plugins: [funkscriptPlugin()] };
```

### `funkscript/bun`

Pass the plugin to Bun.build when bundling an application.

```ts
import { funkscriptBunPlugin } from "funkscript/bun";
const plugins = [funkscriptBunPlugin()];
```

### `funkscript/bun/preload`

Register the loader before importing FunkScript modules in a Bun preload file. Run bun --preload funkscript/bun/preload src/index.fun to register it from the CLI instead.

```ts
import "funkscript/bun/preload";
```

### `funkscript/esbuild`

Pass the plugin to esbuild.build in a Node build script.

```ts
import { funkscriptEsbuildPlugin } from "funkscript/esbuild";
const plugins = [funkscriptEsbuildPlugin()];
```

### `funkscript/test`

Write a test inside the Vitest or Bun runner.

```ts
import { test, expect } from "funkscript/test";
test("trims input", () => expect(" Ada ".trim()).toBe("Ada"));
```

### `funkscript/callback`

Check the argument tuple and return value of a foreign callback.

```ts
import { Schema } from "effect";
import { checkedSync } from "funkscript/callback";
const abs = checkedSync(Math.abs, Schema.Tuple([Schema.Number]), Schema.Number);
abs(-3); // 3
```

### `funkscript/js`

Wrap a JavaScript call in an Effect. Pass true when a missing value should become an Option.

```ts
import { jsInterop } from "funkscript/js";
const readName = jsInterop(
  () => new URLSearchParams("name=Ada").get("name"),
  true,
);
```

### `funkscript/runtime`

Compiler-managed helpers. Generated code can apply a default to an undefined prop. In application code, declare the default on the field.

```ts
import { withDefault } from "funkscript/runtime";
const count = withDefault(undefined, 0); // 0
```

### `funkscript/effect`

Turn an Option, Result, boolean, predicate, or empty-array check into a typed Effect guard. See the [Effect guard guide](https://github.com/de-angelov/FunkScript/blob/main/docs/public-api.md#effect-guards).

```ts
import { Option } from "effect";
import { requireSomeOr } from "funkscript/effect";
const readName = requireSomeOr(Option.some("Ada"), { _tag: "MissingName" });
```

## Implementation files

| Import                   | Implementation                  |
| ------------------------ | ------------------------------- |
| `funkscript`             | `./dist/index.js`               |
| `funkscript/prettier`    | `./dist/formatter/prettier.js`  |
| `funkscript/record`      | `./dist/interop/record.js`      |
| `funkscript/schema`      | `./dist/interop/schema.js`      |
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
| `funkscript/effect`      | `./dist/effect/guards.js`       |
