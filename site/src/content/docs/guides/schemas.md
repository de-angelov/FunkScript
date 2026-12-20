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
| A TypeScript type         | [Import its structure](../language-overview/#imported-typescript-schemas) with `schema User = from ts<UserProfile>`. |
| An existing Effect schema | Use it directly in a [pipeline](../pipelines/) or expose it to another validator below.                              |
| A Zod validator           | Wrap it with [`fromZod`](../interop-zod/).                                                                           |
| A Valibot validator       | Wrap it with [`fromValibotSchema`](../interop-valibot/).                                                             |

A TypeScript field declared as `email: string` only tells you to expect a string.
To check the email format, keep the validator that implements that rule.

## Use Effect validation in a form

Suppose the server accepts a quantity as text and converts it to a number.
Use the same decoder in the form so that both consumers receive the number.
Here `Line` is an Effect schema such as `Schema.Struct({ quantity: Schema.FiniteFromString })`. Each adapter guide includes the imports and a complete example.

| Form library                   | Synchronous decoder                         | Decoder that can suspend                                                |
| ------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------- |
| [Zod](../interop-zod/)         | `toZod(Line).safeParse(input)`              | `await toZod(Line).safeParseAsync(input)`                               |
| [Valibot](../interop-valibot/) | `v.safeParse(toValibotSchema(Line), input)` | `await v.safeParseAsync(toValibotSchema(Line, { async: true }), input)` |

These adapters decode input. Keep the original codec if you also need to
encode a value for storage. When testing a form, check the decoded value
and the field path reported for invalid input.
