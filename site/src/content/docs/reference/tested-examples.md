---
title: "Tested Examples"
description: "Behavior-tested FunkScript snippets taken directly from the language contract fixtures."
---

:::note[Generated from the repository]
This page is generated from [`docs/reference/tested-examples.md`](https://github.com/de-angelov/FunkScript/blob/main/docs/reference/tested-examples.md) and may change with releases. Edit the repository source and regenerate rather than editing this page.
:::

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

## Numeric AssemblyScript kernels

Call an embedded numeric WebAssembly kernel from FunkScript.

```funkscript
as {
  export function square(value: f64): f64 { return value * value; }
}

export squareNumber = (value: Number) => square(value)
```
