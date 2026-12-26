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

## Optional props and request fields

A React component can accept a missing prop without a separate `Partial` type.

```funkscript
export Label = (props: { text: JSNullish<String> }) =>
  match props.text
    | Some(text) => <span>{text}</span>
    | None(Null) => <span>Cleared</span>
    | None(Undefined) => <span>Not provided</span>
```

`<Label />` renders “Not provided”. Use a single `None` arm when both
absence cases should render the same way.

In a named request schema, use `text: JSNullish<String>` to accept a missing
key, `null`, `undefined` or a string. Use `text: String |> optionalKey` for
a key that must be a string when present. Use `text: String |> NullishOr`
when the key must exist and its value may be nullish. Both nullish forms
support the same `Some` and `None` patterns without a type annotation.

## Derive record schemas

Use `pick`, `omit` and `map(optionalKey)` directly in a `schema` pipeline. Start
with an explicit list of public fields so adding a private field to the account
cannot expose it through the public profile.

```funkscript
export schema Account = {
  id: String
  name: String |> check(isMinLength(1))
  bio: String
  internalNote: String
}

export schema PublicProfile = Account |> pick(["id", "name", "bio"])

export schema EditableProfile = PublicProfile |> omit(["id"])

export schema ProfilePatch = EditableProfile |> map(optionalKey)
```

Decoding an account with `PublicProfile` drops `internalNote`. The next step
removes `id` from the editable fields. A patch can supply just `{ name: "Ada" }`
or omit both keys. The original name check still rejects an empty string.
Here `optionalKey` allows omission and rejects explicit `undefined` or `null`.

The compiler emits `Account.mapFields(Struct.pick(["id", "name", "bio"]))`
and `EditableProfile.mapFields(Struct.map(Schema.optionalKey))`. It supplies
the Effect imports. Named imports and local bindings take precedence.
Each derived schema has its own inferred type and decoder.

You can chain the steps in one declaration.

```funkscript
schema Patch = PublicProfile |> omit(["id"]) |> map(optionalKey)
```

Explicit `mapFields` still works. Use it for custom field transformations
such as `Account |> mapFields(transformFields)`.

Field validators survive projection. Effect drops checks on the whole record
by default. Reapply any cross-field rules that still hold after changing the
fields. Use `pick` for editable fields too if the public view may gain new
read-only fields.

[Run the complete example](https://github.com/de-angelov/FunkScript/blob/main/examples/schema-derivation.fun) with `funkscript run examples/schema-derivation.fun`.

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
