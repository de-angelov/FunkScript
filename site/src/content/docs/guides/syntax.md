---
title: Syntax
description: A concise tour of canonical FunkScript syntax — bindings, functions, JSX, pipelines, match, schemas, effects, and services.
---

Use this tour to read your first program. Start with [bindings](#bindings-and-mutability)
and [functions](#functions), then follow a value through [pipelines](#pipelines)
and [pattern matching](#control-flow-with-match). The snippets illustrate syntax.
Some depend on declarations from earlier sections.

For a complete program, try the [first app](../overview/). For a specific task,
jump to [language in depth](../language-overview/). To look up one keyword or
operator, use the [keyword and operator index](../../reference/language/). See
the [language rules](../../reference/language-rules/) for authoritative syntax
and semantics.

## Lexical basics

- Source files use the `.fun` extension (or `.funx` for JSX) and compile as one module per file.
- Indentation is significant. A block must be indented more than its parent, and statements in a
  block must align. Tabs advance to four-column stops; the width is not fixed at two spaces. The
  formatter uses two spaces by default (`indentSize` in `funkscript.config.fun` changes it).
- Blocks are opened by `=>`, `match`, `effect`, `schema`, `service`, and similar constructs.
- Comments are `// line comments` only.
- There are **no semicolons**; newlines separate statements.
- Names follow Unicode `ID_Start`/`ID_Continue`, including astral-plane code points.
  UpperCamel names are schemas, constructors, errors, and services; lowerCamel names are
  bindings, functions, parameters, and fields. Caseless scripts are treated as lowerCamel.
  Identifiers that mix writing systems produce a warning.
- Long boolean conditions may continue with leading or trailing `and`/`or`; the formatter
  normalizes them to the leading style.

## Strings and escapes

### String interpolation

Use braces to interpolate a string, number, boolean, or expression that produces
one of those values. Escape braces with `\{` and `\}` when they should appear
in the output. Double-quoted strings also support `\"`, `\\`, `\n`, `\r`, and `\t`.

<!-- prettier-ignore -->
```funkscript
name = "Ada"
greeting = "Hello, {name}!"
placeholder = "Use \{name\} here."
wrapped = "\{{name}\}"
```

The results are `"Hello, Ada!"`, `"Use {name} here."`, and `"{Ada}"`. See
[the example CI executes](../../reference/tested-examples/#string-interpolation-and-escaped-braces)
and [the full string rules](../../reference/language-rules/#string-interpolation-and-escapes).

## Template strings and tagged templates

Backticks support multi-line strings and `${expression}` interpolation. A
callable tag before the opening backtick receives the interpolated values as
arguments. For example, an Effect SQL tag binds those values as query parameters.

```funkscript
greeting = (name: String) => `Hello, ${name}!`
query = sql<{ id: Number }>`SELECT id FROM users WHERE name = ${name}`
```

In the query example, `sql` is an acquired `SqlClient` and `name` is a local
binding. See the [tagged template rules](../../reference/language-rules/#tagged-templates)
and the [runnable SQLite program](https://github.com/de-angelov/FunkScript/blob/main/examples/sql-tagged-templates.fun).

## Regular expressions

```funkscript
digits: RegExp = /^[0-9]+$/
isDigits = (text: String) => text |> test(digits)
normalize = (text: String) => text |> replace(/\s+/g, " ")
```

Use JavaScript patterns and flags supported by your compiler and target runtime.
`test` starts with `lastIndex` zero on each call and preserves the original
pattern. Use a `when` guard to test a value in `match`. Effect's `String.match`
and `String.search` return an `Option`. Use `String.matchAll` with a global
pattern to iterate over matches.

## Bindings and mutability

Bindings are immutable by default and compile to `const`.

```funkscript
name = "Ada"
age = 36
user = { name, age }

count: Number = 0
```

Destructuring works in bindings, parameters, and patterns:

```funkscript
{ name, age } = user
[first, ...tail] = items
```

Mutation is explicit and local. `mut` declares a mutable local binding; field and array
updates become copy-on-write Mutative updates, so the original value is never mutated in
place.

```funkscript
accumulate = (user: User, delta: Number) =>
  mut total = 0
  total = total + delta
  mut current = user
  current.visits = current.visits + total
  => current
```

`mut` bindings may appear only inside function bodies and `effect` blocks. Shared or
concurrent state uses `Effect.Ref`, `SynchronizedRef`, or `Queue` instead.

## Functions

Functions are lambdas assigned with `=`. Parameters require parentheses, and a block body
must end with an explicit `=> value` return.

```funkscript
add = (a: Number, b: Number) => a + b

answer = () => 42

greet = (name: String) =>
  trimmed = name |> trim()
  => "Hello, {trimmed}!"
```

- `function`, method shorthand, classes, and `new` are not part of the surface.
- Generic parameters precede the parameter list: `<A>(value: A) => ...`.
- An explicit return type goes before an indented body: `(x: Number): Number =>\n  ...`.
- Calls always require parentheses: `add(1, 2)`. There is no implicit call syntax.

## Checked tail recursion

Use `tailrec` on a named synchronous function to compile direct self-calls
into a loop with constant call-stack usage.

```funkscript
export tailrec fibLoop = (n: Number, a: Number, b: Number): Number =>
  match
    | n <= 0 => a
    | _ => fibLoop(n - 1, b, a + b)

export fib = (n: Number) => fibLoop(n, 0, 1)
```

Return the recursive call directly. If an operation would run after it,
move that work into an accumulator argument. The compiler rejects invalid
declarations with `FS_NON_TAIL_RECURSION`.

## JSX in `.funx`

`.funx` files accept JSX and compile to TSX for the host project's configured
runtime. `.fun` files do not enable JSX. Attributes accept literals, expressions,
and spreads; component props are checked by TypeScript against the generated TSX.

```funkscript
export Greeting = (props: { name: String }) =>
  <section className="greeting">
    <h1>Hello, {props.name}</h1>
  </section>

export EmptyState = () => <></>
```

FunkScript does not bundle React or choose a JSX runtime. Optional-record spreads
are limited to verified component contracts and create the usual JavaScript props
object; they do not preserve record identity. Narrow or decode `Unknown` values
before using them as known props. See the [authoritative syntax reference](https://github.com/de-angelov/FunkScript/blob/main/docs/syntax.md)
for detailed rules.

When a server renderer returns `String | Promise<String>`, use
`html <- js render(...)` inside an Effect, then interpolate the resolved HTML.
For JSX runtimes that return an element object, use their HTML renderer first.

## Pipelines

`|>` is the pipeline operator and follows Effect's data-last convention.

```funkscript
names =
  users
  |> Array.filter((u) => u.active)
  |> map((u) => u.name)
  |> join(", ")
```

- `value |> f` means `f(value)`.
- `value |> f(a)` means `f(a)(value)`.
- Use `_` to plug the piped value into an uncurried call: `value |> clamp(0, 100, _)`.
- A single stage lowers to a direct call; multiple stages lower to Effect's `pipe`.
- When the piped type is known, stage names resolve against its companion module, so
  `|> filter(...)` can stand in for `|> Array.filter(...)`. Explicit qualification always
  works and user-scope definitions win.

## Records, arrays, and updates

```funkscript
user = {
  name: "Ada"
  age: 36
  address: { city: "London" }
}

numbers = [1, 2, 3]
```

Commas are optional when entries are on separate lines, trailing commas are allowed, and
records and arrays are deeply `readonly` at rest.

Update immutable data with a spread. Nested dot-paths lower to a Mutative copy-on-write
update.

```funkscript
older = { ...user, age: user.age + 1 }

relocated = {
  ...user
  age: user.age + 1
  address.city: "Paris"
}
```

For multi-step or conditional transforms, use a `mut` draft or the pipeline form:

```funkscript
nextUser =
  user
  |> mut (draft) =>
    draft.visits = draft.visits + 1
    draft.tags.push("active")
```

There are no `for`, `while`, `do`, `break`, or `continue` statements. Use Effect collection
modules for pure transforms and `Effect.forEach` for effectful iteration.

## Formatting values

Interpolating a record, array, `Option`, or function is rejected with
`FS_STRING_CONVERSION` instead of producing `[object Object]`. Use explicit fields for
user-facing text or Effect's formatters for inspection:

```funkscript
import { Formatter, Inspectable } from "effect"

export showUser = (user: User) => "User: {user.name} ({user.age})"
export debugUser = (user: User) => "User: {Formatter.format(user)}"
export showUnknown = (value: Unknown) => "Value: {Inspectable.toStringUnknown(value)}"
```

`Formatter.format` handles objects, collections, errors, circular references, and custom
`toString()` methods; `Formatter.formatJson` produces JSON text; both return `String`.
Effect loggers such as `Effect.log(user)` also format structured objects directly.

## Control flow with `match`

`match` is the only branching construct. With no scrutinee, it matches boolean conditions;
with a scrutinee, it performs structural pattern matching.

```funkscript
label =
  match
    | n > 0 => "positive"
    | n #= 0 => "zero"
    | _ => "negative"
```

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h
```

- Arms start with `|` and are indented one level.
- `when` adds a guard: `| Circle(r) when r > 10 => ...`.
- Or-patterns share a handler: `| Admin | Owner => true`.
- Without `_`, matches must be exhaustive; with `_`, the fallback arm must be last.
- A pipeline can branch on its value directly with `|> match`.
- Lowercase pattern names bind; uppercase names are constructors. There is no `if`,
  `else`, `switch`, or ternary.

## Schemas and errors

Already have a validator? [Compare Effect, Zod, Valibot and imported TypeScript types](../schemas/).

One `schema` keyword covers data shapes, tagged unions, and compile-time aliases. A
data-shape schema generates both a runtime Effect `Schema` and a static TypeScript type.

```funkscript
export schema User = {
  id: UUID
  name: NonEmptyString
  age: Int |> Schema.between(0, 150)
  role: "admin" | "member" = "member"
  bio: Option<String>
}
```

Tagged unions declare variants with `| Variant(...)`:

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)
```

Monomorphic tagged unions also emit a `Schema.TaggedUnion` companion and a
`ShapeFromUnknown` decoder. Non-recursive, unconstrained generic unions emit a schema factory
that takes one schema per type parameter; recursive and constrained unions are type-only at
runtime.

Field defaults apply during decoding only. An absent or `undefined` field uses the
default; `null` is rejected unless the field schema accepts it. The decoded field is
required and encoding includes it. Use `Option<T>` without a default when `null` should
decode to `None`. Keep defaults pure and immutable because they run on every decode.

Schema names are also validating constructors. Literal arguments are checked at compile
time; use `Schema.decodeUnknown(Name)` for untrusted input.

```funkscript
id = UUID("0b9e6c1e-5f6a-4c6e-9a43-0c2f3b1d9e7a")

ada = User({
  id
  name: "Ada"
  age: 36
})
```

Typed errors use `error` and lower to `Schema.TaggedError`:

```funkscript
export error NotFound = {
  id: String
}
export error ValidationFailed = {
  field: String
  message: String
}
```

A record schema containing functions or Effects is a compile-time contract, not a runtime
decoder; supported non-generic shapes also generate an explicit `NameDecodeChecked`
boundary. TypeScript types can also be imported: `schema User = from ts<UserProfile>`.

## Effects

Effect is the only effect model. An `effect` block sequences work with `<-` and ends with
`=> value`. Blocks are scoped by default; use `effect (unscoped)` for resource constructors
that must attach finalizers to the caller's scope.

```funkscript
export getUser = (id: String) =>
  effect {
    user <- UserRepo.find(id)
    org <- OrgRepo.find(user.orgId)
    => { user, org }
  }
```

- `name <- effect` binds a result; `_ <- effect` runs and discards it.
- A bare expression is a value, not an execution.
- `effect` blocks automatically track the union of possible errors and required services.
- Recoverable failures are typed values handled with `Effect.catchTag`, `catch`, `retry`,
  `timeout`, and friends. There is no `try`, `catch`, `throw`, `async`, or `await`.
- Library code describes effects. Entry modules run them and can be configured in `funkscript.config.fun`.

## Services and layers

Services are the only dependency-injection mechanism. Implement them with standard Effect
`Layer` constructors.

```funkscript
export service Greeter = {
  greet: (name: String) => Effect<String>
}

export GreeterLive =
  Layer.succeed(Greeter, {
    greet: (name) => Effect.succeed("Hello, {name}!")
  })
```

Use `Layer.effect` for layers with dependencies and `Layer.scoped` for resource lifecycles.
Inside an `effect` block, `message <- Greeter.greet("Ada")` resolves the service from context
and tracks it in the requirements channel.

## Modules and interop

Modules use ESM syntax only. Top-level declarations are private unless exported.

```funkscript
import { Effect, Console } from "effect"
import { UserRepo } from "./services/user-repo.fun"
import type { Lookup } from "./types.fun"

export greet = (name: String) => "Hello, {name}!"

export { Circle, Rect, Shape } from "./shapes.fun"
```

- No `require`, `module.exports`, or dynamic `import()`.
- Use `js` for explicit JavaScript/Promise interop; it lifts native failures into the typed
  `JsInteropError` channel.
- Use `ts { ... }` for raw TypeScript.
- `???` is a typed hole, optionally documented: `??? "todo: handle pagination"`.

## Full reference

- [Language rules](../../reference/language-rules/) — authoritative syntax and semantics implemented
  by the compiler.
- [Keyword and operator index](../../reference/language/) — look up one keyword or operator.
- [CLI Reference](../../reference/cli/) — every command, flag, and usage example.

## Learn more

- [Compatibility](../../guides/compatibility/) — accepted legacy forms and migration notes.
- [Tooling](../../guides/tooling/) — compiler, formatter, LSP, and CLI workflows.
- [Feature map](../../reference/features/) — current support and limitations.
