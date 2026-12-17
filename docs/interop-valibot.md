# Valibot interoperability

FunkScript exports two adapters from `funkscript/valibot` for crossing between
Effect Schema and Valibot. Install `valibot` in the consuming project when using
these helpers.

## Use a Valibot schema with Effect Schema

`fromValibotSchema` wraps a Valibot schema as an Effect codec. The inferred
Valibot input and output types are retained, and validation paths/messages are
forwarded into Effect Schema decode errors.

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
Valibot schemas are not supported. Use Effect-native schemas or validate
asynchronously with Valibot before crossing this boundary.

## Convert an Effect schema to Valibot

`toValibotSchema` translates a supported Effect Schema AST subset:

- strings, numbers, booleans, bigints, and literals;
- arrays whose item schema is supported;
- object fields, including optional fields;
- unions, optional values, and tagged object unions.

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
const result = v.safeParse(valibotUser, {
  name: "Ada",
  age: 37,
});
```

This conversion is deliberately partial. Refinements, transformations, and
other unsupported Effect AST nodes throw a `TypeError`; it is not a lossless or
general-purpose schema translation. Keep the Effect schema as the source of
truth when its full behavior is required.

## API

| Function                    | Direction               | Behavior                                                                                                         |
| --------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `fromValibotSchema(schema)` | Valibot → Effect Schema | Wraps synchronous Valibot validation as an Effect codec, preserving inferred input/output types and issue paths. |
| `toValibotSchema(schema)`   | Effect Schema → Valibot | Converts the supported primitive, array, object, optional, and union AST subset; throws for unsupported nodes.   |

The adapter is covered by the repository's focused Valibot interoperability
tests. See [package entry points](reference/api.md) and the
[feature coverage map](feature-coverage.md) for the current exported surface.
