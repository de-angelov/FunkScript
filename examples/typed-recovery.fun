// Keep the failure visible until the caller chooses a fallback.

import { Console, Effect } from "effect"

export error EmptyName = {
  input: String
}

export validateName = (input: String): Effect<String, EmptyName> =>
  name = input |> trim
  => match name
    | "" => Effect.fail(EmptyName({ input }))
    | _ => Effect.succeed(name)

export greet = (input: String) =>
  validateName(input)
  |> map((name) => "Hello, {name}!")
  |> catch
    | EmptyName(_) => Effect.succeed("Hello, guest!")

export main =
  effect {
    named <- greet("  Ada  ")
    guest <- greet("   ")
    _ <- Console.log(named)
    _ <- Console.log(guest)
    => 0
  }
