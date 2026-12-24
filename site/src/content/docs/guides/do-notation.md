---
title: "Choosing between do notation and pipelines"
description: "Compare named effect bindings and a short pipeline for the same article ownership check."
---

Start with do notation (`effect { ... }` and `<-`) for a business workflow.
Give each intermediate result a name that explains its role. Use a pipeline
when the reader can follow a single value through a series of transformations.
Both styles compose effects without running them.

The examples below form one module. Copy the blocks in order into a
`.fun` file. Both versions read an optional article, check who owns it and
return the article. A missing article and an ownership failure have
different recovery paths.

## Give a repeated decision a name

```funkscript
import { Effect, Option } from "effect"

schema Article = {
  authorId: Number
}

error NotFound = {
  resource: String
}
error Forbidden = {
  resource: String
}

requireResource = (resource: String) =>
  NotFound({ resource }) |>> Effect.fromOption
```

The deferred pipe `|>>` passes a zero-argument function to the next stage.
Here it builds `Effect.fromOption(() => NotFound({ resource }))`.
The result is a function that accepts an `Option`. It constructs the error
only for `None`. For a single use, the explicit callback is also fine.

## Default to do notation for workflows

```funkscript
export ownedArticle = (load: Effect<Option<Article>>, userId: Number) =>
  effect {
    found <- load
    article <- found |> requireResource("article")
    => owned <- match article.authorId #= userId
      | true => Effect.succeed(article)
      | false => Effect.fail(Forbidden({ resource: "article" }))
  }
```

The ordinary pipe `|>` passes the value of `found` to the helper. The
`<-` binding extracts the article on success. A missing article ends the
workflow before the ownership check. The final match uses
the final bind shorthand. If `rules.allowEffectReturnBind` is disabled, use
`owned <- match ...` followed by `=> owned`. Keep an explicit `match` when branches
have distinct policies, such as a separate permission check for moderators.

## Alternative for a short linear flow

```funkscript
export ownedArticlePipe = (load: Effect<Option<Article>>, userId: Number) =>
  load
  |> flatMap(requireResource("article"))
  |> filterOrFail((article) => article.authorId #= userId, () => Forbidden({ resource: "article" }))
```

Here `flatMap` connects the load to a function that returns another Effect.
`filterOrFail` keeps the article on success. Both versions preserve the typed
failures. Pick the form that makes the policy easiest to review.

## When to switch back to named bindings

If saving an edit needs the user, the original article and a validated
patch, give all three names in an effect block. Nested callbacks or a
temporary record whose only job is to carry those values down a pipeline
are signs that do notation will read more clearly.

- For independent reads, use `par` once their prerequisites are satisfied.
- For a pure transformation of one success value, use `map`.
- For `Result<A, E>`, use `Effect.fromResult(result)` to retain the existing
  error. For `Option<A>`, supply a meaningful missing-value error with
  `Effect.fromOption` when absence should fail the workflow.
- Use `|>>` only when the receiving function expects a thunk. It delays the
  entire expression to its left. It does not cache the result.
- Keep a clear existing workflow intact. Saving a line alone is a poor
  reason to change styles.
