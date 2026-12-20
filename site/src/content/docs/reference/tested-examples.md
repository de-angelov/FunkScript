---
title: "Tested snippets"
description: "See short examples of individual language features and the results checked by CI."
---

For whole files and setup instructions, browse [example programs](../examples/).

CI compiles each snippet, runs it and checks the results shown below. The source and expected results come from the same tests.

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
