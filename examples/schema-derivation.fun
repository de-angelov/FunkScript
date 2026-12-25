import { Console } from "effect"

export schema Account = {
  id: String
  name: String |> check(isMinLength(1))
  bio: String
  internalNote: String
}

export schema PublicProfile = Account |> mapFields(pick(["id", "name", "bio"]))

export schema EditableProfile = PublicProfile |> mapFields(omit(["id"]))

export schema ProfilePatch = EditableProfile |> mapFields(map(optionalKey))

export main =
  effect {
    profile <- {
      id: "1"
      name: "Ada"
      bio: "Writer"
      internalNote: "private"
    }
    |> decode(PublicProfile)
    patch <- { name: "Grace" } |> decode(ProfilePatch)
    _ <- Console.log(profile)
    _ <- Console.log(patch)
    => 0
  }
