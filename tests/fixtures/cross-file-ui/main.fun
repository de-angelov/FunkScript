import { Console, Effect } from "effect"
import { renderToStaticMarkup } from "react-dom/server"
import { ArticleLoaded } from "./messages.fun"
import { Page } from "./page.funx"

loadArticle = () => Effect.sync(() => ArticleLoaded("Hello & goodbye", "hello"))

export main =
  effect {
    message <- loadArticle()
    _ <- Console.log(renderToStaticMarkup(Page(message)))
    => Void
  }
