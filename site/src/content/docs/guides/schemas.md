---
title: Choose a schema
description: Decide where to define validation rules and how to reuse them across FunkScript, TypeScript, Zod and Valibot.
---

Start with the code that already knows what valid data looks like. For example,
if your form validates a customer with Zod, reuse that validator when the
server decodes the request. This keeps both checks in sync when the rules change.

| What you have             | What to use                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A new data model          | [Declare a FunkScript schema](../syntax/#schemas-and-errors) to get a type and an Effect validator together.         |
| A TypeScript type         | [Import its structure](../language-overview/#imported-typescript-schemas) with `User = fromTs(UserProfile)`. |
| An existing Effect schema | Use it directly in a [pipeline](../pipelines/) or expose it to another validator below.                              |
| A Zod validator           | Wrap it with [`fromZod`](../interop-zod/).                                                                           |
| A Valibot validator       | Wrap it with [`fromValibot`](../interop-valibot/).                                                             |

## Import schema adapters

```funkscript
import { fromTs, fromZod, fromValibot } from "funkscript/schema"
import type { UserProfile } from "./models.js"
import { ProductZod, OrderValibot } from "./validators.js"

export User = fromTs(UserProfile)
export Product = fromZod(ProductZod)
export Order = fromValibot(OrderValibot)
```

Each uppercase binding above gives you a runtime schema and a type for the
decoded value. Exporting the binding exports both. For example, if products
have a numeric price and orders have a numeric count, you can write

```funkscript
export total = (product: Product, order: Order): Number =>
  product.price * order.count

export readUser = (input: Unknown): User => User(input)
export validateOrder = (input: Unknown) => input |> decode(Order)
```

A direct call throws on invalid input and requires synchronous validation.
Use `input |> decode(Order)` for asynchronous validators or to handle failures
in an Effect. The companion type reflects the output after any transformations.

In FunkScript, `fromTs` reads a type at compile time. Its import
disappears from generated code. In JavaScript and TypeScript, the module
exports four runtime functions. Use `fromZod` or `fromValibot` to wrap a validator
and `toZod` or `toValibot` to expose an Effect decoder to a form.

The existing `funkscript/zod` and `funkscript/valibot` paths remain available.

A TypeScript field declared as `email: string` only tells you to expect a string.
To check the email format, keep the validator that implements that rule.

## Use Effect validation in a form

Suppose the server accepts a quantity as text and converts it to a number.
Use the same decoder in the form so that both consumers receive the number.
Here `Line` is an Effect schema such as `Schema.Struct({ quantity: Schema.FiniteFromString })`. Each adapter guide includes the imports and a complete example.

| Form library                   | Synchronous decoder                         | Decoder that can suspend                                                |
| ------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------- |
| [Zod](../interop-zod/)         | `toZod(Line).safeParse(input)`              | `await toZod(Line).safeParseAsync(input)`                               |
| [Valibot](../interop-valibot/) | `v.safeParse(toValibot(Line), input)` | `await v.safeParseAsync(toValibot(Line, { async: true }), input)` |

These adapters decode input. Keep the original codec if you also need to
encode a value for storage. When testing a form, check the decoded value
and the field path reported for invalid input.
