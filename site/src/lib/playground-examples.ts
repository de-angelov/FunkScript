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
    label: "Typed Errors & Effect",
    jsx: false,
    code: `// Typed errors and \`effect { ... }\` do-notation.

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
    => User.make({ id, email })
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
  {
    id: "pipelines",
    label: "Pipelines & Inferred Types",
    jsx: false,
    code: `// Clean up a list of labels. Hover over label to see its inferred type.
import { Array, Console, String } from "effect"

export cleanLabels = (labels: Array<String>) =>
  labels
  |> Array.map((label) => label |> String.trim |> String.toLowerCase)
  |> Array.filter((label) => label #! "")
  |> Array.dedupe

export main =
  cleanLabels([" Bug ", "Feature", "bug", " "])
  |> Array.join(", ")
  |> Console.log
`,
  },
  {
    id: "schema-validation",
    label: "Validate Input with a Schema",
    jsx: false,
    code: `// Change quantity to "3" and run again to see the validation error.
import { Console, Schema } from "effect"

export schema OrderLine = {
  product: String
  quantity: Number
}

export readOrder = (input: Unknown) =>
  effect {
    order <- Schema.decodeUnknownEffect(OrderLine)(input)
    _ <- Console.log("{order.quantity} × {order.product}")
    => order
  }

export main = readOrder({ product: "Notebook", quantity: 3 })
`,
  },
  {
    id: "typed-recovery",
    label: "Recover from a Typed Error",
    jsx: false,
    code: `import { Console, Effect, String } from "effect"

export error EmptyName = {
  input: String
}

export validateName = (input: String): Effect<String, EmptyName> =>
  name = input |> String.trim
  => match name
    | "" => Effect.fail(EmptyName({ input }))
    | _ => Effect.succeed(name)

export greet = (input: String) =>
  validateName(input)
  |> Effect.map((name) => "Hello, {name}!")
  |> catch
    | EmptyName(_) => Effect.succeed("Hello, guest!")

export main =
  effect {
    named <- greet("  Ada  ")
    guest <- greet("   ")
    _ <- Console.log(named)
    _ <- Console.log(guest)
    => named
  }
`,
  },
  {
    id: "service-layer",
    label: "Services & Layers",
    jsx: false,
    code: `// The program asks for a PriceList. A layer supplies its implementation.
import { Effect } from "effect"

export service PriceList = {
  price: (sku: String) => Effect<Number>
}

export PriceListDemo = PriceList {
  price: (sku) =>
    match sku
      | "notebook" => Effect.succeed(4)
      | _ => Effect.succeed(2)
}

export total = (sku: String, quantity: Number) =>
  effect {
    price <- PriceList.price(sku)
    => price * quantity
  }

export main =
  total("notebook", 3)
  |> Effect.provide(PriceListDemo)
`,
  },
  {
    id: "tail-recursion",
    label: "Stack-Safe Tail Recursion",
    jsx: false,
    code: `// The compiler turns each recursive call into another loop iteration.
export tailrec sumTo = (remaining: Number, total: Number): Number =>
  match
    | remaining <= 0 => total
    | _ => sumTo(remaining - 1, total + remaining)

export main = sumTo(100000, 0)
`,
  },
];

export function restorePresetSource(
  preset: PlaygroundExample,
  savedCode: string,
): string {
  if (preset.id !== "effect-service") return savedCode;
  const previous = preset.code
    .replace("Typed errors and", "Typed errors, services, and")
    .replace("User.make({ id, email })", "User({ id, email })");
  return savedCode === previous ? preset.code : savedCode;
}
