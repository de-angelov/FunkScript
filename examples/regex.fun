// Validation, normalization and splitting with JavaScript regex literals.
import { Console, String, Option } from "effect"

export digits: RegExp = /^[0-9]+$/

export isDigits = (text: String) => text |> test(digits)

export normalize = (text: String) =>
  text
  |> trim
  |> replace(/\s+/g, " ")

export words = (text: String) =>
  text |> split(/[,\s]+/)

export hasCode = (text: String) =>
  text
  |> String.match(/[a-z]+-\d+/i)
  |> Option.isSome

export main =
  effect {
    _ <- Console.log(isDigits("003"))
    _ <- Console.log(normalize("  Funk   Script  "))
    _ <- Console.log(words("one, two three"))
    _ <- Console.log(hasCode("Ticket FS-42"))
    => 0
  }
