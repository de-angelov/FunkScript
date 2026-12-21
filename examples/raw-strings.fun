// Backtick templates compile to TypeScript template literals.
// `${name}` interpolates a value. Escaped braces stay literal in CSS and JSON text.
import { Console } from "effect"

name = "Ada"

greeting = `Hello, ${name}!`

css = `
  body \{
    color: #1f2933;
    margin: 3rem auto;
  \}
  .error \{ color: #b00020; \}
`

json = `\{ "ok": true, "user": "${name}" \}`

export main =
  effect {
    _ <- Console.log(greeting)
    _ <- Console.log(css)
    _ <- Console.log(json)
    => 0
  }
