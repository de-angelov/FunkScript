import { Console, Effect, Option } from "effect"
import { ProfilePatchFromUnknown } from "./domain.fun"
import { ArticleLoaded } from "./messages.fun"
import { renderDocument, renderDocumentSync } from "./page.funx"

loadArticle = () => Effect.sync(() => ArticleLoaded("Hello & goodbye", "hello"))

nonEmpty = (value: String) =>
  match value
    | "" => Option.none()
    | _ => Option.some(value)

nullIfEmpty = (value: String) => Option.getOrNull(nonEmpty(value))
profileResponse = (bio: String) => ({ bio: nullIfEmpty(bio) })

export main =
  effect {
    message <- loadArticle()
    _ <- Console.log(renderDocumentSync(message))
    immediate <- renderDocument(message, false)
    deferred <- renderDocument(message, true)
    _ <- Console.log(immediate)
    _ <- Console.log(deferred)
    _ <- Console.log(JSON.stringify(ProfilePatchFromUnknown({})))
    _ <- Console.log(JSON.stringify(ProfilePatchFromUnknown(profileResponse(""))))
    => Void
  }
