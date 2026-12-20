---
title: Pipelines
description: Data-last pipelines, catch, and deferred thunk pipelines in FunkScript.
---

FunkScript pipelines follow Effect's data-last convention.

The examples below show individual expressions. For complete programs, see
[pipeline helpers](https://github.com/de-angelov/FunkScript/blob/main/examples/pipeline-helpers.fun)
and [typed error recovery](https://github.com/de-angelov/FunkScript/blob/main/examples/typed-recovery.fun).

## Compose transformations without nested calls

Use `|>` to show a sequence of transformations in the order they run. This applies to ordinary
functions as well as Effect and collection operations.

```funkscript
// Nested calls make the transformation order harder to scan.
export normalizedName = toLowerCase(trim(country.name))

// Read the transformations from left to right.
export normalizedName =
  country.name
  |> trim
  |> toLowerCase
```

The operator can also make an Option flow easier to follow. Choose `map` or `flatMap` according
to the callback's return type: `map` for a plain value, `flatMap` for another Option. The pipeline
is what replaces the nesting; the operation still has its usual meaning.

```funkscript
import { Option } from "effect"

export countryLabel =
  maybeCountryCode
  |> Option.fromNullishOr
  |> flatMap(findCountry)
  |> map((country) => country.name |> trim)
  |> getOrElse(() => "Unknown country")
```

Keep arguments and callbacks where the called API requires them. When their body has its own
transformation chain, use a pipeline inside the callback rather than nesting those transformations.

## Basic pipeline

```funkscript
export incremented = [1, 2, 3] |> map((x) => x + 1)
```

## Catch pipeline

Recover selected tagged Effect failures:

```funkscript
effectValue
  |> catch
    | NotFound(id) => Effect.succeed("missing")
    | ValidationFailed(field, message) => Effect.succeed("invalid {field}: {message}")
```

Unmatched failures propagate. Defects and interruptions are not caught.

## Deferred (thunk) pipeline

`|>>` passes `() => expression` to the receiving function. The expression is evaluated when the function calls the thunk; it is not memoized.

```funkscript
export program =
  next()
  |> addOne
  |>> sync
  |> map((value) => value * 2)
```

Useful for `try`, `promise`, `sync`, and user-defined thunk functions:

```funkscript
applyThunk = (f: () => Number) => f()
export result = 21 |>> applyThunk
```

`|>>` does not execute an Effect or catch errors; the receiving function decides when (and whether) to run the thunk.
