export interface PlaygroundExample {
  id: string;
  label: string;
  jsx: boolean;
  code: string;
}

export const PLAYGROUND_EXAMPLES: PlaygroundExample[] = [
  {
    id: "hello",
    label: "Hello World",
    jsx: false,
    code: `// FunkScript — hello world
// Indentation, interpolation, pipelines, and an Effect entry point.

import { Array, Console } from "effect"

export greet = (name: String) =>
  "Hello, {name}!"

export main =
  ["Ada", "Grace", "Alan"]
  |> Array.map(greet)
  |> Array.join(", ")
  |> Console.log
`,
  },
  {
    id: "shapes",
    label: "Schemas & Pattern Matching",
    jsx: false,
    code: `// Tagged-union \`schema\` lowers to Effect Schema + Data.TaggedEnum;
// \`match\` lowers to exhaustive ts-pattern matching.

import { Array, Console, Number } from "effect"

export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h

export describe = (shape: Shape) =>
  match shape
    | Circle(r) when r |> Number.isGreaterThan(10) => "large circle ({r})"
    | Circle(r) => "circle ({r})"
    | Rect(w, h) => "rectangle {w}x{h}"

export main =
  [Circle(2), Rect(3, 4), Circle(12)]
  |> Array.map(describe)
  |> Array.join(" | ")
  |> Console.log
`,
  },
  {
    id: "effect-service",
    label: "Errors, Services & Effect",
    jsx: false,
    code: `// Typed errors, services, and \`effect { ... }\` do-notation.

import { Console, Effect, String } from "effect"

export error ValidationError = {
  field: String
  reason: String
}

export schema User = {
  id: String
  email: String
}

export validateEmail = (email: String) =>
  match email |> String.includes("@")
    | true => email |> String.trim |> String.toLowerCase |> Effect.succeed
    | false => Effect.fail(ValidationError({ field: "email", reason: "missing @" }))

export registerUser = (id: String, rawEmail: String) =>
  effect {
    email <- validateEmail(rawEmail)
    _ <- Console.log("Registered {id}: {email}")
    => User({ id, email })
  }

export main = registerUser("u1", "Ada@Example.com")
`,
  },
  {
    id: "jsx-widget",
    label: "JSX Component (.funx)",
    jsx: true,
    code: `// FunkScript JSX (.funx) compiles to TSX.

export schema BadgeProps = {
  label: String
  tone: "info" | "warn"
  count: Number
}

export StatusBadge = (props: BadgeProps) =>
  match props.tone
    | "warn" =>
        <span className="badge badge-warn">
          {props.label}: {props.count}
        </span>
    | "info" =>
        <span className="badge badge-info">
          {props.label}: {props.count}
        </span>

export main = StatusBadge({ label: "Inbox", tone: "info", count: 3 })
`,
  },
];
