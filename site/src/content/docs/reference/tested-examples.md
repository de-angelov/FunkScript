---
title: "Tested snippets"
description: "See short examples of individual language features and the results checked by CI."
---

For whole files and setup instructions, browse [example programs](../examples/).

CI type-checks each snippet, runs it and checks the results shown below. The source and expected results come from the same tests.

## Effect binding and return

Execute an effect, bind its result, and return a computed value.

```funkscript
import { Effect } from "effect"

export program = effect {
  value <- Effect.succeed(2)
  => value + 1
}
```

Running `program` produces `3`.

## Numeric comparison

Combine numeric comparisons with short-circuit conjunction.

```funkscript
export inRange = (value: Number) => value >= 0 and value < 10
```

- `inRange(5)` returns `true`.
- `inRange(10)` returns `false`.
- `inRange(-1)` returns `false`.

## Check a string with a regex literal

Accept one or more ASCII digits and reject empty or mixed input.

```funkscript
export isDigits = (text: String): Boolean =>
  text |> test(/^[0-9]+$/)
```

- `isDigits("007")` returns `true`.
- `isDigits("1x")` returns `false`.
- `isDigits("")` returns `false`.

## Sum integers with checked tail recursion

Accumulate the sum from n down to one in a loop without growing the call stack.

```funkscript
export tailrec sumTo = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => sumTo(n - 1, total + n)
```

- `sumTo(0, 7)` returns `7`.
- `sumTo(5, 0)` returns `15`.
- `sumTo(100000, 0)` returns `5000050000`.

## Numeric AssemblyScript kernels

Call an embedded numeric WebAssembly kernel from FunkScript.

```funkscript
as {
  export function square(value: f64): f64 { return value * value; }
}

export squareNumber = (value: Number) => square(value)
```

- `squareNumber(3)` returns `9`.
- `squareNumber(-2)` returns `4`.

## String interpolation and escaped braces

Interpolate strings, arithmetic expressions, and booleans. Escaped braces stay in the resulting text.

```funkscript
export render = (name: String, count: Number, ready: Boolean) =>
  placeholder = "\{name\}"
  => "{placeholder}: \{{name}\}, next: {count + 1}, ready: {ready}"
```

- `render("Ada", 2, true)` returns `"{name}: {Ada}, next: 3, ready: true"`.
- `render("", 0, false)` returns `"{name}: {}, next: 1, ready: false"`.

## Tagged templates with type arguments

A tagged template passes its literal segments separately from interpolated values. A type argument can preserve the result type.

```funkscript
collect = <A>(segments: Array<String>, value: A) =>
  text = segments |> join("|")
  => { text, value }

export label = (id: Number) => collect<Number>`id=${id}!`
```

- `label(42)` returns `{"text":"id=|!","value":42}`.

## Safe indexing and absence

Index an array to get an Option. Match Some for a value and None when the index is missing.

```funkscript
export firstOr = (values: Array<String>, fallback: String) =>
  match values[0]
    | Some(value) => value
    | None => fallback
```

- `firstOr(["Ada","Grace"], "guest")` returns `"Ada"`.
- `firstOr([], "guest")` returns `"guest"`.
- `firstOr([""], "guest")` returns `""`.

## Narrow a tagged union with match

Declare a closed set of cases with schema. Each match arm extracts the fields of its own variant.

```funkscript
schema Response =
  | TextValue(value: String)
  | NumberValue(value: Number)

export present = (asText: Boolean) =>
  response = match asText
    | true => TextValue("ready")
    | false => NumberValue(42)

  => match response
    | TextValue(text) => "Text: {text}"
    | NumberValue(number) => "Number: {number}"
```

- `present(true)` returns `"Text: ready"`.
- `present(false)` returns `"Number: 42"`.

## Generics, default arguments, and rest parameters

The generic helper keeps its array element type. An omitted first argument uses the default, and the rest parameter collects the remaining arguments.

```funkscript
prepend = <A>(items: Array<A>, first: A): Array<A> => [first, ...items]

export sumWithStart = (start: Number = 10, ...items: Array<Number>) =>
  prepend(items, start) |> reduce(0, (total, item) => total + item)
```

- `sumWithStart()` returns `10`.
- `sumWithStart(0, 2, 3)` returns `5`.
- `sumWithStart(5)` returns `5`.

## Optional fields and schema defaults

Decoding fills a default when its input key is absent. An optional field can stay omitted.

```funkscript
schema Settings = {
  label: String |> optionalKey
  retries: Number = 3
}

export readSettings = (raw: Unknown) => decodeSync(Settings, raw)
```

- `readSettings({})` returns `{"retries":3}`.
- `readSettings({"label":"worker","retries":0})` returns `{"label":"worker","retries":0}`.

## Derive a type from a value or field

Use typeof to refer to the type of a binding and an indexed access to extract one field's type.

```funkscript
defaults: { port: Number, secure: Boolean } = { port: 8080, secure: false }
schema Config = typeof defaults
schema Port = Config["port"]

export configure = (port: Port): Config => ({ ...defaults, port })
```

- `configure(3000)` returns `{"port":3000,"secure":false}`.

## Destructure and update a record

Destructure a field and use a dot-path spread to update a nested value while keeping the original record.

```funkscript
export setCity = (city: String) =>
  user = { name: "Ada", address: { city: "Sofia" } }
  { address } = user
  updated = { ...user, address.city: city }
  => { before: address.city, after: updated.address.city }
```

- `setCity("Plovdiv")` returns `{"before":"Sofia","after":"Plovdiv"}`.

## Raw TypeScript and template strings

A template literal produces text. A ts block evaluates the TypeScript expression it contains.

```funkscript
export inspect = () =>
  text = `new Date(0).toISOString()`
  value = ts { new Date(0).toISOString() }
  => { text, value }
```

- `inspect()` returns `{"text":"new Date(0).toISOString()","value":"1970-01-01T00:00:00.000Z"}`.
