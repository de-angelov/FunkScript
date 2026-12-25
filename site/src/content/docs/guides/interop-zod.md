---
title: "Zod interoperability"
description: "Decode Zod objects in FunkScript and reuse Effect decoders inside Zod forms."
---

Use `funkscript/schema` to share validation rules between Zod and Effect Schema.
In a FunkScript project, install Zod with `npm install zod@4`.

## Decode a Zod object in FunkScript

If the form already uses Zod, import its validator or define it once as below.
Wrap the validator outside the request handler.

```funkscript
import { z } from "zod"
import { fromZod } from "funkscript/schema"

export CustomerZod = z.object({
  name: z.string()
  email: z.string().email()
})

export CustomerSchema = fromZod(CustomerZod)

export parseCustomer = (dict: Unknown) =>
  effect {
    payload <- dict |> decode(CustomerSchema)
    => payload
  }
```

With `{ name: "Ada", email: "ada@example.com" }`, the effect succeeds with
the customer. With `email: "ada"`, decoding fails before the handler uses
the customer. Use the effect's failure channel to handle the invalid request.

## Use Effect validation in Zod

A form sends a quantity as text. Use an Effect decoder to turn it into a
number, then compose it with an existing Zod object.

```ts
import { Schema } from "effect";
import { z } from "zod";
import { toZod } from "funkscript/schema";

const Line = Schema.Struct({ quantity: Schema.FiniteFromString });
const Form = z.object({ line: toZod(Line) });

const valid = Form.safeParse({ line: { quantity: "3" } });
if (valid.success) console.log(valid.data.line.quantity); // 3 (number)

const invalid = Form.safeParse({ line: { quantity: "three" } });
if (!invalid.success) console.log(invalid.error.issues[0]?.path);
// ["line", "quantity"]
```

Use the path to show the error beside the quantity field. Keep the original
Effect codec for encoding. The Zod wrapper is a transform, so access object
fields on the original schema if you need to inspect them.

## Choose a parser

| Source | Synchronous                                        | Asynchronous                                                |
| ------ | -------------------------------------------------- | ----------------------------------------------------------- |
| Zod    | `Schema.decodeUnknownSync(fromZod(source))(input)` | `await Schema.decodeUnknownPromise(fromZod(source))(input)` |
| Effect | `toZod(source).safeParse(input)`                   | `await toZod(source).safeParseAsync(input)`                 |

Use the asynchronous form when validation waits for a Promise. Inside Effect
use `Schema.decodeUnknownEffect(fromZod(source))(input)` to compose the
operation with the rest of the program.

See also [Valibot interoperability](../interop-valibot/) and the [package entry points](../../reference/api/).
