---
title: "Load an article page"
description: "Validate IDs, model page states and run independent reads with a local service."
---

Build a loader for a RealWorld-style article page. It accepts a numeric ID,
fetches an article and its latest comment ID, then renders a page title.
A missing comment is normal. An invalid ID must stop the request before
either read starts.

Put the four snippets in order in `article-page.fun` in a FunkScript project.
The last snippet supplies a local service so you can run the loader without
a database.

## Validate input and distinguish IDs

Decode untrusted values before passing them to a service. Here the API sends
numeric IDs. `Int` rejects fractions and the additional check rejects zero and
negative values. `Schema.brand` gives each ID a distinct static type so passing
a `UserId` to `Articles.get` is a type error. The brand alone cannot tell which
resource a raw number identifies.

```funkscript
import { Console, Effect, Option, Schema } from "effect"

export schema PositiveId = Int |> Schema.check(Schema.isGreaterThan(0))

export schema UserId = PositiveId |> Schema.brand("UserId")

export schema ArticleId = PositiveId |> Schema.brand("ArticleId")

export schema CommentId = PositiveId |> Schema.brand("CommentId")

export schema Article = {
  id: ArticleId
  author: UserId
  title: String |> Schema.check(Schema.isMinLength(1))
  description: Option<String>
}
```

Decode article payloads with `Schema.decodeUnknownEffect(Article)(input)`.
The title check rejects `""`. Trim first if the contract also rejects
whitespace-only titles. For a missing description use `Option.none()` and
for a supplied one use `Option.some(text)`. Keep a meaningful empty string
distinct from absence. Apply display defaults only when rendering.

## Put each value in the state that needs it

A guest needs no placeholder user. A loading page needs no dummy article.
Match every state so adding a new one forces a decision in the renderer.

```funkscript
export schema Auth =
  | Guest
  | SignedIn(user: UserId)

export schema Page =
  | Loading
  | Ready(article: Article)
  | LoadFailed(message: String)

export pageTitle = (page: Page) =>
  match page
    | Loading => "Loading…"
    | Ready(article) => article.title
    | LoadFailed(message) => message
```

## Load independent data in an SSR handler

```funkscript
export service Articles = {
  get: (id: ArticleId) => Effect<Article>
  latestComment: (id: ArticleId) => Effect<Option<CommentId>>
}

export loadPage = (rawId: Unknown) =>
  effect {
    id <- Schema.decodeUnknownEffect(ArticleId)(rawId)
    => result <- par (2) {
      article <- Articles.get(id)
      latest <- Articles.latestComment(id)
    }
  }
```

The loader expects a numeric value. Parse a string route parameter before
calling it. A failed decode stops both reads. Once the ID is valid, the two
reads can overlap because neither needs the other's result. `par (2)` allows
two concurrent operations and returns `{ article, latest }`. Plain `par`
inherits the concurrency setting. Keep dependent reads, authorization checks
that gate access, and ordered writes sequential.

Call the generated accessors directly. Both calls still require `Articles`,
so provide its layer at the server boundary. Acquire `repo <- Articles` when
you need to pass the service instance itself to another function.

The final `=> result <-` returns the success value of the parallel reads.
If `rules.allowEffectReturnBind` is disabled, start that line with
`result <- par (2) {` and add `=> result` after the closing brace of `par`.

## Run the loader

This service returns a fixed article and no comments. Both methods have
infallible signatures here. A database implementation should declare its
possible failures so the handler can decide which ones become `LoadFailed`.

```funkscript
sample = Articles {
  get: (id) => Effect.sync(() => decodeSync(Article, {
    id
    author: 2
    title: "First post"
  }))
  latestComment: (id) => Effect.succeed(Option.none())
}

export main =
  effect {
    page <- loadPage(1)
    _ <- Console.log(pageTitle(Ready(page.article)))
    => page
  }
  |> provide(sample)
```

Run `npx --no-install funkscript run article-page.fun`. Expect one line
containing `First post`. Try these changes one at a time and restore the
original after each check.

| Change                                                   | Expected result                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Call `loadPage(0)`                                       | Decoding fails before the service runs.                                         |
| Call `Articles.get(decodeSync(UserId, 1))` in the loader | The type checker rejects the user ID.                                           |
| Remove the `LoadFailed` arm                              | The compiler reports an incomplete match.                                       |
| Set `description: ""` in the sample article              | The decoded field contains an empty string wrapped in `Some` instead of `None`. |

## Further reading

- [Effect's concurrency guide](https://effect.website/docs/v4/concurrency/basic-concurrency) explains how concurrency limits affect execution.
- [F# discriminated unions](https://learn.microsoft.com/en-us/dotnet/fsharp/language-reference/discriminated-unions) illustrates the same approach to case-specific data and pattern matching in F#.
