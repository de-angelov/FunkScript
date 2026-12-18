---
title: Valibot interoperability
description: Use FunkScript's adapters to cross between Effect Schema and Valibot.
---

FunkScript exports two adapters from `funkscript/valibot`. Install Valibot as a
direct dependency in your project when importing its APIs.

## Wrap Valibot validation as an Effect schema

`fromValibotSchema` preserves inferred input/output types and maps Valibot issue
paths and messages into Effect Schema decode errors.

```ts
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as v from "valibot";
import { fromValibotSchema } from "funkscript/valibot";

const User = fromValibotSchema(
  v.object({
    name: v.string(),
    age: v.pipe(v.number(), v.minValue(0)),
  }),
);

const decodeUser = Schema.decodeUnknownEffect(User);
const user = await Effect.runPromise(decodeUser({ name: "Ada", age: 37 }));
```

The adapter currently uses Valibot's synchronous `safeParse`; asynchronous
Valibot schemas are not supported.

## Convert an Effect schema to Valibot

`toValibotSchema` supports strings, numbers, booleans, bigints, literals,
supported arrays and objects, optional values, unions, and tagged object unions.

```ts
import * as Schema from "effect/Schema";
import * as v from "valibot";
import { toValibotSchema } from "funkscript/valibot";

const User = Schema.Struct({
  name: Schema.String,
  age: Schema.Number,
  nickname: Schema.optional(Schema.String),
});

const valibotUser = toValibotSchema(User);
const result = v.safeParse(valibotUser, { name: "Ada", age: 37 });
```

Conversion is partial, not lossless: unsupported Effect AST nodes such as
refinements or transformations throw a `TypeError`. Keep the Effect schema as the
source of truth when its full behavior is required.

See the [feature map](../../reference/features/) and
[package entry points](../../reference/api/) for the supported package surface.
