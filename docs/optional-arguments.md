# Optional arguments and Effect Option

Use a default when an omitted argument should produce a concrete value.
Use `Option<T>` for domain absence and `JSNullish<T>` for raw JavaScript values.
A standalone parameter of either type still requires an argument.

```funkscript
export pageSize = (size: Number = 20) => size
export useNickname = (nickname: Option<String>) => nickname

export inspect = (props: { name: JSNullish<String> }) =>
  match props.name
    | Some(name) => name
    | None(Null) => "cleared"
    | None(Undefined) => "missing"
```

Calling `inspect({})` returns `"missing"`. A single `None` arm can handle
both absence cases. See [Matching JavaScript nullish values](syntax.md#matching-javascript-nullish-values).

In named schemas, `name: String |> optionalKey` accepts a missing key and
rejects a present `null` or `undefined`. Use `name: JSNullish<String>` to
accept all three. Use `name: String |> NullishOr` to require the key while
accepting nullish values. Decoding a field declared as `Option<String>`
converts all three absence cases to `None`.

For a statically known optional JavaScript record field or JSX attribute, an
`Option<T>` can be forwarded directly. The compiler omits the property for
`None` and includes it for `Some(value)`. Ambiguous optional payloads, such as
`Unknown` or `Option<T>`, require an explicit choice.

For an explicit boundary conversion, `optionalProperty` builds a spreadable
record from an Option. `None` omits the property and
`Some(value)` includes it, even when the value is `undefined`.

```funkscript
import { optionalProperty } from "funkscript/record"

export View = (label: Option<String>) =>
  <Target {...optionalProperty("label", label)} />
```

This helper does not validate the value or convert nested records. Automatic
conversion of entire JSX spreads and construction of decoded schema records
from plain optional field values are not supported.

To preserve the distinction between a missing JavaScript property and a present
property containing `undefined`, use `propertyPresence` from `funkscript/record`.
It returns `None` for a missing own property and `Some(value)` for a present one,
including `Some(undefined)` or `Some(null)`. Combine it with `optionalProperty`
for a presence-preserving round trip. It reads a present property once and does
not validate its value; validate untrusted inputs with a schema first.
