import { Console, Effect } from "effect"
import { ArticleLoaded } from "./messages.fun"
import { renderDocument } from "./page.funx"

loadArticle = () => Effect.sync(() => ArticleLoaded("Hello & goodbye", "hello"))

export main =
  effect {
    message <- loadArticle()
    immediate <- renderDocument(message, false)
    deferred <- renderDocument(message, true)
    _ <- Console.log(immediate)
    _ <- Console.log(deferred)
    => Void
  }
