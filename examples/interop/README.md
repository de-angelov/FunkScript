# Interop examples

`funkscript/record` exports a small immutable omission helper for typed records. Its distributive
return type retains discriminated union members. It copies enumerable own string and
symbol keys; it does not make open object types exact.

```funkscript
import { omit } from "funkscript/record"
export buttonProps = omit(props, ["internal"])
```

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

## Zod Interop

`funkscript/schema` provides a bidirectional interop adapter between
Effect's `Schema` (`effect/Schema`) and external `zod` schemas.

- `fromZod(zodSchema)`: Wraps an external Zod schema into an Effect `Schema` for use in FunkScript
  pipelines (`dict |> decode(Schema)`), runtime boundary validation, and pattern matching.
- `toZod(schema)`: Converts a FunkScript/Effect schema into a standard Zod schema implementing
  `z.ZodType` (supporting `.safeParse()`, `.parse()`, `.safeParseAsync()`, and `~standard`).

```funkscript
import { z } from "zod"
import { fromZod, toZod } from "funkscript/schema"

# Wrap third-party Zod schema into FunkScript/Effect schema:
ThirdPartyUser = z.object({
  id: z.string().uuid(),
  email: z.string().email()
})
UserSchema = fromZod(ThirdPartyUser)

# Use in pipelines:
processUser = (payload: Unknown) =>
  effect {
    user <- payload |> decode(UserSchema)
    => user
  }
```

`cache-success.ts` demonstrates a caller-owned Effect cache. A successful result is
retained indefinitely and a failure has zero TTL, so the next call can retry. Calling
`cacheSuccess` twice creates two independent caches. The outer effect creates the
cache and returns the effect that callers run; it does not itself produce the client.

This helper does not manage a connection's lifetime. For a shared connection that
must close, acquire it in a scoped Layer and release it when the layer's scope closes.
These examples use an in-memory stand-in, not a Redis server, and do not establish
production interruption or reconnection behavior.
