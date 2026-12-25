---
title: "Valibot interoperability"
description: "Decode synchronous and asynchronous inputs with Effect Schema and Valibot while preserving transformations and validation paths."
---

Use `funkscript/schema` when one library defines your schema and the other
needs to validate input. Install `valibot` in your application and keep the
validation rules in one place.

Existing imports of `fromValibotSchema` and `toValibotSchema` still work as aliases
for `fromValibot` and `toValibot`.

| Source                      | Adapter                              | Parse with                                                    |
| --------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Synchronous Effect schema   | `toValibot(schema)`                  | `v.safeParse`                                                 |
| Asynchronous Effect schema  | `toValibot(schema, { async: true })` | `v.safeParseAsync`                                            |
| Synchronous Valibot schema  | `fromValibot(schema)`                | `Schema.decodeUnknownSync` or `wrapped(input)`                |
| Asynchronous Valibot schema | `fromValibot(schema)`                | `Schema.decodeUnknownPromise` or `Schema.decodeUnknownEffect` |

## Use an Effect decoder in Valibot

The adapter runs the original decoder. Refinements, defaults, transformations,
tuples, records, tagged unions and recursive schemas follow Effect's behavior.
The Valibot input type is the encoded type and the output is the decoded type.

```ts
import * as Schema from "effect/Schema";
import * as v from "valibot";
import { toValibot } from "funkscript/schema";

const Quantity = Schema.FiniteFromString.check(Schema.isGreaterThan(0));
const Line = toValibot(Schema.Struct({ quantity: Quantity }));
const Cart = v.object({ lines: v.array(Line) });

const cart = v.parse(Cart, { lines: [{ quantity: "3" }] });
// cart.lines[0].quantity is the number 3.

const invalid = v.safeParse(Cart, { lines: [{ quantity: "-1" }] });
if (!invalid.success) {
  console.log(v.getDotPath(invalid.issues[0])); // lines.0.quantity
}
```

Use `Schema.FiniteFromString` to reject nonnumeric text. Effect's
`Schema.NumberFromString` can produce `NaN`, and the adapter preserves that result.

## Use Valibot in Effect

`fromValibot` reads the schema's `async` flag and selects the corresponding
Valibot parser. A synchronous wrapper also supports a direct call.

```ts
import * as Schema from "effect/Schema";
import * as v from "valibot";
import { fromValibot } from "funkscript/schema";

const Name = fromValibot(v.pipe(v.string(), v.trim(), v.nonEmpty()));
const name = Name(" Ada "); // "Ada"

const User = fromValibot(
  v.objectAsync({
    name: v.pipeAsync(
      v.string(),
      v.checkAsync(async (value) => value !== "admin", "Reserved name"),
    ),
  }),
);

const user = await Schema.decodeUnknownPromise(User)({ name: "Ada" });
```

Use `Schema.decodeUnknownEffect(User)` to compose decoding with an Effect program.
Validation failures carry the original message and path. In this example,
`"admin"` produces `"Reserved name"` at `name`.

## Asynchronous Effect decoding

Choose async mode when the decoder can suspend, including when a nested
default needs to await a value. The adapter runs the decoder once per parse.

```ts
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as v from "valibot";
import { toValibot } from "funkscript/schema";

const Settings = Schema.Struct({
  enabled: Schema.Boolean.pipe(
    Schema.withDecodingDefaultKey(Effect.promise(async () => true)),
  ),
});
const validator = toValibot(Settings, { async: true });
const settings = await v.parseAsync(validator, {}); // { enabled: true }
```

## Boundaries and migration

- `toValibot` accepts decoders with no outstanding Effect service requirements.
  Supply dependencies in your Effect application before using a service-dependent decoder.
- The result is a Valibot pipeline. Code that previously inspected native
  `entries`, `options` or a specific schema `type` should inspect the original
  schema instead. Compose validation with `v.pipe` or `v.pipeAsync`.
- These adapters cover decoding. A one-way transformation has no automatic
  inverse. Keep the original Effect codec for encoding.
- Use async parsing whenever a check can suspend. Synchronous parsing cannot
  wait for a Promise.

See also [Zod interoperability](../interop-zod/), the [package entry points](../../reference/api/) and [feature map](../../reference/features/).
