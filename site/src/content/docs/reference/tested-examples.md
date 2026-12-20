---
title: "Tested Examples"
description: "Behavior-tested FunkScript snippets taken directly from the language contract fixtures."
---

These examples are compiled and exercised by the language contract tests. The snippets below come directly from the tested source files.

## Effect binding and return

Execute an effect, bind its result, and return a computed value.

```funkscript
import { Effect } from "effect"

export program = effect {
  value <- Effect.succeed(2)
  => value + 1
}
```

## Numeric comparison

Combine numeric comparisons with short-circuit conjunction.

```funkscript
export inRange = (value: Number) => value >= 0 and value < 10
```

## Check a string with a regex literal

Accept one or more ASCII digits and reject empty or mixed input.

```funkscript
export isDigits = (text: String): Boolean =>
  text |> test(/^[0-9]+$/)
```

## Sum integers with checked tail recursion

Accumulate the sum from n down to one in a loop without growing the call stack.

```funkscript
export tailrec sumTo = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => sumTo(n - 1, total + n)
```

## Numeric AssemblyScript kernels

Call an embedded numeric WebAssembly kernel from FunkScript.

```funkscript
as {
  export function square(value: f64): f64 { return value * value; }
}

export squareNumber = (value: Number) => square(value)
```
