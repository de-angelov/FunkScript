# Checked foreign callbacks

`funkscript/callback` provides explicit adapters for functions supplied by JavaScript.
Callback-containing record schemas remain **compile-time contracts** for ordinary
use. A growing subset also generates an explicit `NameDecodeChecked(input)` boundary;
see below. Other contract shapes need a separate data schema and explicit adapters.

Use a tuple schema for arguments and a schema for the result. In this direction,
the FunkScript caller passes decoded values; the foreign callback receives encoded
values and returns an encoded value which is decoded. For example, a schema that maps
strings to numbers encodes a number to a string before the call.

```ts
import { Schema } from "effect";
import { checkedSync } from "funkscript/callback";

const callback: unknown = (value: string) => String(Number(value) + 1);
const checked = checkedSync(
  callback,
  Schema.Tuple([Schema.FiniteFromString]),
  Schema.FiniteFromString,
);
checked(2); // 3; the foreign callback received "2"
```

The same entry point is usable from FunkScript:

```funkscript
import { Schema } from "effect"
import { checkedSync } from "funkscript/callback"

export callback = checkedSync((value: String) => value, Schema.Tuple([Schema.String]), Schema.String)
export greeting = callback("hello")
```

`checkedSync` rejects non-functions immediately; it throws `CallbackBoundaryError`
with stage `arguments` or `result` for schema failures. A callback's own exception
propagates unchanged. The supplied schemas must work synchronously and need no Effect
services. The wrapper preserves the call receiver (`this`). Wrappers are cached weakly
by callback and schema object identity, so reusing the same callback and schema
instances returns the same wrapper; otherwise identity changes. Retain the returned
wrapper for event listeners. This generic result decoder does not special-case React's
ignored return value; choose a compatible schema or adapter.

`checkedEffect` accepts a **statically typed** foreign function returning an Effect.
It invokes it lazily, keeps its typed failures and service requirements, and adds
`CallbackBoundaryError` to the failure type for argument encoding, synchronous throws,
non-Effect results, and result decoding. It does not validate that foreign failures or
service requirements match a forged TypeScript declaration. For genuinely untrusted
Effect values, establish a trusted adapter first.

```ts
import { Effect, Schema } from "effect";
import { checkedEffect } from "funkscript/callback";

const foreign = (value: string) => Effect.succeed(String(Number(value) + 1));
const checked = checkedEffect(
  foreign,
  Schema.Tuple([Schema.FiniteFromString]),
  Schema.FiniteFromString,
);
const operation = checked(2); // Effect<number, CallbackBoundaryError>
```

`checkedPromise` adapts a foreign Promise-returning callback with synchronous schema
codecs. Argument encoding failures, non-Promise return values, and result decoding
failures reject with `CallbackBoundaryError` (stages `arguments`, `invocation`, and
`result`). The callback's own synchronous throws and rejected Promise reasons propagate
unchanged. Invocation is immediate when the wrapper is called; the wrapper itself
returns a Promise.

```ts
import { Schema } from "effect";
import { checkedPromise } from "funkscript/callback";

const foreign = async (value: string) => String(Number(value) + 1);
const checked = checkedPromise(
  foreign,
  Schema.Tuple([Schema.FiniteFromString]),
  Schema.FiniteFromString,
);
await checked(2); // 3
```

Simple synchronous, Void, Promise, and Effect-returning contracts ship an explicit
[`NameDecodeChecked` decoder](#generated-checked-decoder-for-simple-contracts). Changing the
default contract representation itself or supporting generic contracts still requires
a separate design affecting identity, error types, and existing React callers; see
[the archived design exercise](archive/design-interop-ergonomics.md).

For an untrusted object containing both ordinary data and required callbacks,
`decodeCheckedRecord` combines a data decoder with explicit callback adapters:

```ts
import { Schema } from "effect";
import { checkedSync, decodeCheckedRecord } from "funkscript/callback";

const data = Schema.Struct({ label: Schema.String });
const props = decodeCheckedRecord(externalValue, data, {
  onChange: (value) =>
    checkedSync(value, Schema.Tuple([Schema.String]), Schema.String),
});
```

The data schema validates and decodes the ordinary fields. An empty Effect Struct
normally passes extra properties through; this helper deliberately returns no data
fields for an empty Struct, retaining only explicitly adapted callbacks. Each adapter receives its
own callback property from the original object and must perform the necessary checks;
`checkedSync` rejects non-functions and validates calls. The function creates a new
plain object and the wrapper has a different identity unless its adapter caches or
returns the same wrapper. Callback properties must be own properties, are required, and
must not also appear in the decoded data schema. The optional fourth argument lists
JS-optional callback keys whose omission and explicit `undefined` are preserved as
optional properties; the optional fifth argument lists keys that are always adapted,
passing `undefined` when absent, so adapters can produce an Effect `Option`. The data
schema must decode synchronously to a plain record. Extra fields are governed by the
data schema. Getter exceptions and adapter exceptions propagate. Generic untrusted
Effect values and strongly typed method ownership beyond `this` are not supported. This
is an explicit building block, not `SchemaName.decodeChecked`.

## Generated checked decoder for simple contracts

For a non-generic schema whose data fields and callback arguments use `String`,
`Number`, `Boolean`, literal unions, `Array`/`ReadonlyArray`, `Record`, or verified
local or imported FunkScript data schemas (including refinements and transformations),
and whose callback results use those types or `Void`, the compiler generates an explicit
`NameDecodeChecked` function alongside the existing trusted type:

```funkscript
schema Action = {
  label: String
  run: (value: String) => String
}

action = ActionDecodeChecked(externalValue)
result = action.run("hello")
```

Decoding checks data fields and that callbacks are callable. It creates a new object
and wraps each callback; the wrapper encodes arguments and decodes results at each call.
Schema failures and non-callable callbacks throw; the original callback's own thrown
errors propagate unchanged. Promise callbacks reject boundary failures and preserve
foreign rejections. Generated adapters and their schemas are reused, and wrapper caches
are keyed weakly by callback and schema, so decoding the same callback again returns
the same wrapper; retain the decoded wrapper for event listeners. Fields not described
by the data schema or callback adapters are dropped. Defaulted data fields receive
their defaults while decoding. Rest callback parameters are checked with a variadic
tuple schema. These are in-memory boundaries, not JSON codecs.

A contract whose required callbacks return Effects may also generate a decoder when
its data fields, arguments and success values use supported primitives, literals,
local tagged unions with supported payloads, or verified local or imported data
schemas. In this case
`NameDecodeChecked` accepts an already statically typed `Name`, not `unknown`, and
returns `NameChecked`. Each checked Effect adds `CallbackBoundaryError` to the declared
failure type and preserves the declared service requirements. The callback's original
failure values and service requirements are trusted from its static type; JavaScript
cannot validate those requirements at the boundary. Defects and interruptions retain
normal Effect behavior.

Synchronous, Void, Promise, and Effect callbacks may be mixed in one contract. A
contract containing any Effect callback uses the statically typed `Name` input and
returns `NameChecked`. Its callback arguments, success values, and data fields
are validated in their decoded form. For example, an `Option<String>` inside an
argument remains an `Option` when the callback receives it.
Optional callback fields (`Option<(args) => result>`) decode omitted, `null`, or
`undefined` JavaScript properties to `Option.none()` and callable values to
`Option.some(wrapped)`. Optional data fields typed as `Option<T>` accept omitted,
`null`, or `undefined` as `Option.none()`; `null` is not accepted as a value of a
required field. `Void` callbacks ignore the foreign return value, and the generated
wrapper drops extra arguments beyond the declared signature (for example, a React
event passed to a zero-argument callback). Reuse the same decoded wrapper to add and
remove an event listener.

Generic schemas, imported package schemas that cannot be resolved unambiguously
through named value imports and re-exports, type-only schemas, recursive schemas, and
containers other than `Option`, `Array`/`ReadonlyArray`, and `Record` are not supported
by this generated decoder yet. Imported data schemas must resolve unambiguously through
named value imports and re-exports to a FunkScript data schema; cycles and ambiguous
targets are rejected. Local tagged unions with nullary variants, primitive payload
fields, or required verified local or imported record payloads are checked in place
without reconstruction, so valid Effect Data values and their nested records retain
their identity. Local tagged unions with other supported payloads (such as records with
`Option` or container fields) use their generated runtime schema, which decodes and may
reconstruct payload values and changes tagged value identity. Decoding does not freeze
mutable JavaScript objects; subsequent external mutation can invalidate a previously
checked value. There is no `NameFromUnknown` decoder or `SchemaInput<Name>` for
contracts.

When a callback-bearing contract does not generate a decoder, type checking reports
`FS_REQUIRE_CHECKED_CALLBACKS` at the schema declaration with the unsupported reason.
The warning is enabled by default; set `rules.requireCheckedCallbacks` to `"error"` in
`funkscript.config.fun` to reject unchecked callback contracts as unsafe, or `"off"` to
silence the warning.

For adjacent runtime boundaries: `jsInterop` (`funkscript/js`) preserves raw `unknown`
without `Option` wrapping when the foreign TypeScript return type is `any` or `unknown`,
and `fromZod(zodSchema)(input)` (`funkscript/zod`) invokes synchronous decoding and
requires a synchronous Zod schema (use `Schema.decodeUnknown` for async Zod schemas).
