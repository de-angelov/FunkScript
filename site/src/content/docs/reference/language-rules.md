---
title: "Language rules"
description: "Authoritative syntax and semantics rules implemented by the compiler, including indentation, operators, types and compilation."
tableOfContents:
  minHeadingLevel: 2
  maxHeadingLevel: 2
---

**Status:** Guide to current and planned syntax (the compiler version is reported by `funkscript version`)
**Audience:** FunkScript users and compiler contributors

This guide covers syntax accepted by the current compiler and also includes planned
material. Sections marked **Planned** describe future work, not syntax currently accepted
by the compiler. The [keyword and operator index](../language/) is the editor
documentation reference used for language-server hover help. For design rationale and the
roadmap, see the [archived language proposal](https://github.com/de-angelov/FunkScript/blob/main/docs/archive/language-proposal.md). For safety guarantees and their intended
enforcement, see [pit-of-success.md](https://github.com/de-angelov/FunkScript/blob/main/docs/pit-of-success.md).

The design rule is simple:

> If a construct needs a paragraph of explanation to avoid a silent mistake, change the
> construct.

---

## 30-second cheat sheet

| Construct                    | FunkScript                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------ |
| Binding (immutable)          | `name = "Ada"`                                                                                   |
| Typed binding                | `count: Number = 0`                                                                              |
| Shallow / deep record spread | `{ ...user, age: 37, address.city: "Paris" }`                                                    |
| Copy-on-write mutable draft  | `mut d = user` and `d.visits = d.visits + 1` (or `user \|> mut (d) => ...`)                      |
| Local mutable binding        | `mut count = 0` and `count = count + 1`                                                          |
| Function                     | `add = (a: Number, b: Number) => a + b`                                                          |
| Generic / typed function     | `id = <A>(x: A) => A { => x }`                                                                   |
| Zero-arg function            | `answer = () => 42`                                                                              |
| Block function               | `greet = (name: String) =>` newline indented body                                                |
| Call                         | `add(1, 2)`                                                                                      |
| Pipeline                     | `value \|> f \|> g(a) \|> clamp(0, 100, _)`                                                      |
| Pipe into match              | `value \|> match` newline `\| Some(x) => ...`                                                    |
| Record                       | `{ name: "Ada", age: 36 }`                                                                       |
| Array                        | `[1, 2, 3]`                                                                                      |
| Iteration                    | `xs \|> filter((x) => ...)` (auto-resolves `Array.filter`)                                       |
| Match (value)                | `match shape` newline `\| Circle(r) => ...`                                                      |
| Match (boolean / cond)       | `match` newline `\| n > 0 => "pos"` newline `\| _ => "neg"`                                      |
| Match (inline)               | `match \| n > 0 => "pos" \| _ => "neg"`                                                          |
| Or-pattern                   | `\| Admin \| Owner => "elevated"`                                                                |
| Tagged union schema          | `schema Shape =` newline `\| Circle(radius: Number)`                                             |
| Record schema                | `schema User = { id: UUID, name: NonEmptyString, role: String = "member", bio: Option<String> }` |
| Imported TS schema           | `User = fromTs(UserProfile)` (derives Effect Schema from TypeScript type)                        |
| Refined schema               | `schema Age = Int \|> Schema.check(Schema.isBetween({ minimum: 0, maximum: 150 }))`              |
| Schema constructor           | `UUID("1")`, `Age(36)`, `User({ id, name })` (`Name.make` runtime validation + branding)         |
| Compile-time type alias      | `schema Lookup = (id: String) => Effect<User, NotFound>`                                         |
| Error                        | `error NotFound = { id: String }`                                                                |
| Service                      | `service Greeter = { greet: (name: String) => Effect<String> }`                                  |
| Layer (pure / effectful)     | `Greeter { ... }` or `Greeter { effect { ... } }`                                                |
| Effect block                 | `effect { => user <- UserRepo.find(id) }` (optional final bind and return)                       |
| Effect bind                  | `name <- effect`                                                                                 |
| Discard effect               | `_ <- effect`                                                                                    |
| Typed hole                   | `???` or `??? "todo: handle pagination"`                                                         |
| Import                       | `import { Effect } from "effect"`                                                                |
| Export                       | `export area = (shape: Shape) => ...`                                                            |
| Barrel re-export             | `export { Circle, Shape } from "./shapes.fun"`                                                   |
| Raw TS                       | `ts { const x = process.env.X }`                                                                 |
| WebAssembly kernel (Wasm)    | `as { export function square(x: f64): f64 { ... } }`                                             |
| Comment                      | `// line comment`                                                                                |

---

## 0. The narrow surface: one way per job

FunkScript is **Effect-first**. It does not expose general JavaScript or TypeScript
programming. It exposes one notation for each job, and that notation lowers to the
idiomatic Effect + ts-pattern + Mutative way.

The language is deliberately smaller than TypeScript. If a JavaScript or TypeScript
feature has a safer, Effect-native equivalent, the FunkScript surface uses the Effect-native
form and rejects the other one.

| Job                            | The only FunkScript way                                                           | Lowers to / uses                                                                                 | Not in the surface                                   |
| ------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Sequence effects               | `effect` block + `<-`                                                             | `Effect.gen` + `yield*`                                                                          | `async`/`await`, `Promise` chains                    |
| Recoverable error              | `error` + pipeline `catch` or `Effect.catch*`                                     | `Schema.TaggedError` + combinators                                                               | `throw`, `try`/`catch`, `finally`                    |
| Dependency                     | `service` + `Layer` (`Layer.succeed` / `Layer.effect`)                            | `Context.Service` + `Layer`                                                                      | globals, singletons, `process.env`                   |
| Default data & bindings        | immutable `=` and deeply `readonly` values                                        | `const` + `readonly`                                                                             | `let`, `var`, reassigning immutable bindings         |
| Shallow & deep record update   | `{ ...value, a: 1, b.c: 2 }`                                                      | `{ ... }` (shallow) / Mutative `create` (deep)                                                   | deeply nested manual object spreads                  |
| Imperative data transform      | `mut d = value` + `d.x = 1` (or `\|> mut (d) => ...`)                             | Mutative `create(value, (d) => ...)`                                                             | in-place object/array mutation                       |
| Local mutable variable         | `mut x = 0` + `x = x + 1`                                                         | `let` (+ `create` on path updates)                                                               | `++`, `--`, top-level `mut`                          |
| Shared/concurrent state        | `Effect.Ref` / `SynchronizedRef` / `Queue`                                        | Effect                                                                                           | closure-captured `mut`, module globals               |
| Concurrency                    | Effect fibers                                                                     | Effect                                                                                           | `Promise`, `async`, `await`, `setTimeout`            |
| Pure collection transform      | Effect `Array`/`Record`/`HashMap`/`Chunk` pipelines                               | Effect modules                                                                                   | `for`, `while`, `forEach` loops, comprehensions      |
| Effectful iteration            | `Effect.forEach`                                                                  | Effect                                                                                           | `for await`, `Promise.all`                           |
| Validated data & tagged unions | `schema` (records, `optionalKey`, `= default`, `\|> Schema.*`, `\| Variant(...)`) | `Schema` + `Data.TaggedEnum` + `typeof Name.Type`                                                | duplicate TS `type` + validator, `enum`, `interface` |
| Absent / optional value        | `Option` (`Some` / `None`)                                                        | `Option`                                                                                         | `null`, `undefined` literals                         |
| Boundary decoding              | `Unknown` + `raw \|> decode(MyType)`                                              | `Unknown`, `Schema`                                                                              | `any`, `as any`                                      |
| Value / identity equality      | `#=` / `#!`; `@=` / `@!`                                                          | `Equal.equals` for structured values; strict JS equality for primitives; identity for references | coercing equality                                    |
| Boolean                        | `and` / `or` / `not`                                                              | `&&` / `\|\|` / `!`                                                                              | `&&`, `\|\|`, `!`                                    |
| Conditional & pattern match    | `match` (value, boolean, `\|> match`, `\| A \| B =>`)                             | ts-pattern (value) / conditional & `if` (boolean)                                                | `if`, `else`, `switch`, ternary `? :`, `return`      |
| Type-driven placeholder        | `???`                                                                             | `Never` throw + `checker.getContextualType`                                                      | `TODO as any`                                        |
| Function                       | `=>` lambda with a final `=> value` in multi-statement bodies                     | arrow function                                                                                   | `function`, method shorthand, classes, `return`      |
| Module                         | `export` declarations, `export default`, `export { ... } from`                    | ESM                                                                                              | CommonJS, local `export { ... }`                     |
| Package                        | npm/pnpm/Bun (or `funkscript add` when planned)                                   | npm                                                                                              | a FunkScript registry                                |
| Build/test                     | Vite / Bun / esbuild & `funkscript test`                                          | Vite/Vitest                                                                                      | a second bundler/test runner by default              |

### 0.1 Banned surface

The toolchain rejects these in `.fun` source, or flags the method-based ones in
`funkscript check`. They may appear inside raw TypeScript blocks, in `.d.ts` files, or in
generated output, but not in idiomatic FunkScript:

- **In-place and implicit mutation:** `let`, `var`, reassigning an immutable binding
  (reassignment with `=` is restricted to local `mut` bindings and `mut (draft) =>`
  drafts), `++`, `--`, top-level `mut`, mutating a `mut` binding across a closure boundary,
  and mutating objects/arrays without `mut`.
- **Loops:** `for`, `while`, `do`, `break`, `continue`, comprehensions.
- **OOP and ad-hoc types:** `class`, class-style `extends`, `new`, `this`, `super`, `prototype`,
  `interface`, `enum`, `namespace`, `declare`, `type`, `data` (use `schema`). Generic
  constraints use `extends` in type-parameter lists; that is not class inheritance.
- **Exception handling:** `throw`, `try`, `finally`, and exception-style `try`/`catch`.
- **Async:** `async`, `await`, `yield`, `Promise` as a FunkScript-authored effect type.
- **Null, undefined, and unsafe types:** `null`, `undefined` (in expressions), `any`,
  and `as` in all forms (`as const`, `x as T`, `as unknown as T`, `as any`). Narrowing
  and validated values use schema constructors (`Pair([1, "ok"])`, `UUID("1")`) or
  `Schema.decodeUnknownEffect`.
- **Hidden inputs:** `Date.now`, `Date()`, `Math.random`, `performance.now`,
  `crypto.randomUUID` / `crypto.getRandomValues` (use `Clock`, `DateTime`, `Random`).
- **Environment globals:** `process.env`, `import.meta.env`, `Deno.env`, `Bun.env` (use
  `Config`).
- **Running effects mid-program:** `Effect.runPromise`, `runSync`, `runFork`,
  `runCallback`, `run*Exit`, `Runtime.run*`, and `ManagedRuntime` outside modules listed
  as `entry` in `funkscript.config.fun` (see §9.7).
- **Detached fibers and unbounded concurrency:** `Effect.forkDetach` / `forkDetach`
  outside entry modules (use `Effect.forkScoped` or `Effect.forkChild`), and
  `concurrency: "unbounded"` options in `Effect.all` / `Effect.forEach` (see §9.8 and §12.3.1).
- **Equality:** `#=` / `#!` compare values; `@=` / `@!` compare reference identity on reference-like values.
- **Symbol booleans:** `&&`, `||`, `!` (use `and`, `or`, `not`).
- **Competing control flow:** `if`, `else`, `then`, `switch`, ternary `? :`, `return`
  (use `match` or `when`; expression-bodied functions return their expression,
  while multi-statement functions and effect blocks require an explicit return arrow).
- **Runtime reflection and mutation:** `typeof`, `instanceof`, `in`, `delete`, `eval`,
  `arguments`, `debugger`, `with`, `Object.assign`, and `Object.defineProperty`. Use
  `Schema.is(MySchema)`, `match`, and `{ ...x, a.b: 1 }` / `mut` instead. Type-level `typeof`
  inside a raw TypeScript type is still allowed. Convert nullable JavaScript values to `Option`
  at an interop boundary rather than using nullish operators in FunkScript.
- **Other function forms:** `function`, unparenthesized `x =>`, point-free `>>`.
- **CommonJS and export variants:** `require`, `module.exports`, local `export { ... }` without `from`.
- **Formatting noise:** semicolons.

Use `js` for JavaScript/Promise interop and `ts { ... }` for TypeScript escapes. `js`
uses the resolved TypeScript type at that seam: a native `Promise<A | null | undefined>`
becomes `Effect<Option<A>, JsInteropError>`, while `Promise<A>` becomes `Effect<A, JsInteropError>`.
An `any`, `unknown`, or unresolved native result becomes `Effect<Unknown, JsInteropError>`;
decode the entire value with a schema before use. This preserves `null` and `undefined`
so the schema can decide whether they are valid. Programs previously handling these
untrusted results as `Option<Unknown>` must instead decode them or explicitly convert
them with `fromNullishOr`.
Native throws and Promise rejections become the typed `JsInteropError` channel, which callers
can handle with `Effect.catchTag("JsInteropError", ...)` or map into an application error.
Generated code imports a shared adapter from `funkscript/js`; the FunkScript package must
therefore be available at runtime for modules that use `js`. The exported `JsInteropError`
class has the same identity across those modules when they use the same package instance.
Raw TypeScript (`ts { ... }`), JavaScript (`js { ... }`), and AssemblyScript (`as { ... }`) blocks
remain explicit escape hatches. The rejected/replacement table is in
[rejected-syntax.md](https://github.com/de-angelov/FunkScript/blob/main/docs/rejected-syntax.md).

### 0.2 Effect-first replacements

| Instead of                              | Use                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `console.log`                           | `Console.log`                                                                |
| `fetch`                                 | `HttpClient`                                                                 |
| `process.env`                           | `Config` / `Schema.Config`                                                   |
| `setTimeout`                            | `Effect.sleep` / `Schedule`                                                  |
| `Math.random` / `crypto.randomUUID`     | `Random`                                                                     |
| `Date` / `Date.now` / `performance.now` | `Clock` / `DateTime`                                                         |
| `JSON.parse`                            | `decodeJson(MySchema)`                                                       |
| `x as T` / `"1" as UUID` / `as const`   | schema constructor `T(x)` / `UUID("1")`, or `Schema.decodeUnknownEffect(T)`  |
| `Effect.runPromise` in a helper         | return the `Effect`; `export main` in the entry module                       |
| `Promise` / `async`                     | `Effect`                                                                     |
| `try` / `catch` / `throw`               | `Effect.try`, `Effect.catch*`, `error`                                       |
| Nested spreads / in-place mutation      | `{ ...x, a.b: 1 }` or `mut d = x` / `\|> mut (d) => ...` (Mutative `create`) |
| `let` / local rebinding                 | `mut x = ...` and `x = ...` (or `Effect.Ref` for concurrent state)           |
| `for` / `while`                         | `Array`/`Record`/`Chunk` pipelines or `Effect.forEach`                       |
| `class` / `new` / `type` / `interface`  | records, `schema` (Schema structs & tagged unions), `service`                |
| `null` / `undefined`                    | `Option` (`Some` / `None`) or `Effect.void`                                  |
| `any`                                   | `Unknown` + `Schema.decodeUnknownEffect(MySchema)`                           |

These are not style suggestions. They are the supported programming model. The old
feature is either rejected by the parser or deliberately confined to raw TypeScript.

---

## 1. Lexical structure

### 1.1 Source files

- UTF-8.
- LF or CRLF; the lexer normalizes to LF.
- One file is one module.
- Extension: `.fun`.
- A shebang (`#!`) is allowed only on the first line and is ignored by the compiler.

### 1.2 Indentation

FunkScript is indentation-sensitive.

- Indent a block more than its parent; the indentation width does not have to be
  two spaces. Statements in the same block must align.
- Spaces and tabs may be used for indentation and inline spacing. Tabs advance to
  the next **four-column tab stop**, regardless of the editor's tab-width setting;
  mixed tabs and spaces are measured using the same rule.
- A block is opened by a construct that expects one (`=>`, `match`, `effect`, `schema`,
  `service`, etc.).
- The first line of a block establishes its indentation level. A dedented line must
  align with an existing outer level; otherwise the compiler reports the actual and
  expected columns rather than guessing which block the line belongs to.
- Blank lines and comment-only lines do not affect indentation.
- Dedenting closes the current block. When indentation decreases across a newline, the
  lexer emits all pending `DEDENT` tokens **before** evaluating continuation rules (such
  as a leading `|>` or `.`), ensuring pipeline stages aligned with an outer block
  attach to the outer block rather than its final inner statement.

The formatter uses spaces and defaults to 2-space indentation; `indentSize` in
`funkscript.config.fun` can change the formatter's indentation width.

### 1.3 Comments

```funkscript
// A line comment.
```

FunkScript supports TypeScript-style line comments only. `//` inside a string is not a comment.

### 1.4 Identifiers and naming

```text
identifier = [\p{ID_Start}_][\p{ID_Continue}]*
```

Identifiers accept Unicode letters and digits that match Unicode `ID_Start` and
`ID_Continue`, including astral-plane code points. The first code point determines casing:
an uppercase letter (`\p{Lu}`) starts UpperCamel; everything else, including caseless
scripts, starts lowerCamel. Use cased letters for schema, type, constructor, error, and
service names; caseless identifiers work as bindings and fields.

Identifiers that mix writing systems, such as Latin and Cyrillic, produce a warning so
visually confusable characters are easier to spot. Single-script identifiers never warn.

Naming is part of the syntax, not just style:

- **UpperCamel** names are schemas/types, tagged-union constructors, error constructors,
  and services.
- **lowerCamel** names (or `_`) are bindings, functions, parameters, fields, and
  variables.
- `_` alone is the wildcard pattern, the discard marker in `_ <-`, and the argument
  placeholder in `|> f(a, _)`.
- `_tag` is reserved. It is the discriminant used by Effect and ts-pattern.

This convention removes the "is this a binding or a constructor?" ambiguity in patterns:
a lowercase pattern name binds; an uppercase pattern name must resolve to a constructor
or a compiler-known pattern (`Some`, `None`, `Success`, `Failure`).

The compiler enforces the convention for declarations it generates. Imported JavaScript
values may have any casing; they are only relevant in expression position.

<!-- GENERATED: keywords -->

### 1.5 Keywords (21 total)

```text
and catch default effect error export false from import js match mut not or par schema service tailrec true ts when
```

<!-- /GENERATED: keywords -->

`_` is a special token (wildcard in patterns, discard in `_ <-`, and call-argument
placeholder in `|> f(a, _)`), not a keyword in the usual sense. `???` is the typed-hole
operator.

The following words are reserved specifically by the lexer (`BANNED_KEYWORDS`) to produce
targeted diagnostics when JavaScript or TypeScript habits are brought into FunkScript:

```text
async       await       class       const       data
else        extern      finally     fn          for
function    if          interface   let         null
return      switch      throw       try         type
undefined   var         while
```

Notes:

- `try` is banned everywhere except immediately after `|>>` (`x |>> try`) for pipeline error handling.
- Reserved words (and `type` / `data`) remain valid as record property keys and after `.` in member access (`record.type`), and `undefined` / `Void` are valid inside raw TypeScript type annotations.
- TypeScript `x as Type` / `as const` / `as any` casts are not supported; however, `as` is a contextual keyword for AssemblyScript kernel blocks (`as { ... }`) and import aliases (`import { a as b } from "..."`). Other unsupported JS/TS forms (`new`, `this`, `super`, `enum`, `delete`, etc.) are simply not part of FunkScript's grammar.

`=>` is the single arrow for functions, function types, match arms, and explicit returns. `<-` is effect binding. `=` declares an
immutable binding by default, or updates an explicitly `mut` binding / `mut (draft) =>`
draft. `|>` is pipeline. `|` starts a match arm or a tagged-union `schema` variant; it is
not bitwise-or.

There is no `new`, no `class`, no `null`, and no `undefined` literal. Objects are records,
tagged unions, or services; absence is `Option`.

### 1.6 Effect TS types as the language primitives

All FunkScript type names are PascalCase. Native TypeScript spelling is used only in
emitted TypeScript and `ts { ... }` escape hatches.

| FunkScript type | TypeScript output  | Runtime schema     |
| --------------- | ------------------ | ------------------ |
| `String`        | `string`           | `Schema.String`    |
| `Number`        | `number`           | `Schema.Number`    |
| `Boolean`       | `boolean`          | `Schema.Boolean`   |
| `Void`          | `void`             | `Schema.Void`      |
| `Unknown`       | `unknown`          | `Schema.Unknown`   |
| `Never`         | `never`            | `Schema.Never`     |
| `Array<T>`      | `ReadonlyArray<T>` | `Schema.Array(T)`  |
| `Option<T>`     | `Option.Option<T>` | `Schema.Option(T)` |

`Number` is the standard numeric type. Use refinements such as `Int`, `Float`, or
`Decimal` when a domain requires integers, finite numbers, or exact decimals.
Effect companion modules provide pipeline operations such as `String.trim` and
`Array.map`; raw JavaScript/Promise interop is explicit through `js`.

Numeric literal examples:

```funkscript
1_000
3.14
1e9
0xFF
0b1010
0o755
123n

true
false

"Hello, {name}!"
"Use \{name\} as a placeholder."
```

- Decimal, hex, binary, octal, float, exponent, and BigInt literals are supported.
- Neither `null` nor `undefined` is a FunkScript expression literal. Use `Option` (`Some` /
  `None`) for absence and `Effect.void` for unit effects; use `Option.fromNullishOr` and
  `Option.getOrUndefined` (or raw TypeScript) at a legacy interop boundary.

#### String interpolation and escapes

Put a value or expression inside braces in a double-quoted string. For example,
these three bindings produce `"Hello, Ada!"`, `"Use {name} here."`, and `"{Ada}"`.

```funkscript
name = "Ada"
greeting = "Hello, {name}!"
placeholder = "Use \{name\} here."
wrapped = "\{{name}\}"
```

- Double-quoted strings recognize `\n`, `\r`, `\t`, `\\`, `\"`, `\{`, and `\}`.
- Use `\{` and `\}` for literal braces. For example, `"\{{name}\}"` wraps an interpolated name in braces. A closing brace outside an interpolation can also appear unescaped.
- Interpolation expressions are balanced; `"{(a + b)}"` is valid.
- Interpolated values must be `String`, `Number`, or `Boolean` (including branded
  primitives and literal unions). Composite values such as records, arrays, `Option`,
  functions, and `Promise` are rejected with `FS_STRING_CONVERSION`. Extract a field,
  format the value explicitly, or resolve asynchronous text before interpolating it.
  Backtick literals follow the [template string rules](#18-template-strings-and-raw-escapes).
- Use backticks for multi-line strings.

#### Formatting values in strings

Plain JavaScript string coercion turns objects into `[object Object]`, so interpolating a
record, array, `Option`, or function is rejected with `FS_STRING_CONVERSION`. Format
domain values explicitly or use Effect's formatters:

```funkscript
import { Effect, Formatter, Inspectable } from "effect"

export schema User = { name: String, age: Number }

// Prefer explicit fields for stable, user-facing text.
export showUser = (user: User) =>
  "User: {user.name} ({user.age})"

// General readable inspection: handles objects, arrays, Map, Set, Date, errors,
// circular references, and custom toString() methods. Output is not valid JSON.
export debugUser = (user: User) =>
  "User: {Formatter.format(user)}"

// JSON formatting that returns String even for values JSON.stringify cannot handle.
export showJson = (user: User) =>
  "User JSON: {Formatter.formatJson(user)}"

// Format diagnostic values whose runtime type is unknown.
export showUnknown = (value: Unknown) =>
  "Value: {Inspectable.toStringUnknown(value)}"

// Effect logging formats objects structurally instead of string coercion.
export logUser = (user: User) => Effect.log(user)
```

JavaScript's `String(user)`, template interpolation, and a plain record's
`user.toString()` still produce `[object Object]` unless the value defines its own
meaningful `toString()`. Prefer explicit fields, `Formatter.format`, or
`Inspectable.toStringUnknown` instead of relying on JavaScript's default object
stringification.

### 1.7 Regular expressions

Write a JavaScript regular expression where an expression can start. The
compiler checks the pattern and flags with its JavaScript engine. Choose
flags supported by both the compiler and your target runtime. The compiler
emits `v` patterns with the `RegExp` constructor to support TypeScript's
ES2022 target. Invalid literals produce `FS_INVALID_REGEX`.

```funkscript
import { Number, Option } from "effect"

digits: RegExp = /^[0-9]+$/

export parseDigits = (input: String) =>
  match
    | input |> test(digits) => Number.parse(input) |> Option.getOrElse(() => -1)
    | _ => -1

export normalize = (text: String) => text |> replace(/\s+/g, " ")
```

`text |> test(pattern)` returns a Boolean. Each call starts with `lastIndex`
zero and leaves the original pattern untouched, including for `g` and `y`.
A local or imported `test` takes precedence. In a value match, use a guard
such as `| value when value |> test(/abc/i) => true`. Regex literals are
expressions and cannot serve as direct match patterns.

With `String` imported from `"effect"`, use `String.match` for an optional
match, `String.search` for an optional index, `String.matchAll` for an iterator,
and `String.split`, `String.replace` or `String.replaceAll` for transformations.
Use a global regex with `matchAll` and `replaceAll`.

Escape a slash as `\/` outside a character class. A slash inside `[a/b]` is
literal. Patterns stay on one line. `//` starts a comment, so use `/(?:)/`
for an empty pattern. A slash after a value, as in `total / count`, divides.

### 1.8 Template strings and raw escapes

Backtick strings use `${expression}` interpolation and can span multiple lines.
They compile to TypeScript template literals.

```funkscript
greeting = `Hello, ${name}`
```

#### Tagged templates

Put a callable tag immediately before the opening backtick. The tag receives
the template segments and each interpolated value as separate arguments. The
tag's implementation determines the result, and its TypeScript signature
checks the arguments. Generic tags can take type arguments before the backtick.

```funkscript
import { SqlClient } from "effect/sql"

export findUsers = (name: String) => effect {
  sql <- SqlClient.SqlClient
  => rows <- sql<{ id: Number, name: String }>`
    SELECT id, name FROM users WHERE name = ${name}
  `
}
```

The Effect SQL tag binds `name` as a query parameter. The type argument
describes the expected row shape at compile time. Use an Effect Schema to
validate rows at runtime, as in the [runnable SQLite example](https://github.com/de-angelov/FunkScript/blob/main/examples/sql-tagged-templates.fun).

#### Raw escapes

Raw escape hatches use `ts { ... }` (raw TypeScript declarations, expressions, or types), `js { ... }` (foreign JS/Promise calls lifted to `Effect`), and `as { ... }` (AssemblyScript Wasm kernels):

```funkscript
export epochIso = () => ts { new Date(0).toISOString() }
```

The [tested example](../tested-examples/#raw-typescript-and-template-strings)
shows the same expression as literal text in a backtick template and evaluated
through `ts { ... }`. Use `funkscript escape-audit` to find explicit escape blocks.

### 1.9 Semicolons

FunkScript source has no semicolons. Newlines separate statements, and a semicolon in FunkScript code produces a targeted lexer error advising you to remove `;`. Semicolons inside `ts { ... }`, `js { ... }`, `as { ... }`, and string/template literals are allowed.

### 1.10 Newlines and continuation

Newlines end statements except:

- inside `()` (calls and grouping), where a newline is whitespace;
- inside `[]` and `{}` literals, where a newline at the top level of the literal may act
  as an element separator (a comma is also allowed and is inserted by the formatter);
- after a trailing binary operator (`+`, `|>`, `=`, `<-`, `=>`, `,`, `.`, `and`, `or`);
- before a leading `|>`, `and`, or `or`;
- before a leading `.` in a member chain;
- before a leading `|` in a `match` block or `schema` declaration.

When a newline is followed by a dedent, the lexer emits `DEDENT` tokens for all closed
blocks first, and then applies leading-operator continuation (`|>`, `.`, `and`, `or`) at
the target indentation level. Leading and trailing `and`/`or` forms are both accepted;
the formatter normalizes them to the leading style.

A newline after an operator is continuation, never an element separator. A newline
immediately after `[`/`{` or before `]`/`}` is not an empty element. Calls use commas for
arguments; arrays and records may use newlines or commas.

Canonical pipeline style puts each stage on its own line:

```funkscript
names =
  users
  |> Array.map((u) => u.name)
  |> join(", ")
```

---

## 2. Bindings, destructuring, and explicit local mutability

### 2.1 Immutable bindings (the default)

Bindings are immutable by default and compile to `const`.

```funkscript
name = "Ada"
age = 36
user = { name, age }

count: Number = 0
user: User = { id: "1", name: "Ada" }
```

Destructuring works in immutable bindings, function parameters, and patterns:

```funkscript
{ name, age } = user
{ name: displayName, ...rest } = user
[first, ...tail] = items
```

```ts
const { name, age } = user;
const { name: displayName, ...rest } = user;
const [first, ...tail] = items;
```

Without `mut`, `=` is always a new immutable binding declaration, never reassignment.
Re-assigning or re-declaring an immutable name in the same block is a resolver error. To
create a modified copy of an immutable record, use spread (supporting both shallow fields
and nested dot-paths, see §6.2):

```funkscript
older = {
  ...user
  age: user.age + 1
  address.city: "Paris"
}
```

A top-level binding is private unless exported:

```funkscript
export greet = (name: String) => "Hello, {name}!"
```

### 2.2 Explicit local mutability (`mut`)

FunkScript is **immutable-first, explicit-mutable**: all values, records, and arrays are deeply
`readonly` at rest, and every mutation requires an explicit `mut` — either a local `mut`
binding or a `mut (draft) => ...` pipeline stage (§6.2):

```funkscript
accumulate = (user: User, delta: Number) =>
  mut total = 0
  total = total + delta
  mut current = user
  current.visits = current.visits + total
  current
```

```ts
const accumulate = (user: User, delta: number) => {
  let total = 0;
  total = total + delta;
  let current = user;
  current = create(current, (draft) => {
    draft.visits = current.visits + total;
  });
  return current;
};
```

Rules for `mut`:

- `mut name = expr` (or `mut name: Type = expr`) declares a local mutable binding and
  compiles to `let name = expr;`.
- Reassigning a `mut` binding (`name = nextExpr`) compiles to `name = nextExpr;`.
  Reassigning an immutable binding (`x = nextExpr` where `x` was not declared `mut`) is a
  compile-time error.
- Mutating a field, element path, or array method on a `mut` binding (`name.a.b = val`,
  `name.tags.push("x")`) compiles to a copy-on-write structural-sharing update via Mutative
  (`create(name, (draft) => { ... })`), coalescing consecutive statements on `name` into a
  single Mutative pass so the original value bound to `name` is **never mutated in place**.
- `mut` bindings are **local only**: they may appear inside function bodies or `effect`
  blocks, never at module top-level. Module-level state belongs in a `service` + `Layer`.
- **No closure-captured mutation:** a `mut` binding cannot be mutated inside a nested
  function or callback. Shared, asynchronous, or cross-fiber mutable state must use
  `Effect.Ref`, `SynchronizedRef`, or `Effect.Queue`.
- Destructuring bindings cannot be `mut`; declare `mut` on individual bindings.
- There are still no `let`, `var`, `:=`, `++`, or `--` tokens in FunkScript.

---

## 3. Functions

### 3.1 Forms

```funkscript
add = (a: Number, b: Number) => a + b

identity = <A>(value: A): A =>
  value

greet = (name: String) =>
  trimmed = name |> trim()
  => "Hello, {trimmed}!"

answer = () => 42
```

```ts
const add = (a: number, b: number) => a + b;

const identity = <A>(value: A): A => value;

const greet = (name: string) => {
  const trimmed = pipe(name, String.trim);
  return `Hello, ${trimmed}!`;
};

const answer = () => 42;
```

- Parameters are comma-separated inside parentheses: `(a, b) => ...`.
- Single-argument functions require parentheses: `(x) => x`. Bare `x => x` is rejected.
- Zero-argument functions use `() => expression`.
- Parameters may use record or array destructuring (`({ id, name }: User) => ...`) and
  optional TypeScript type annotations.
- Optional generic type parameters precede the parameter list (`<A, B>(a: A, b: B) => ...`),
  and an optional explicit return type precedes `=>`: `(x: Number): Number => x`.
  A type parameter may be constrained with `extends` (`<Client extends RedisClient>(...) => ...`);
  this is a TypeScript generic constraint, not class inheritance. Generic parameters may also
  follow a binding name (`connect<Client extends RedisClient> = ...`); the formatter normalizes
  that form to the parameter-list position.
- Function parameters are always immutable (`readonly`); they cannot be marked `mut` or
  reassigned.
- A function body is either an inline expression or an indented block.
- A single expression returns its value whether it follows the arrow on the
  same line or is indented on the next line. Multi-statement functions must
  end in `=> expr`. Use `match` for branching and `<- Effect.fail(...)` for typed
  failure in an effect block.
- A trailing binding or `mut` assignment does not return a value; use `=> expr`
  to return explicitly.
- Functions use `name = (params) => ...`. Neither `fn` nor `function` is supported; there is no second function keyword, no method
  shorthand, and no class method syntax. An object field that holds a function uses the
  same lambda: `{ greet: (name) => ... }`.
- Model domain absence with `Option<T>`. A `JSNullish<T>` record field accepts omission, `null`, `undefined` or a value of type `T`. Use `field: T |> optionalKey` in a named schema for omission alone.
- A defaulted parameter, such as `(count: Number = 5)`, accepts omission or
  `undefined` and is a plain `Number` inside the function. Its default is evaluated
  once at each function call when needed, and does not replace `false`, `0`, empty
  strings, or `null`. For an Effect-returning function, the default is evaluated
  when the Effect is constructed; the Effect body still runs on each execution.
- Rest parameters are supported on the final parameter using `...name: Array<T>` or `...name`.
  Argument spread `f(...args)` in calls and array spread `[1, ...items, 3]` are also supported.
  A rest parameter cannot have a default value.
- Inline record parameters can declare `field: Option<Type>`, read as a real `Option<Type>`,
  or `field: Type = default` on direct function parameters, read as a plain `Type`. Defaulted fields are read once
  and their fallback evaluated once per call only when the value is `undefined`.
  They preserve `null` and falsey values. Record-field defaults cannot reference
  function parameters yet.
- Record types and literals may use `error` as a field name, and it can be read with
  `.error`, including for JavaScript response and logger objects.
- `Option<T>` fields are first-class values anywhere in records, unions, callbacks, and schemas; they require no special forwarding restrictions.
- An explicit `js` call lowers `Option<T>` arguments as needed, or you can convert an `Option` for JavaScript explicitly with `Option.getOrUndefined`.
- `SchemaInput<Name>` is the encoded input type of a named schema. It is a static
  type only; using it does not decode or validate a value or apply schema defaults.
  Use the schema's decoder explicitly when decoded values are required.

```funkscript
export schema Profile = {
  name: String
  nickname: Option<String>
  preferences: Option<{ theme: Option<String> }>
}

// Decode at a boundary. The named Profile type contains real Options and can
// be passed between functions and modules without special forwarding rules.
export readNickname = (profile: Profile) => profile.nickname
export fromInput = (input: SchemaInput<Profile>) => readNickname(decodeSync(Profile, input))
```

`decodeSync(Profile, input)` validates and decodes its input; `SchemaInput<Profile>` alone
does not. Encoding the decoded value with Effect Schema produces ordinary optional
JavaScript properties again.

Use an optional key in a named record schema when an omitted property and a
property set to `null` mean different things, such as in a PATCH request.

```funkscript
export schema UpdateProfile = {
  displayName: String |> optionalKey
  bio: JSNullish<String>
}
```

`displayName` can be absent or a string. `bio` can also be present with a value
of `null` or `undefined`. Decoding and encoding preserve whether the key exists.
Use `bio: String |> NullishOr` when the key must exist even if the value is
nullish. A standalone `JSNullish<T>` function parameter still requires an
argument. An `Array<JSNullish<T>>` field requires the array and allows nullish
elements. Use `field: Option<T>` when omission
and nullish values should all decode to `Option.none()`.

For JSON response fields, `Option.getOrNull` produces an explicit null from
`Option.none()` and keeps present values, including an empty string. Use
`Record.singleton(field, [message])` from Effect to build a record with a
dynamic field name.

```funkscript
import { Option } from "effect"

nonEmpty = (value: String) =>
  match value
    | "" => Option.none()
    | _ => Option.some(value)

nullIfEmpty = (value: String) => Option.getOrNull(nonEmpty(value))
export profileResponse = (bio: String) => ({ bio: nullIfEmpty(bio) })
```

Inferred record fields can call `Option.getOrNull` directly or call a local
expression-bodied adapter that returns its result.

Schema defaults apply during **decoding** for data. React never decodes props, so
in a `.funx` component whose parameter is `SchemaInput<Props>` for a **local or
imported record schema**, the compiler lowers each defaulted prop to a defaulted field read:

```funkscript
export schema CardProps = {
  title: String
  includeSprite: Boolean = true
}

export Card = (props: SchemaInput<CardProps>) =>
  sprite = match props.includeSprite
    | true => <Sprite />
    | false => <></>
  => <article>{sprite}{props.title}</article>
```

The default applies when the prop is `undefined`; `false`, `0`, `""`, and `null`
are kept as explicit values. This works for JSX, `React.createElement`, and
non-FunkScript callers.

When a component forwards `props` as a whole (for example `{...props}`), use
`withDefaults` from `funkscript/runtime` to fill the object:

```funkscript
import { withDefaults } from "funkscript/runtime"

export Card = (props: SchemaInput<CardProps>) =>
  resolved = withDefaults({ includeSprite: true })(props)
  => <Sprite show={resolved.includeSprite} />
```

A schema union can also describe JavaScript literals or structural variants without
adding a `_tag` property:

```funkscript
export schema StorageVote =
  | "like"
  | "dislike"

export schema VoteResult =
  | { ok: true, "data": String }
  | { ok: false, "error": String }

export parseVote = (input: Unknown) => decodeSync(StorageVote, input)
```

These declarations emit Effect schemas and derive their static types. Decoding is
explicit and checks the input; the resulting values retain their JavaScript shape.
Fields typed as `Option<T>` in structural members decode as they do in named record schemas.
Literal and structural members cannot be mixed with tagged constructors in one union.

A union of existing schemas has a runtime decoder when every member has a
known decoder. Both `schema Item = Book | Film` and `schema Item = | Book | Film`
reuse those schemas. A leading pipe still declares constructors for fresh
variants such as `schema Color = | Red | Blue`. Non-generic errors retain
their original classes, tags and payload validation.

```funkscript
export error MissingArticle = { slug: String }
export error InvalidTitle = { title: String }

export schema ArticleError =
  | MissingArticle
  | InvalidTitle

export describeArticleError = (failure: ArticleError) =>
  match failure
    | MissingArticle(slug) => "Missing article {slug}"
    | InvalidTitle(title) => "Invalid title: {title}"
```

The equivalent shorthand is `schema ArticleError = MissingArticle | InvalidTitle`.
Both forms support `decodeSync(ArticleError, input)`. Named value imports
and re-exports from FunkScript modules can supply union members.

Parentheses preserve the decoder, so `schema Key = (String | Number)` accepts
the same input as `schema Key = String | Number`. Aliases also carry their
decoder through chains and named value imports.

```funkscript
export schema UserId = String
export schema OwnerId = UserId
export schema Identifier = OwnerId | Number
export readIdentifier = (input: Unknown) => decodeSync(Identifier, input)
```

An alias of a callback, an Effect type or a type-only import stays static.
A callback, a type-only import or another member without a known decoder
makes the union a static type. Using it as a decoder produces
`FS_TYPE_ONLY_SCHEMA`. Separate the data schema from functions and validate
the data before attaching behavior. An unconstrained generic union such as
`schema Choice<A> = A | String` provides a schema factory. Call
`Choice(Schema.Number)` to get its decoder. Recursive or constrained generic
unions remain static.

#### Boundary decoding recipe (untrusted input)

Treat every external value — `Request.json()`, `formData()`, storage payloads,
query parameters, or third-party callbacks — as `Unknown`. Decode it once at the
edge and keep everything downstream typed:

1. **Describe the raw payload** with a schema whose optional keys are
   `Option<Unknown>`, so absent keys decode to `Option.none()` instead of failing.
2. **Decode the raw shape** with `Schema.decodeUnknownOption(Payload)(input)` (or an
   Effect decoder when a schema failure belongs in the `Effect` error channel).
   For form fields, lift `form.get(key)` with `Option.fromNullishOr` and decode each
   value with `Schema.decodeUnknownOption(Schema.String)`.
3. **Normalize into a domain record** with a pure function. Handle aliases and
   missing values there using `Option.flatMap`/`Option.getOrElse`; do not use `??`,
   casts, `Reflect`, or repeated decodes.
4. **Validate invariants** in a pure function returning a typed tagged result or a
   named `error`, then perform effects only with the normalized value. Keep the
   `Unknown` out of domain functions and services.

```funkscript
import { Effect, Option, Schema } from "effect"

export schema UpdatePayload = {
  name: Option<Unknown>
  nickname: Option<Unknown>
}

export schema ProfileUpdate = {
  name: String
  nickname: Option<String>
}

decodeText = (value: Option<Unknown>): Option<String> =>
  Option.flatMap(value, (raw) => Schema.decodeUnknownOption(Schema.String)(raw))

export decodeProfileUpdate = (input: Unknown): Option<ProfileUpdate> =>
  Option.flatMap(
    Schema.decodeUnknownOption(UpdatePayload)(input),
    (payload) =>
      Option.map(decodeText(payload.name), (name) =>
        ({ name: name, nickname: decodeText(payload.nickname) })
      )
  )

export readProfileUpdate = (request: Request): Effect<Option<ProfileUpdate>> =>
  Effect.map(Effect.option(Effect.tryPromise(() => request.json())), (body) =>
    match body
      | Some(value) => decodeProfileUpdate(value)
      | None => Option.none()
  )
```

`readProfileUpdate` never throws or casts: a malformed body becomes `Option.none()`,
and the decoded domain value carries real `String`/`Option<String>` fields.

Record schemas containing a function or Effect type instead declare a **compile-time
record contract**. They describe ordinary JavaScript objects and do not provide a
runtime schema or `SchemaInput` type. Some contracts also
provide an explicit checked decoder as described below. This distinction applies to the whole
record: adding a function or Effect field to a data schema changes it into a contract.
For the supported case of
non-generic records with synchronous, Void, Promise, or Effect callback fields, the
compiler generates `NameDecodeChecked(input)` for supported primitives, literals and
unions, `Array`/`ReadonlyArray` and `Record` containers, defaulted fields, optional
`Option<T>` data and callback fields, local or unambiguously imported data schemas, rest
callback parameters, and local tagged unions with supported payloads. Mixed callback
kinds are supported. `Void`
callbacks ignore the foreign return value and discard arguments beyond the declared
signature. For contracts containing Effect-returning callbacks it accepts a statically
typed contract, and generates a `NameChecked` type that adds `CallbackBoundaryError`
while preserving the declared error and service types. Foreign Effect failure types and
service requirements are trusted, not runtime-validated. Other contract shapes have no
generated checked decoder yet; type checking warns with `FS_REQUIRE_CHECKED_CALLBACKS`
at the declaration (configurable with `rules.requireCheckedCallbacks`). See
[checked foreign callbacks](https://github.com/de-angelov/FunkScript/blob/main/docs/callback-boundaries.md) for details and explicit adapters.

```funkscript
export schema ButtonProps = {
  label: Option<String>
  onClick: Option<(label: String) => Void>
}

export Button = (props: ButtonProps) =>
  label = Option.getOrElse(props.label, () => "OK")
  => <button onClick={() => Option.map(props.onClick, (click) => click(label))}>{label}</button>
```

Contract fields typed as `Option<T>` accept omitted, `null`, or `undefined` JavaScript properties and
read as Effect `Option`s in FunkScript; generated checked decoders map those values to
`Option.none()` for both data and callback fields. Type checking verifies callback
signatures for typed callers; no runtime validation of JavaScript values or callback
signatures is performed without a generated checked decoder or explicit adapter. A contract may currently be used as a direct, required function parameter;
the forwarding restrictions above apply. Its declaration carries type-only metadata
through TypeScript's declaration output so FunkScript can recover optional-field
semantics from a package. Declaration tooling must preserve that metadata. Optional
records inside callback parameters, containers, or unions are not supported when
recovering package contracts.

- A raw optional record can also be passed to an imported FunkScript function when the
  compiler can verify that its exported parameter declares optional record fields.
  Named, default, and namespace imports and immutable re-export aliases are supported.
  The object is forwarded unchanged; normal type checking still verifies the parameter
  types. Unresolved, ambiguous, cyclic, and non-FunkScript targets remain restricted.
- `funkscript tsc` runs the project's TypeScript compiler and maps diagnostics from
  an up-to-date default `.funkscript/types` view back to FunkScript sources. It leaves
  ordinary TypeScript and stale-view diagnostics unchanged. Plain `tsc` does not use
  this mapping; watch mode and custom type-view output directories are not supported.

### 3.1.1 Explicit returns and conditional execution

A function can return a single expression, including a multiline `match`.
For a multi-statement body, indent the statements and end with `=> expression`.
Braced function bodies are unsupported. A return type precedes the function arrow.

```funkscript
absolute = (value: Number): Number =>
  match
    | value < 0 => -value
    | _ => value
```

An arrow can return a record directly. In this example the braces contain
shorthand fields, each of which takes its value from the matching parameter.

```funkscript
createUser = (name: String, email: String) => { name, email }
```

The three forms of `when` have different control flow.

- `when (condition) { ... }` executes statements conditionally and then continues.
  The parser also accepts an indented body and allows the condition without
  parentheses. The formatter uses parentheses and braces.
- `when (condition) => value` returns early from the enclosing function.
  This requires `rules.allowEarlyReturns` to be enabled for the file.
  Early returns are forbidden inside `par` blocks.
- `| Pattern when condition => value` guards a `match` arm. A false guard
  continues to the next arm.

In `.funx`, a single JSX element or fragment can be the returned expression.
The same single-expression rule applies to ordinary expressions in both
`.fun` and `.funx` files.

```funkscript
export Message = () =>
  <div className="message">
    <p>Hello, World!</p>
  </div>

export cn = (...inputs: ts { Parameters<typeof cx> }): String =>
  twMerge(cx(...inputs))
```

JSX attributes support spreads such as `<Button {...props} disabled={true} />`.
They retain JavaScript's source-order override behavior. A record parameter with
optional fields can be spread only into a statically verified FunkScript component
whose first parameter declares optional record fields; records with field defaults
and unknown component targets remain restricted. React constructs its usual props
object, so a JSX spread does not preserve the original record's identity.

### 3.1.2 JSX in `.funx` files

JSX is accepted in `.funx` files and emitted as TSX for the project's configured
JSX runtime. It is not enabled in `.fun` files. Use uppercase names for component
values and lowercase names for intrinsic elements, following the TSX conventions
of the host framework. Attributes may be literals, expressions in braces, or
spreads; child expressions use braces as in TSX.

```funkscript
export Greeting = (props: { name: String }) =>
  <section className="greeting">
    <h1>Hello, {props.name}</h1>
  </section>

export EmptyState = () => <></>
```

The TypeScript checker validates component props against the types available to
the generated TSX. FunkScript does not bundle React or choose a framework's JSX
runtime; configure the TypeScript project and runtime as required by the host
framework. JSX record spreads follow the optional-record rules above: forwarding
is limited to verified component contracts, and a spread creates the normal
JavaScript props object rather than preserving record identity. Unknown values
must be narrowed or decoded before they can be used as known props.

A renderer that returns `String` can be interpolated directly. For a renderer
that returns `String | Promise<String>`, bind the result with `js` in an
Effect and interpolate the resolved HTML.

```funkscript
export renderDocument = (render: () => String | Promise<String>) =>
  effect {
    html <- js render()
    => "<!DOCTYPE html>{html}"
  }
```

The same binding accepts synchronous HTML and awaits a Promise. A renderer
throw or rejection becomes a typed `JsInteropError`. For JSX runtimes that
return an element object, pass the element to the runtime's HTML renderer first.

For a synchronous entry point with a string-based renderer, pass the
renderer result to `expectSync` before interpolating the HTML.

```funkscript
import { expectSync } from "funkscript/runtime"

export renderDocumentSync = (render: () => String | Promise<String>): String =>
  html = render() |> expectSync
  => "<!DOCTYPE html>{html}"
```

`expectSync` works with any mixed sync/async JavaScript result. It preserves
the synchronous members of the input type, rejects known Promise-only inputs
at compile time, and throws if it encounters a thenable at runtime. Use
`|>` because it receives a value. Use the Effect binding when the page can
include asynchronous children.

### 3.2 Calls and methods

Calls require parentheses:

```funkscript
sum = add(1, 2)
trimmed = name |> String.trim()
response = client.get(url)
```

No implicit call syntax. `f x` is not a call; it is a parse error. This keeps the grammar
predictable and makes JavaScript interop obvious.

### 3.3 No `new`, no classes

FunkScript has no `new`, no class declarations, no `this`, no `super`, and no prototypes.

- Plain immutable data is a record literal or `schema` struct.
- Tagged unions are `schema` declarations with `| Variant(...)` arms.
- Typed errors are `error`.
- Dependencies are `service` + `Layer`.

If a JavaScript library requires construction with `new`, wrap it in a named function at
the boundary, or use the raw TypeScript escape hatch (`ts { ... }`). Effect's platform modules already
wrap the common cases (`DateTime`, `Url`, `HttpClient`, etc.); prefer those.

Generated TypeScript may contain `class` and `new` for `service`, `error`, and `schema`
lowering. That is output, not source syntax; the FunkScript surface still has no classes or
`new`.

---

## 4. Operators

### 4.1 Precedence

From lowest to highest:

| Level | Operators              | Notes                                                                   |
| ----- | ---------------------- | ----------------------------------------------------------------------- |
| 1     | `\|>`                  | pipeline, left-associative                                              |
| 2     | `or`                   | logical or                                                              |
| 3     | `and`                  | logical and                                                             |
| 4     | `#=`, `#!`, `@=`, `@!` | value equality and reference identity                                   |
| 5     | `<`, `<=`, `>`, `>=`   | relational comparison; valid only when both operands are proven numbers |
| 6     | `+`, `-`               | additive                                                                |
| 7     | `*`, `/`, `%`          | multiplicative                                                          |
| 8     | `**`                   | exponent, right-associative                                             |
| 9     | `not`, unary `-`       | prefix                                                                  |
| 10    | call, member, index    | postfix                                                                 |

`match`, `effect`, functions, records, arrays, and literals are primary expressions.

The `+` operator adds numbers or joins strings. Mixing a string with a non-string
is an error, including inside an `effect` block. For example, `"34" + 2` is
rejected. Use `34 + 2` for arithmetic or `"34{n}"` to append the text of
`n`. Decode numeric text from external input before adding it. Composite values
(records, arrays, `Option`, functions, promises, and nullish values) and unsafe
primitive mixes such as `Boolean + Number` are also rejected with
`FS_STRING_CONVERSION`; use string interpolation and explicit field extraction or
formatting instead of relying on JavaScript coercion.

### 4.2 Equality and comparisons

`#=` and `#!` compare by value: structured values use Effect `Equal.equals`,
while primitives use strict JavaScript equality. `@=` and `@!` compare reference
identity and are restricted to reference-like values (objects, arrays, functions, and schemas):

```funkscript
a #= b   // value equality
a #! b   // value inequality
a @= b   // reference identity
a @! b   // reference inequality
```

#### Comparisons

Use `<`, `<=`, `>`, and `>=` only when TypeScript can prove that both operands
are numbers. FunkScript never applies these operators to strings or Effect domain
values: their ordering must be explicit through Effect's `Order` API.

When a comparison operator is used on nonnumeric operands, the compiler and
language server diagnostics reject the expression, retain the offending operand's
source location, and suggest the actionable Effect `Order` alternative (such as
`Order.isLessThan(String.Order)(...)` for strings, or domain-specific orders
like `DateTime.Order`) while linking to this section (`docs/syntax.md#42-equality-and-comparisons`):

```funkscript
// Numbers
isValid = score >= 0
isPass = score > 50

// Stable machine-string ordering
isBefore = name |> Order.isLessThan(String.Order)("m")

// Domain ordering (dates, decimals, durations, or application values)
isExpired = now |> Order.isGreaterThan(DateTime.Order)(token.expiresAt)

// In a match expression:
tier =
  match
    | score >= 90 => "Platinum"
    | score >= 75 => "Gold"
    | _ => "Silver"
```

##### Typed comparison shorthand

Use `isLessThan`, `isLessThanOrEqualTo`, `isGreaterThan`,
`isGreaterThanOrEqualTo` and `between` in pipelines or direct calls.

These resolve against the static type of the operand and lower directly to matching Effect 4
APIs (such as `Number.isLessThan` or `DateTime.isLessThan`), preserving argument order and
inferred output types:

```funkscript
// Pipeline comparison (resolves against static type of score or timestamp)
isBeforeDeadline = score |> isLessThan(deadline)
isRecent = timestamp |> isGreaterThanOrEqualTo(cutoff)
inRange = score |> between(0, 100)

// Direct-call comparison (preserves argument order: left compared to right)
isPast = isLessThan(currentTimestamp, expiresAt)
```

Direct calls and pipeline stages lower to the matching Effect companion method:

- `score |> isLessThan(target)` -> `Number.isLessThan(score, target)`
- `isLessThan(score, target)` -> `Number.isLessThan(score, target)`
- `ts |> isLessThan(deadline)` -> `DateTime.isLessThan(ts, deadline)`

When an operand type is not an ordered companion or if resolution is ambiguous, the compiler
issues a source-mapped `PipelineResolutionError`. Explicit `Module.function` calls (e.g.
`Number.isLessThan(a, b)` or `Order.isLessThan(String.Order)(...)`) remain available as an escape hatch.

String ordering is deliberately not implicit: choose `String.Order` for stable
technical values, or construct an explicit locale-aware `Order<String>` with
`Order.make` and `String.localeCompare` for user-facing text.

### 4.3 Boolean operators

The only boolean operators are `and`, `or`, and `not`:

```funkscript
match
  | user.active and not user.suspended => send(user)
  | _ => archive(user)
```

`&&`, `||`, and `!` are rejected. There is one spelling for each operator, and it reads
like the logic it represents. Both `and` and `or` require `Boolean` operands (no JavaScript
truthiness fallbacks like `x or ""`; use `match`, `Option`, or `Schema` defaults instead).

Long boolean conditions may use either continuation form:

```funkscript
eligible =
  user.active
  and user.age >= 18
  or user.role == "admin"
```

```funkscript
eligible = user.active and
  user.age >= 18 or
  user.role == "admin"
```

The formatter normalizes both to the leading form.

### 4.4 No bitwise operators

There are no `&`, `|`, `^`, `<<`, `>>`, or `>>>` operators in V1.

`|` is a match/variant marker. Overloading it would make the grammar ambiguous and the code
harder to read. Use Effect/npm helpers or a raw TypeScript block for bit manipulation.
This is a deliberate tradeoff: bitwise code is rare in application code and explicit when
it appears.

### 4.6 No ternary or `if / else`

Use `match` (inline or indented block):

```funkscript
label = match | n > 0 => "positive" | _ => "negative"
```

There is one conditional and branching form (`match`) to read, format, and teach.

---

## 5. Pipelines

```funkscript
names =
  users
  |> Array.filter((u) => u.active)
  |> map((u) => u.name)
  |> join(", ")
```

```ts
const names = pipe(
  users,
  Array.filter((u) => u.active),
  Array.map((u) => u.name),
  Array.join(", "),
);
```

Semantics:

- `value |> f` means `f(value)`.
- `value |> f(a)` means `f(a)(value)` (curried data-last stage, the Effect standard).
- `value |> f(a, _)` or `value |> f(_, b)` plugs the piped value into the `_` argument
  slot of an uncurried function:
  - In a single-stage pipeline, `value |> add(1, _)` compiles directly to `add(1, value)`.
  - In a multi-stage pipeline, `|> add(1, _)` compiles to the stage `(v) => add(1, v)`
    inside `pipe(...)`.
- At most one `_` placeholder may appear as a direct call argument of a `|>` or `|>>` stage.
  Nested uses like `|> f(g(_))` or `_.field` are rejected in favor of an explicit lambda
  `(x) => f(g(x))` so there is never scope ambiguity.
- A pipeline of two or more stages compiles to Effect's `pipe`.
- A single stage compiles to a direct call.
- There is no point-free `>>` composition operator: write `(x) => x |> f |> g` (which
  preserves TypeScript contextual type inference) or call Effect's `flow(f, g)` directly.

```funkscript
// Effect's data-last APIs need no placeholder:
result =
  value
  |> Effect.map(normalize)
  |> flatMap(save)

// Uncurried functions (user-defined or npm) use `_` for the piped slot:
score =
  rawScore
  |> parseScore
  |> clamp(0, 100, _)
  |> formatScore(_, "en-US")
```

### Deferred pipeline `|>>`

`expression |>> f` passes `() => expression` to `f`. The expression is evaluated
when the receiving function calls that thunk; it is not memoized. `|>>` has the
same precedence as `|>` and pipelines associate left to right, so all preceding
stages are deferred:

```funkscript
result =
  readFile(path)
  |>> try
  |> orDie

response =
  makePage()
  |> render
  |>> sync
```

These correspond to `Effect.try(() => readFile(path)) |> Effect.orDie` and
`Effect.sync(() => render(makePage()))`. Bare `sync`, `try`, `suspend`,
`promise`, `tryPromise`, and `failSync` resolve to their Effect constructors
at a deferred stage unless shadowed by a local binding. Qualified constructors
and user-defined thunk-taking functions also work. As with ordinary `|>`,
subsequent stages run on the result. Use parentheses to control which expression
is delayed. `|>>` does not itself execute an Effect or catch errors; the receiving
function determines both behavior and error semantics.

Use `_` to place the thunk in a specific argument slot. Here `Option.orElse`
calls `findBackup()` only when `primary` is `None`.

```funkscript
choose = (primary: Option<Number>, findBackup: () => Option<Number>) =>
  findBackup() |>> Option.orElse(primary, _)
```

This passes the same arguments as `Option.orElse(primary, () => findBackup())`.

### 5.1 Type-directed pipeline resolution (auto-namespace)

To eliminate visual repetition, pipeline stages do not require repeating the module
namespace (`Array.`, `Option.`, `Effect.`, `String.`) when the type of the piped value is
known. When a pipeline stage uses a bare function name, the compiler resolves it against
the companion module of the left-hand type:

```funkscript
// Clean, readable pipeline without repetitive "Array." prefixes:
topActive =
  users
  |> filter((u) => u.active)
  |> sortBy((u) => u.name)
  |> take(10)
  |> map((u) => u.name)
```

Compiles to:

```ts
import { Array, pipe } from "effect";

const topActive = pipe(
  users,
  Array.filter((u) => u.active),
  Array.sortBy((u) => u.name),
  Array.take(10),
  Array.map((u) => u.name),
);
```

#### Companion module registry

Representative core companions (the full [`PIPELINE_COMPANION_CATALOG`](https://github.com/de-angelov/FunkScript/blob/main/src/semantic/pipeline-catalog.ts) covers 29 `effect` and `effect/http` modules, including `Config`, `Cause`, `Exit`, `Deferred`, `Queue`, `PubSub`, `Fiber`, `HttpClientRequest`, `HttpServerResponse`, `Headers`, `Cookies`, and `UrlParams`):

| Piped type                      | Companion module            | Examples of auto-resolved functions                                    |
| ------------------------------- | --------------------------- | ---------------------------------------------------------------------- |
| `Array<T>` / `ReadonlyArray<T>` | `effect/Array`              | `map`, `filter`, `sort`, `sortBy`, `take`, `drop`, `join`, `findFirst` |
| `Option<T>`                     | `effect/Option`             | `map`, `flatMap`, `getOrElse`, `andThen`, `filter`                     |
| `Result<A, E>`                  | `effect/Result`             | `map`, `flatMap`, `mapError`, `getOrElse`, `match`                     |
| `Chunk<T>`                      | `effect/Chunk`              | `map`, `filter`, `take`, `drop`, `head`, `tail`                        |
| `Effect<A, E, R>`               | `effect/Effect`             | `map`, `flatMap`, `retry`, `timeout`, `catchTag`, `provide`            |
| `Schedule<Env, In, Out>`        | `effect/Schedule`           | `map`, `addDelay`, `modifyDelay`, `jittered`, `upTo`                   |
| `Layer<ROut, E, RIn>`           | `effect/Layer`              | `provide`, `merge`, `fresh`, `launch`, `orDie`                         |
| `Stream<A, E, R>`               | `effect/Stream`             | `map`, `filter`, `take`, `drop`, `timeout`                             |
| `Schema<A, I, R>`               | `effect/Schema`             | `annotate`, `optional`, `mutable`, `brand`, `check`                    |
| `Record<K, V>`                  | `effect/Record`             | `map`, `filter`, `keys`, `values`, `pop`, `has`                        |
| `String`                        | `effect/String`             | `toLowerCase`, `toUpperCase`, `trim`, `split`, `includes`              |
| `DateTime`                      | `effect/DateTime`           | `format`, `setZone`, `addDuration`, `isAfter`, `isBefore`              |
| `HashMap<K, V>`                 | `effect/HashMap`            | `get`, `set`, `has`, `remove`, `size`, `isEmpty`                       |
| `HashSet<T>`                    | `effect/HashSet`            | `has`, `add`, `remove`, `size`, `difference`, `union`                  |
| `Config<A>`                     | `effect/Config`             | `withDefault`, `map`, `mapOrFail`, `orElse`, `validate`                |
| `Cause<E>`                      | `effect/Cause`              | `map`, `pretty`, `squash`, `findError`, `hasFail`                      |
| `Exit<A, E>`                    | `effect/Exit`               | `map`, `mapError`, `match`, `isSuccess`, `isFailure`                   |
| `Redacted<A>`                   | `effect/Redacted`           | `value`, `isRedacted`                                                  |
| `Deferred<A, E>`                | `effect/Deferred`           | `succeed`, `fail`, `complete`, `await`                                 |
| `Queue<A, E>`                   | `effect/Queue`              | `offer`, `take`, `takeAll`, `size`, `shutdown`                         |
| `PubSub<A>`                     | `effect/PubSub`             | `publish`, `publishAll`, `subscribe`, `size`                           |
| `Fiber<A, E>`                   | `effect/Fiber`              | `join`, `await`, `interrupt`                                           |
| `HttpClient`                    | `effect/HttpClient`         | `execute`, `filterStatusOk`, `retryTransient`, `followRedirects`       |
| `HttpClientRequest`             | `effect/HttpClientRequest`  | `setHeader`, `setHeaders`, `bearerToken`, `bodyJson`, `setUrlParams`   |
| `HttpClientResponse`            | `effect/HttpClientResponse` | `filterStatusOk`, `matchStatus`, `schemaBodyJson`                      |
| `HttpServerResponse`            | `effect/HttpServerResponse` | `setHeader`, `setHeaders`, `setStatus`, `setCookie`, `removeCookie`    |
| `Headers`                       | `effect/Headers`            | `get`, `set`, `has`, `remove`, `merge`                                 |
| `Cookies`                       | `effect/Cookies`            | `get`, `set`, `remove`, `merge`, `toSetCookieHeaders`                  |
| `UrlParams`                     | `effect/UrlParams`          | `getAll`, `getFirst`, `append`, `set`, `remove`                        |

#### Bare stages across companions

Use bare companion stages consistently whenever the receiver type proves the
module. This applies across `String`, `Array`, `Option`, `Effect`, `Layer`,
and the other companion modules:

```funkscript
slugify = (title: String) =>
  title
  |> toLowerCase
  |> trim
  |> replace(/[^a-z0-9]+/g, "-")

export error QueryFailed = {
  cause: String
}

export service Database = {
  query: (sql: String) => Effect<String, QueryFailed>
}

export DatabaseLive = Database {
  query: (_sql) => Effect.succeed("ok")
}

loadUsers =
  effect {
    rows <- Database.query("select * from users")
    => rows
  }
  |> mapError((cause) => QueryFailed({ cause: cause.message }))
  |> provide(DatabaseLive)

names =
  users
  |> filter((user) => user.active)
  |> map((user) => user.name)
  |> join(", ")
```

Constructors and direct calls stay qualified because they are not methods on a
piped receiver: `Effect.succeed(value)`, `Effect.fail(error)`, `Option.some(value)`,
`Option.none()`, `Array.makeBy(n, f)`. Keep a qualified stage only when the
receiver is `Unknown`, a union, or the checker cannot prove the companion
(for example a raw SQL tagged-template `Statement` before it is run, or a
curried generic call whose result type is not resolved). If a bare stage infers
`never`, bind the intermediate value with a local binding or qualify that stage.

#### Resolution and shadowing rules

1. **User scope wins:** If a function named `filter` is defined in the current file or
   explicitly imported, user scope takes precedence over auto-namespace resolution.
2. **Type inspection via `tsc`:** The compiler inspects the static type of the left-hand
   expression using TypeScript's `checker.getTypeAtLocation(node)` to determine the target
   companion module.
3. **Automatic import injection:** When a companion function is resolved, the compiler
   automatically adds the named module import (`import { Array } from "effect"`) to the
   emitted TypeScript file if not already present.
4. **Explicit syntax always valid:** You can always write `Array.filter` or `Effect.map`
   explicitly; the two forms emit identical TypeScript.

```ts
const score = pipe(
  rawScore,
  parseScore,
  (v) => clamp(0, 100, v),
  (v) => formatScore(v, "en-US"),
);
```

#### Type-directed abstract function resolution

Pipeline stages can also resolve unqualified abstract functions from custom services,
data contracts, or interfaces based on the static type entering each stage. Inferred
output types from each stage automatically feed resolution of subsequent stages:

```funkscript
// c has type HttpClient: Afn is resolved from HttpClient, producing an intermediate type
// which then resolves Bfn from that resulting abstraction:
result = (c: HttpClient) |> Afn |> Bfn
```

This works identically for companion functions, custom services, and typed comparisons:

1. **Stage chaining:** The static type of stage $N$ determines the available functions for stage $N+1$, chaining inferred types across the entire pipeline.
2. **Deterministic matching:** Functions must exist on the type or companion module. Missing, incompatible, or ambiguous matches produce source-mapped `PipelineResolutionError` diagnostics pointing directly to the offending stage.
3. **Explicit qualification escape hatch:** When multiple abstractions expose the same function name or when explicit clarity is preferred, `Module.function` qualification (e.g. `HttpClient.Afn`) is always valid.

---

## 6. Records, arrays, and copy-on-write data manipulation (Mutative)

### 6.1 Records and arrays (deeply immutable at rest)

```funkscript
user = {
  name: "Ada"
  age: 36
  address: { city: "London" }
}

numbers = [1, 2, 3]
matrix = [
  [1, 2]
  [3, 4]
]
```

- Commas are optional when entries are on separate lines.
- Trailing commas are allowed.
- Shorthand entries (`{ name }`) and spreads (`{ ...user, age: 37 }`, `[0, ...numbers]`)
  are supported.
- Field access is `user.address.city`; optional access is `user.address?.city`.
- All records, `type` schemas, tagged-union variants, and `Array<T>` (`ReadonlyArray<T>`)
  are **deeply `readonly` at rest**. Direct in-place mutation of an object or array
  without `mut` is a compile-time error.

### 6.2 Copy-on-write updates (`{ ...x, a.b: 1 }` and `mut`)

FunkScript supports two complementary ways to update immutable data, backed by
[Mutative](https://github.com/unadlib/mutative)'s `create(...)` for deep structural sharing
on plain JavaScript objects and arrays (working seamlessly with Effect `Schema`,
`Data.TaggedEnum`, and `ts-pattern`):

#### 1. Shallow and deep dot-path record spreads (`{ ...user, a.b: 1 }`)

Use `{ ...user, ... }` for declarative updates. Shallow field updates emit a plain
JavaScript object spread, while nested dot-paths (`address.city: "Paris"`) automatically
lower to Mutative's `create(...)`:

```funkscript
// Shallow update (emits `{ ...user, age: user.age + 1 }`):
older = { ...user, age: user.age + 1 }

// Deep dot-path update (emits Mutative `create`):
relocated = {
  ...user
  age: user.age + 1
  address.city: "Paris"
}
```

Compiles to:

```ts
import { create } from "mutative";

const older = { ...user, age: user.age + 1 };

const relocated = create(user, (draft) => {
  draft.age = user.age + 1;
  draft.address.city = "Paris";
});
```

#### 2. Imperative copy-on-write drafts (`mut`)

When a transformation involves conditionals (`match`), multi-step assignments (`=`), or
mutating array operations (`push`, `pop`, `splice`, `sort`), bind a local `mut draft = user`
(or use `|> mut (draft) => ...` in a pipeline):

```funkscript
export recordLogin = (user: User) =>
  mut draft = user
  draft.visits = draft.visits + 1
  match
    | draft.visits > 10 => draft.tier = "gold"
  draft.tags.push("active")
  => draft

// Pipeline stage form (curried Mutative `create((draft) => ...)`):
nextUser =
  user
  |> mut (draft) =>
    draft.visits = draft.visits + 1
    draft.tags.push("active")
```

Compiles to:

```ts
export const recordLogin = (user: User) =>
  create(user, (draft) => {
    draft.visits = draft.visits + 1;
    if (draft.visits > 10) {
      draft.tier = "gold";
    }
    draft.tags.push("active");
  });

const nextUser = pipe(
  user,
  create((draft) => {
    draft.visits = draft.visits + 1;
    draft.tags.push("active");
  }),
);
```

Rules for copy-on-write `mut` drafts:

- Consecutive field/index assignments (`draft.a.b = x`, `draft.items[0] = y`) and mutating
  array methods (`draft.items.push(...)`, `splice`, `sort`) on a `mut` binding (or inside
  `mut (draft) => ...`) run inside Mutative's `create(...)`, where `draft` has type
  `Draft<T>`, and produce a deeply `readonly` `T` with structural sharing.
- A `mut (draft) => ...` draft parameter is scoped to its block: returning a sub-reference
  or capturing `draft` in an escaping closure is a `funkscript check` error.
- Persistent collection types from Effect (`HashMap`, `HashSet`, `Chunk`) remain the
  standard library choice for large dynamic key-value maps and sets.

### 6.3 Iteration

There is no loop syntax. There is no comprehension syntax. There is one way per domain:

**Pure collection transforms** use Effect's data-last modules:

```funkscript
squares =
  numbers
  |> Array.filter((n) => n > 0)
  |> map((n) => n * n)
```

```ts
const squares = pipe(
  numbers,
  Array.filter((n) => n > 0),
  Array.map((n) => n * n),
);
```

**Effectful iteration** uses `Effect.forEach`:

```funkscript
users <- Effect.forEach(ids, (id) => UserRepo.find(id))
```

Recursion is available for algorithms that genuinely need it. Local synchronous accumulation
within a function can use a `mut` binding; shared or concurrent state uses `Effect.Ref`,
`Effect.Queue`, or another Effect primitive.

### 6.4 No loop statements

FunkScript has no `for`, `while`, `do`, `break`, or `continue` statements.
Use collection pipelines for transformations, Effect for effectful iteration,
and checked tail recursion for algorithms with custom state.

### 6.5 Checked tail recursion

Use `tailrec` for a synchronous algorithm that carries its state in arguments.
The compiler checks every self-reference and turns the recursive calls into
loop iterations. The number of iterations does not increase call-stack usage.

```funkscript
export tailrec fibLoop = (n: Number, a: Number, b: Number): Number =>
  match
    | n <= 0 => a
    | _ => fibLoop(n - 1, b, a + b)

export fib = (n: Number) => fibLoop(n, 0, 1)
```

Each iteration evaluates all the new arguments from left to right before
replacing the old ones. In `fibLoop`, `a + b` uses both old values. Closures
keep the bindings from the iteration in which they were created.

A self-call must be the entire returned expression, including in an arm of
a nested or guarded `match`, after local bindings, or in an early return
when `rules.allowEarlyReturns` is enabled. The same `rules.maxMatchDepth` applies
to ordinary and `tailrec` functions. The default allows two levels. Set `1` for
one level or `0` to remove the limit. Deeper matches report `FS_NESTED_MATCH`.
See [project policies](https://github.com/de-angelov/FunkScript/blob/main/docs/tooling.md#project-and-folder-policies).
For example, `n * factorial(n - 1)` leaves multiplication pending. Carry
the product in a parameter and return `factorial(n - 1, n * acc)` instead.

The compiler reports `FS_NON_TAIL_RECURSION` for missing self-calls, pending
work, calls inside callbacks, and aliases or shadowing of the function name.
Use a named function with simple parameters and supply every argument. Generic
functions are supported. Defaults, destructuring, rest parameters, foreign
code, effect blocks and mutual recursion are outside this guarantee.
Use ordinary functions for unrestricted recursion. The compiler checks stack
usage for direct self-calls only. Termination still depends on the algorithm.

See [the runnable example](https://github.com/de-angelov/FunkScript/blob/main/examples/tailrec.fun). After `npm run build`,
run `node scripts/benchmark-tailrec.mjs` to time seven runs of one million
iterations each. The benchmark checks the result and excludes compilation.

---

## 7. Control flow (`match`)

`match` is FunkScript's **single** branching construct. There are no `if`, `else`, `then`,
`switch`, or `? :` tokens. Depending on whether `match` is followed by a scrutinee value,
it performs either **boolean condition matching** or **structural pattern matching**.

### 7.1 Boolean / conditional `match` (subjectless `match`)

When `match` has no scrutinee expression, each arm tests a boolean condition top-to-bottom,
and `| _ =>` is the fallback (`else`) branch:

Inline two-branch form:

```funkscript
label = match | n > 0 => "positive" | _ => "negative"
```

Multi-branch block form:

```funkscript
label =
  match
    | n > 0 => "positive"
    | n #= 0 => "zero"
    | _ => "negative"
```

Statement / guard form (when the `match` result is not used as a value, `| _ =>` may be
omitted):

```funkscript
match
  | user.active => send(user)
  | user.pending => queue(user)
  | _ => archive(user)

// Single-branch guard inside an effect or `mut` block:
match
  | draft.visits > 10 => draft.tier = "gold"
```

Lowering of subjectless `match` (zero `ts-pattern` runtime overhead):

- In pure expression position with single-expression arms, subjectless `match` compiles
  directly to a JavaScript conditional expression:
  ```ts
  const label = n > 0 ? "positive" : n === 0 ? "zero" : "negative";
  ```
- In statement position, inside an `effect` block, or when an arm has a multi-statement
  block or mutates a local `mut` binding (`=`), subjectless `match` compiles directly to
  native JavaScript `if (...) { ... } else if (...) { ... } else { ... }` statements
  (hoisting a `let` declaration when the `match` is on the right-hand side of `=` or `<-`)
  so `yield*` and local reassignments stay in the enclosing scope.
- **Exhaustiveness:** When a subjectless `match` is used as a value expression (`=`, `<-`,
  function return, or call argument), a trailing `| _ =>` arm is **required** so an
  unhandled boolean case can never silently evaluate to `undefined`. In statement position
  (where the result is discarded), `| _ =>` is optional.

### 7.2 Value and structural pattern `match`

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (shape: Shape) =>
  match shape
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h
```

Rules:

- Arms are indented one level under `match`.
- Each arm starts with `|`.
- An arm body is either an inline expression or an indented block.
- A `when` guard follows the pattern.
- Without `_`, the compiler emits `.exhaustive()`.
- With `_`, the compiler emits `.otherwise()`.
- A `_` arm must be last; unreachable arms are an error.
- An empty `match` is an error.
- Exhaustiveness is checked for finite unions. For open types (strings, numbers), use `_`
  or a guard; the compiler reports that an exhaustive match cannot be proven.

```funkscript
export describe = (shape: Shape) =>
  match shape
    | Circle(r) when r > 10 => "large circle ({r})"
    | Circle(r) => "circle ({r})"
    | Rect(w, h) => "rectangle {w}x{h}"
```

```ts
export const describe = (shape: Shape) =>
  match(shape)
    .with(
      { _tag: "Circle" },
      ({ radius: r }) => r > 10,
      ({ radius: r }) => `large circle (${r})`,
    )
    .with({ _tag: "Circle" }, ({ radius: r }) => `circle (${r})`)
    .with({ _tag: "Rect" }, ({ width: w, height: h }) => `rectangle ${w}x${h}`)
    .exhaustive();
```

Block arm:

```funkscript
match exit
  | Success(value) =>
    normalized = normalize(value)
    { ok: true, value: normalized }
  | Failure(error) => { ok: false, error }
```

#### Pipe-into-`match` (`|> match`)

When a pipeline ends by branching on the piped value, `|> match` matches the piped value
directly without introducing a temporary variable:

```funkscript
displayName =
  users
  |> Array.findFirst((u) => u.id #= targetId)
  |> match
    | Some(user) => user.name
    | None => "Guest"
```

Compiles to:

```ts
const displayName = pipe(
  users,
  Array.findFirst((u) => u.id === targetId),
  (v) =>
    match(v)
      .with({ _tag: "Some" }, ({ value: user }) => user.name)
      .with({ _tag: "None" }, () => "Guest")
      .exhaustive(),
);
```

#### Or-patterns (`| A | B =>`)

Multiple patterns that share the same handler can be combined with `|` on a single arm,
lowering to multi-pattern `.with(pat1, pat2, handler)` in `ts-pattern`:

```funkscript
canEdit = (role: Role) =>
  match role
    | Admin | Owner => true
    | Member(_) | Guest => false

isWeekend = (day: String) =>
  match day
    | "Sat" | "Sun" => true
    | _ => false
```

```ts
const canEdit = (role: Role) =>
  match(role)
    .with({ _tag: "Admin" }, { _tag: "Owner" }, () => true)
    .with({ _tag: "Member" }, { _tag: "Guest" }, () => false)
    .exhaustive();
```

If an or-pattern binds variables (for example `| Circle(r) | Sphere(r) =>`), every
alternative in the arm must bind the **exact same set of variable names** with compatible
types.

### 7.3 Patterns and constructor lowering

| Pattern             | Example                            | Meaning                                                                        |
| ------------------- | ---------------------------------- | ------------------------------------------------------------------------------ |
| wildcard            | `_`                                | matches anything, binds nothing                                                |
| binding             | `name`                             | matches anything, binds lowercase name                                         |
| literal             | `42`, `"ok"`, `true`               | exact literal match                                                            |
| nullary constructor | `None`, `Red`, `Boom`              | matches `{ _tag: "None" }`                                                     |
| constructor         | `Circle(r)`                        | matches `_tag` and binds positional fields by declaration order                |
| external tagged     | `Article({ params })`              | matches external Effect `_tag` and destructures payload fields by name         |
| nested constructor  | `Circle(10)`, `Some({ id, name })` | lowers nested literal/record sub-patterns into the `.with(...)` pattern object |
| or-pattern          | `Admin \| Owner`, `"Sat" \| "Sun"` | matches if any alternative matches (`.with(p1, p2, handler)`)                  |
| record              | `{ kind: "click", x, y }`          | structural object match                                                        |
| array               | `[first, ...rest]`                 | structural array match                                                         |

Constructor pattern lowering rules:

- Positional arguments in `Circle(r)` or `Rect(w, h)` map to the variant's declared field
  names (`radius`, `width`, `height`) via a lightweight **constructor-header cache** built
  by scanning tagged-union `schema` and `error` declarations across the `.fun` module graph
  before emission. This keeps generated TypeScript clean (`({ width: w, height: h }) => w * h`)
  without adding synthetic `_0`, `_1` tuple properties to runtime objects.
- When constructor arguments are simple variable bindings (`Circle(r)`), the emitter
  matches `{ _tag: "Circle" }` and destructures `({ radius: r })` in both the optional
  `when` guard callback and the arm handler callback.
- When constructor arguments contain literals or nested structural patterns
  (`Circle(10)` or `Some({ id, name })`), the sub-patterns are lowered directly into the
  first argument of `.with(...)` (for example `.with({ _tag: "Circle", radius: 10 }, ...)`
  and `.with({ _tag: "Some", value: { id: "1" } }, ({ value: { id, name } }) => ...)`), so
  `ts-pattern` narrows and tests every nested condition.
- For external Effect tagged unions (`Route.union`, `Data.TaggedEnum`, `HttpClientError`,
  etc.) whose variants are not declared in FunkScript, nullary tags (`Settings`) match
  `{ _tag: "Settings" }`, and a single record-pattern argument (`Article({ params })`,
  `Article({ params: { slug } })`, or `Article({ params: { slug: "welcome" } })`) matches
  `{ _tag: "Article", ... }` and destructures the tagged object's fields directly—working
  with `when` guards and or-patterns (`Article({ params: { slug } }) | EditArticle({ params: { slug } })`).

Built-in Effect patterns:

```funkscript
match maybeUser
  | Some(user) => user.name
  | None => "anonymous"

match result
  | Success(value) => value
  | Failure(error) => error.message
```

`Some(value)`/`None` and `Success(value)`/`Failure(cause)`
are compiler-known. They lower to structural `_tag` patterns and work with TypeScript
narrowing.

Capitalization matters: lowercase names bind, uppercase names are constructors. This is
the syntax's main pattern-disambiguation rule. To compare against a variable value, use a
guard: `| value when value #= expected => ...`.

### Matching JavaScript nullish values

`JSNullish<T>` describes a raw JavaScript `T | null | undefined` value. It does not
construct an Effect `Result`: JavaScript callers and components receive and return
the original values. Use it at an interop boundary when the two absence cases matter:

```funkscript
describe = (value: JSNullish<String>) =>
  match value
    | Some(text) => "Hello, {text}!"
    | None(Null) => "Explicitly empty"
    | None(Undefined) => "Not provided"
```

React callers can omit a `JSNullish` prop. In this example, `<Label />` shows
“Not provided”, while `<Label text="" />` renders the empty string.

```funkscript
export Label = (props: { text: JSNullish<String> }) =>
  match props.text
    | Some(text) => <span>{text}</span>
    | None(Null) => <span>Explicitly empty</span>
    | None(Undefined) => <span>Not provided</span>
```

A required field whose schema pipeline ends with `NullishOr` or
`Schema.NullishOr` supports the same patterns. The decoder still rejects an
omitted key. No extra annotation is needed to match the decoded field.

```funkscript
schema Account = { bio: String |> NullishOr }

export showBio = (account: Account) =>
  match account.bio
    | Some(text) => text
    | None(Null) => "Cleared"
    | None(Undefined) => "Unavailable"
```

Use `Some(value)` for a present value and `None` for either absence case.
Use `None(Null)` and `None(Undefined)` separately when the distinction matters.
The compiler tests the raw value directly. A present value such as `""` stays
present. Use `Success` and `Failure` for Effect or Result matches.

When a JavaScript API requires an explicit `null` or `undefined` value, use a
`ts` escape at that boundary. This makes the interop workaround visible in
FunkScript. For example, a patch object with a computed key can be returned from
a TypeScript expression:

```funkscript
export clearField = (field: String) =>
  ts { ({ [field]: null }) }
```

The same approach works for API arguments:

```funkscript
ts { declare function updateField(field: string, value: string | null | undefined): void; }

export clearFieldInApi = (field: String) => effect {
  _ <- js updateField(field, ts { null })
  _ <- js updateField(field, ts { undefined })
  => Void
}
```

`null` and `undefined` are passed literally here; `JSNullish<T>` describes and
matches raw values but does not construct them. An explicitly undefined object
property is still present, which can differ from omitting the property.

When a service is declared in the same module, its method signature supplies
the parameter types for inline implementations. Match the field directly,
even if the record schema is imported. This works in a service record and in
the record returned by a service layer's `effect` block.

```funkscript
import { Effect } from "effect"

schema Patch = { title: JSNullish<String> }
service Articles = {
  update: (patch: Patch) => Effect<String>
}

live = Articles {
  update: (fields) =>
    effect {
      title <- match fields.title
        | Some(text) => Effect.succeed(text)
        | None(Null) => Effect.succeed("clear")
        | None(Undefined) => Effect.succeed("keep")
      => title
    }
}
```

The matcher follows the parameter position, so `fields` can have a different
name from `patch`. An explicit parameter annotation takes precedence.

When a schema declares `title: JSNullish<String>`, the compiler also follows
the field through these expressions.

| How you access the field                                       | What to match              |
| -------------------------------------------------------------- | -------------------------- |
| A nested schema where `body.article` has the patch type        | `match body.article.title` |
| An immutable alias such as `copy = fields`                     | `match copy.title`         |
| Destructuring with `{ title } = fields`                        | `match title`              |
| Renaming with `{ title: current } = fields`                    | `match current`            |
| An effect bind such as `title <- Effect.succeed(fields.title)` | `match title`              |

You can also destructure a known effect result. For example, if `load` has
type `Effect<Patch>`, use `{ title } <- load` and then `match title`.
In each case a missing key matches `None(Undefined)`, explicit null matches
`None(Null)`, and an empty string matches `Some(text)`.

If the compiler cannot establish a `JSNullish<T>` type, for example for an
imported function result with no visible return type, annotate the value at
that boundary. The patterns alone cannot distinguish a raw JavaScript value
from a tagged union with the same case names.

Reading a missing property yields `undefined`, so these patterns alone cannot
distinguish a missing property from an own property set to `undefined`. Use a
presence-preserving interop helper when that distinction matters. A type annotation
does not validate untrusted JavaScript input; decode it separately when needed.
See `examples/js-nullish.fun` for a runnable example.

Use `fromNullishOr` when you need an Effect `Option<T>` in your domain.

### Migrating nullish inputs from 0.2

FunkScript 0.3 rejects the old spellings. Update the source before formatting.

- Replace `JSOptional<T>` with `JSNullish<T>` for raw JavaScript input.
- Replace `name?: String` with `name: String |> optionalKey` in a named schema.
- Replace `bio?: JSNullish<String>` with `bio: JSNullish<String>`. If a
  previous `bio: JSNullish<String>` field must remain required, write
  `bio: String |> NullishOr`. Match `bio` directly in either form.
- When matching a `JSNullish` value, replace `Success(x)` with `Some(x)`,
  `Failure(Null)` with `None(Null)` and `Failure(Undefined)` with
  `None(Undefined)`. Use a bare `None` to handle either absence.
  Leave Effect, Result and user-defined tagged union matches unchanged.

---

## 8. Unified `schema` (Schema structs, tagged unions, and aliases) and `error` declarations

In FunkScript, a single `schema` keyword handles all data, tagged-union, and type alias
declarations:

1. **Data-shape `schema` declarations** (records, primitives, refinements, and records/unions
   with `Effect<A, E, R>` fields guarded via `Effect.isEffect`) → Effect `Schema` + static
   TypeScript `type`.
2. **Tagged-union `schema` declarations** (`| Variant(...)` arms, including monomorphic
   recursive and mutually recursive tagged unions via `Schema.suspend`) → `Data.TaggedEnum` +
   positional constructors + Effect `Schema.TaggedUnion` + static TypeScript `type`.
3. **Expression-backed & member-access runtime `schema` declarations**
   (`export schema AppRoute = Route.union({ ... })`, `export schema HomeRoute = AppRoute.Home`)
   → binds the runtime Effect Schema value (verified against `Schema.Top`) + derives
   `typeof Name.Type` so downstream schemas recognize it as a runtime codec.
4. **Inline anonymous `schema` expressions** (`schema { route: AppRoute }`,
   `schema { username: String = "" }`, `schema String | Number`, `schema Array<PositiveId>`) →
   inline `Schema.Struct` / `Schema.Union` / field schema expressions for Effect API
   boundaries (HTTP, SQL, Effect UI) without raw `Schema.Struct` calls.
5. **Compile-time `schema` aliases and contracts** (standalone `=>` / `Effect<...>` aliases,
   external generic types such as `Component.Update<...>`, recursive generic unions, and
   callback-bearing records with generated checked-callback decoders) → pure TypeScript `type`.
6. **Imported TypeScript schemas** (`Name = fromTs(Type)`) → compile-time derived
   Effect `Schema` and static TypeScript `type`.

Use `decodeSync(User, raw)` for synchronous validation or `raw |> decode(User)`
for recoverable failures in an Effect. To pass a decoder as a function,
use `decodeSync(User)`.

All three named declarations — `schema`, `service`, and `error` — share one header
shape: `keyword Name [<typeParams>] [tag] = body`. The body is braced when it is a
record-like list of fields or members:

```funkscript
export schema User = { id: UUID, name: String }
export error NotFound = { id: String }
export service Greeter = { greet: (name: String) => Effect<String> }
export service Greeter "custom/tag" = { greet: (name: String) => Effect<String> }
```

The parenthesized `error Name(fields)` and indented `service Name` forms were
removed under the Strict Zero-Alias policy; the parser rejects them with the
canonical form in the diagnostic. All three declarations also accept type
parameters:

```funkscript
export error Box<T extends String> = { value: T }
export service Repo<T> = { find: (id: String) => Effect<T> }
```

A generic error emits a non-generic `Schema.TaggedError` class, a generic interface
for the typed error, and a generic constructor (`Box({ value: "ok" })` infers
`Box<String>`). Every type parameter must be **constrained to a runtime
schema-backed type**: a primitive schema, a data schema, or an array/union/record
built from them. Fields that mention a type parameter validate with that constraint
(`T extends Item` validates with `Item`). An unconstrained parameter, or a constraint
with no runtime schema, is a `FS_UNCONSTRAINED_GENERIC_ERROR` compile error —
without a schema there is nothing to validate, and `Schema.Unknown` would silently
pass any value. Concrete errors remain the preferred choice for distinct failure
reasons, as Effect recommends.

A generic service emits a shape interface, an internal tag class, `const Repo` as
the usable tag value, a `Repo.Service` type for the shape with untyped parameters,
and `type Repo<T> = Repo$Shape<T>` for typed parameter annotations, for example
`(repo: Repo<Number>) => ...`. Direct calls through the tag (`Repo.find(...)`) are
rejected with a `GENERIC_SERVICE_DIRECT_CALL` diagnostic: Effect v4 removed static
service accessors, and a direct call would silently resolve to an untyped
instance. Bind the service in an effect block and pass it to a typed helper
instead. Effect's base classes cannot reference class type parameters in
TypeScript, which is why the tag class is kept non-generic in its own body.

### 8.1 Data-shape `schema`: Effect `Schema` + static TypeScript type

Declaring a data-shape `schema` generates **both** a runtime `Schema` constant and a static
TypeScript `type` with the same name — there is no separate type declaration to keep in
sync.

```funkscript
export schema Username =
  String
  |> Schema.check(Schema.isTrimmed())
  |> Schema.check(Schema.isMinLength(3))
  |> Schema.brand("Username")

export schema User = {
  id: UUID
  name: Username
  age: Int |> Schema.check(Schema.isBetween({ minimum: 0, maximum: 150 }))
  role: "admin" | "member" = "member"
  bio: Option<NonEmptyString>
  visits: NonNegativeInt = 0
}
```

Compiles to:

```ts
import { Effect, Schema, pipe } from "effect";

export const Username = pipe(
  Schema.String,
  Schema.check(Schema.isTrimmed()),
  Schema.check(Schema.isMinLength(3)),
  Schema.brand("Username"),
);
export type Username = typeof Username.Type;

export const User = Schema.Struct({
  id: Schema.UUID,
  name: Username,
  age: pipe(
    Schema.Int,
    Schema.check(Schema.isBetween({ minimum: 0, maximum: 150 })),
  ),
  role: Schema.Union([Schema.Literal("admin"), Schema.Literal("member")]).pipe(
    Schema.withDecodingDefaultType(Effect.sync(() => "member")),
  ),
  bio: Schema.OptionFromOptionalNullOr(Schema.NonEmptyString, {
    onNoneEncoding: "omit",
  }),
  visits: Schema.NonNegativeInt.pipe(
    Schema.withDecodingDefaultType(Effect.sync(() => 0)),
  ),
});
export type User = typeof User.Type;
```

Because `User` is both a type and a `Schema` value, it works in type annotations and at
runtime boundaries without duplication:

```funkscript
// In a type annotation:
greetUser = (user: User) => "Hello, {user.name}!"

// At a runtime validation boundary:
user <- rawInput |> decode(User)
todo <- response |> HttpClientResponse.schemaBodyJson(Todo)
```

#### Schema constructors

Every data-shape `schema` (and every built-in Schema scalar such as `UUID`, `Int`,
`NonEmptyString`) is also callable as a **validating constructor**. This replaces type
casts: values are either constructed or decoded, never asserted with `as`.

```funkscript
id = UUID("0b9e6c1e-5f6a-4c6e-9a43-0c2f3b1d9e7a")
name = Username("ada")

ada = User({
  id
  name
  age: 36
})
```

```ts
const id = Schema.UUID.make("0b9e6c1e-5f6a-4c6e-9a43-0c2f3b1d9e7a");
const name = Username.make("ada");
const ada = User.make({ id, name, age: 36 });
```

Rules:

- `Name(value)` lowers to `Name.make(value)`, which validates refinements and applies
  brands at runtime (throwing a defect if validation fails).
- For untrusted input (`Unknown`, request bodies, files), use `Schema.decodeUnknownEffect(Name)`,
  which keeps validation failure as a typed `ParseError` in the Effect error channel.
- Compile-time-only `schema` aliases and contracts have no constructor. Generic data
  declarations produce schema factories rather than constructors for raw values.
- Tagged-union variants (`Circle(...)`) and `error` declarations (`NotFound(...)`) already
  have positional constructors (§8.2, §8.3); the rule "uppercase name called like a
  function = validated construction" holds everywhere.

#### How data-shape `schema` lowers

1. **Data-shape `schema` declarations** (primitives `string`, `number`, `boolean`, `bigint`;
   built-in Schema scalars like `Int`, `NonNegativeInt`, `Positive`, `NonEmptyString`,
   `UUID`, `ULID`, `DateTimeUtc`, `Duration`; string/number/boolean literals; record shapes
   `{ ... }`; `Array<T>`; tuples `[A, B]`; `Option<T>`; `Result<A, E>`; unions `A | B` of
   data shapes; `|> Schema.*` refinement pipelines; and references to other
   `schema`/`error` declarations) compile to a runtime `Schema` value **and**
   `type Name = typeof Name.Type`.
2. **Absence and default fields in record `schema` declarations:**
   - `field: Option<Type>` uses `Schema.OptionFromOptionalNullOr(Type, { onNoneEncoding: "omit" })`.
     After explicit schema decoding, an omitted field, `undefined`, or `null` is decoded to `Option.none()`,
     and a present value is `Option.some(value)`. This provides a true Pit of Success for real-world REST
     and SQL APIs that serialize absent fields as `null`. Encoding `None` omits the field; encoding
     `Some(value)` produces the ordinary JavaScript value. This works inside nested schema records as well.
   - `field: Type = defaultExpr` uses Effect's `Schema.withDecodingDefaultType`.
     Missing or `undefined` input gets the decoded default, evaluated lazily during
     decoding. The encoded field is optional; the decoded field is required. Defaults
     are not applied until decoding occurs.

#### Derive record schemas

Use `pick`, `omit` and `map(optionalKey)` directly in a `schema` pipeline. Start
with an explicit list of public fields so adding a private field to the account
cannot expose it through the public profile.

```funkscript
export schema Account = {
  id: String
  name: String |> check(isMinLength(1))
  bio: String
  internalNote: String
}

export schema PublicProfile = Account |> pick(["id", "name", "bio"])

export schema EditableProfile = PublicProfile |> omit(["id"])

export schema ProfilePatch = EditableProfile |> map(optionalKey)
```

Decoding an account with `PublicProfile` drops `internalNote`. The next step
removes `id` from the editable fields. A patch can supply just `{ name: "Ada" }`
or omit both keys. The original name check still rejects an empty string.
Here `optionalKey` allows omission and rejects explicit `undefined` or `null`.

The compiler emits `Account.mapFields(Struct.pick(["id", "name", "bio"]))`
and `EditableProfile.mapFields(Struct.map(Schema.optionalKey))`. It supplies
the Effect imports. Named imports and local bindings take precedence.
Each derived schema has its own inferred type and decoder.

You can chain the steps in one declaration.

```funkscript
schema Patch = PublicProfile |> omit(["id"]) |> map(optionalKey)
```

For required fields, `map(NullOr)` accepts null, `map(UndefinedOr)` accepts
undefined, and `map(NullishOr)` accepts either. The key must still be present.
Use `map(JSNullish)` to allow omission as well. This applies `NullishOr`
to each field and then marks each key optional.

```funkscript
schema RequiredAnswers = EditableProfile |> map(NullishOr)
schema FormInput = EditableProfile |> map(JSNullish)
schema Name = Schema.Trim |> check(isMinLength(2))
```

For a known record, the compiler follows nullish fields through literal
`pick` and `omit` lists and named imports or re-exports. You can match a
derived field directly. For example, an omitted bio keeps the existing
value, a null clears it, and supplied text replaces it.

```funkscript
updateBio = (patch: FormInput, current: String) =>
  match patch.bio
    | None(Undefined) => current
    | None(Null) => ""
    | Some(value) => value |> trim
```

A custom field transformation or a dynamic key list can obscure the
resulting shape. Use an explicit `JSNullish<T>` annotation in those cases.

The `Name` decoder trims the input before checking its length. Qualified
Effect schema values such as `Schema.Trim` also work in record fields.

Plain `fromZod(z.object(...))` and `fromValibot(v.object(...))` bindings
support the same projections. For these objects and records derived with
`fromTs`, you can match fields after `map(JSNullish)` or `map(NullishOr)`
directly, just like `patch.bio` above. The checker verifies each property
against the projected type. The derived Effect struct uses each retained
field's external decoder, including field checks and transformations.
Use an asynchronous decoder for asynchronous validators. The original
binding still runs the complete external validator.

Derive from the plain object before adding Zod object checks, catchall
policies, Valibot object pipelines or fallbacks, or field defaults.
Unsupported projections can throw when the derived schema is constructed.
Apply cross-field checks to the resulting shape.

Explicit `mapFields` still works. Use it for custom field transformations
such as `Account |> mapFields(transformFields)`.

Field validators survive projection. Effect drops checks on the whole record
by default. Reapply any cross-field rules that still hold after changing the
fields. Use `pick` for editable fields too if the public view may gain new
read-only fields.

[Run the complete example](https://github.com/de-angelov/FunkScript/blob/main/examples/schema-derivation.fun) with `funkscript run examples/schema-derivation.fun`.

#### Defaults and absent values

Defaults are explicit boundary behavior, not a substitute for required data:

| Input                        | `field: T = default`                 | `field: Option<T>`             |
| ---------------------------- | ------------------------------------ | ------------------------------ |
| key absent                   | decoded default                      | `Option.none()`                |
| key present with `undefined` | decoded default                      | `Option.none()`                |
| key present with `null`      | schema error unless `T` accepts null | `Option.none()`                |
| key present with a value     | validated value                      | `Option.some(validated value)` |
| encoding                     | field is included                    | `None` is omitted              |

A defaulted `Option<T>` is still a defaulted field: an omitted or `undefined` key uses the
default, while `null` is rejected unless the inner schema accepts it. Use `Option<T>`
without a default when `null` should decode to `None`.

Defaults run per decode and should be pure, immutable values. A function call, clock read,
random value, environment lookup, or shared mutable object in a default can make decoding
non-deterministic or reuse state. Defaults do not emit constructor defaults, so
`Schema.make` and in-memory construction still require the field. 3. **Deeply `readonly` at rest:** All fields in a `schema` are `readonly` in the static type
inferred by `Schema.Struct`. Updating a value produces a new immutable value via
`{ ...user, a.b: 1 }` or a `mut` copy-on-write draft (backed by Mutative's `create`, see
§6.2). 4. **Refinement pipelines in schemas:** Use `Schema.check` with a filter on a
schema or a record field. For example, `Int |> Schema.check(Schema.isGreaterThanOrEqualTo(0))`
requires a nonnegative integer. Use `String |> Schema.check(Schema.isPattern(/^[a-z]+$/))`
to accept only lowercase ASCII letters. 5. **Compile-time-only `schema` declarations:** When a `schema` contains non-serializable
constructs — function arrows `=>`,
`Effect<...>`, `Layer<...>`, `Stream<...>`, services, or `unknown` — the compiler emits
a pure TypeScript `type` alias only:

```funkscript
export schema Lookup = (id: String) => Effect<User, NotFound>
```

```ts
export type Lookup = (id: string) => Effect.Effect<User, NotFound>;
```

Using a compile-time-only `schema` in value position (for example passing `Lookup` to
`Schema.decodeUnknownEffect`) is reported as a clear compiler error. Generic callback-bearing
records are contracts too: their type parameters do not turn callbacks into validated data.

### Generic data schemas

A generic data record is a **schema factory**. Pass a runtime schema for each type
parameter to create the concrete decoder; the corresponding generic type describes
decoded values:

```funkscript
export schema Page<A> = {
  items: Array<A>
  next: Option<String>
}

export schema Country = {
  name: String
}

export countryPageSchema = Page(Country)
export names = (page: Page<Country>) => page.items |> map((country) => country.name)
```

Decode untrusted values with an Effect Schema decoder applied to `countryPageSchema`.
Omitted `next` decodes to `Option.none()` and encodes back as an omitted field, as in
non-generic data schemas. Generic schema arguments retain their own encoded types and
validation behavior. A callback-bearing declaration such as
`schema Handler<A> = { handle: (value: A) => Void }` is a static contract, not a decoder.

This first slice supports unconstrained type parameters and required, optional, or
defaulted fields made from primitives, type parameters, arrays, unions, verified data
schemas, and nested records. Defaults are applied during decoding. Generic data schemas
can also compose verified generic factories, including through named imports:

```funkscript
export schema Result<A> = {
  data: Page<A>
  requestId: String
}
```

Recursive generic declarations are not supported. Generic tagged unions have their own
runtime schema factories (§8.2). A generic data schema can be used
in another data schema as `Page<Country>`, including through a named import or named
re-export when the compiler can verify the factory and its named data dependencies.
Imported data schema arguments and dependencies must be verifiable record schemas;
records with recursive references or unverified codecs are not inferred across
modules. `SchemaInput` does not yet accept generic applications.
Factory arguments must have required, readonly **field modifiers**; passing an
optional-key or mutable-key wrapper is rejected by type checking and at the factory
boundary. Declare optional fields on the generic data record itself. Nested values keep
the mutability and validation semantics of the schema supplied by the caller.
Unsupported shapes and runtime arguments are rejected rather than widened to
`Schema.Unknown`.

### 8.2 Tagged-union `schema` (`| Variant(...)`)

When a `schema` declaration's right-hand side is an indented block of `| UpperIdent`
variants, it declares an algebraic tagged union:

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export schema Color =
  | Red
  | Green
  | Blue
```

Compiles to `Data.TaggedEnum`, positional constructor functions, and — for monomorphic
unions — a runtime `Schema.TaggedUnion` companion. Non-recursive, unconstrained generic
unions emit a schema factory.

```ts
export type Shape = Data.TaggedEnum<{
  Circle: { readonly radius: number };
  Rect: { readonly width: number; readonly height: number };
}>;
const $Shape = Data.taggedEnum<Shape>();

export const Circle = (radius: number): Shape & { readonly _tag: "Circle" } =>
  $Shape.Circle({ radius });
export const Rect = (
  width: number,
  height: number,
): Shape & { readonly _tag: "Rect" } => $Shape.Rect({ width, height });

export const Shape = Schema.TaggedUnion({
  Circle: { radius: Schema.Number },
  Rect: { width: Schema.Number, height: Schema.Number },
});

export type Color = Data.TaggedEnum<{
  Red: {};
  Green: {};
  Blue: {};
}>;
const $Color = Data.taggedEnum<Color>();

export const Red: Color & { readonly _tag: "Red" } = $Color.Red();
export const Green: Color & { readonly _tag: "Green" } = $Color.Green();
export const Blue: Color & { readonly _tag: "Blue" } = $Color.Blue();

export const Color = Schema.TaggedUnion({
  Red: {},
  Green: {},
  Blue: {},
});
```

Tagged unions may declare type parameters:

```funkscript
export schema Box<A> =
  | Full(value: A)
  | Empty
```

This emits a generic `Data.TaggedEnum` type, generic constructor functions, and a runtime
schema factory. Pass one schema per type parameter to build the decoder:

```funkscript
numberBox = Box(Schema.Number)
```

Match arms and imports preserve the instantiated payload type, and
`schema NumberBox = Box<Number>` provides both a type and a runtime decoder.
A generic alias such as `schema Wrapped<A> = Box<A>` provides a schema factory.
Recursive tagged unions, including mutually recursive ones, stay type-only so their schema
factories do not self-reference. Constrained generic unions also stay type-only at runtime;
their constructor type-parameter constraints are preserved.

Rules:

- At least one variant.
- Variant names are UpperCamel, unique, and must differ from the union schema name.
- Constructor names are unique across all tagged-union `schema` and `error` declarations in
  a module; they share one value namespace.
- Field names are lowerCamel, `readonly` by default, and unique within a variant. Variant
  fields may also use Schema scalars and `|> Schema.*` refinements.
- `_tag` is reserved.
- Nullary tagged-union constructors are values: `Red`, not `Red()`.
- Tagged-union `schema` declarations may declare type parameters. Generic constructors,
  matching, imported aliases such as `schema NumberBox = Box<Number>`, and non-recursive,
  unconstrained runtime schema factories are supported. Recursive and constrained unions
  remain type-only at runtime.
- A monomorphic exported tagged-union `schema` exports the static type, its variant
  constructors and a `Schema.TaggedUnion` companion. The
  internal `$Shape` helper is private to the module. Supported generic unions also export a schema factory. Construct variants with `Circle(...)`/`Red`, and use `Shape`
  as the type.

### 8.3 `error`

```funkscript
export error NotFound = { id: String }
export error ValidationFailed = { field: String, message: String }
export error Boom = {}
```

The constructor takes a record of field values.

```funkscript
Effect.fail(NotFound({ id }))
Effect.fail(Boom({}))
```

To share a payload between errors, declare a record schema once and use
its name after `=`. Each error retains its own tag and constructor.

```funkscript
schema FieldIssue = {
  field: String |> check(isMinLength(1))
  message: String
}

export error ValidationError = FieldIssue
export error RegistrationError = FieldIssue
export schema AppError = | ValidationError | RegistrationError

export describeIssue = (issue: AppError) =>
  match issue
    | ValidationError(field, message) => "{field} failed validation. {message}"
    | RegistrationError(field, message) => "{field} blocked registration. {message}"
```

Construct an instance with `ValidationError({ field: "email", message: "Required" })`.
The original record supplies the validators and field order for positional
patterns. Declare the record before the error or import it by name from a
FunkScript module. Use a concrete record declaration with a runtime decoder.
Generic errors still require inline fields.

Fields are readonly, and `_tag` is reserved for the error name. FunkScript emits a
`Schema.TaggedError` class and a constructor that creates an instance of it. Use the
tag with `Effect.catchTag` or `match`, and use the generated class as a codec when
serializing or decoding errors across HTTP or RPC boundaries.

An empty declaration such as `error Boom = {}` still creates a fresh error with a
call-site stack trace on each `Boom({})` call. Nullary tagged-union variants such as
`Red` are constant values.

In a pattern, every nullary constructor is a bare name: `Boom`, `Red`, `None`. Only
_construction_ of an error uses parentheses. The parser rejects `Boom()` in pattern
position with a suggestion to drop the parentheses.

Error constructor names share the value namespace with tagged-union `schema` constructors.
The compiler rejects collisions.

### 8.4 Imported TypeScript schemas

When interoperating with existing TypeScript libraries, SDK models, or external type definitions,
FunkScript allows automatically deriving Effect `Schema` values and companion static types directly
from imported TypeScript types using the `Name = fromTs(Type)` syntax.

```funkscript
import { fromTs } from "funkscript/schema"
import type { UserProfile } from "./schema-types.js"

export User = fromTs(UserProfile)
```

Import `fromTs` from `funkscript/schema` and assign its result to an uppercase
name at the top level. The compiler reads the type argument at build time
and removes the adapter import. You can group it with `fromZod` and
`fromValibot`, which accept runtime validators. The older declarations
`schema User = from ts<UserProfile>`, `schema User = fromTs<UserProfile>`,
and `ts schema User = UserProfile` were removed; the parser reports an
actionable error with this canonical form.

#### Generated code and exports

For `export User = fromTs(UserProfile)`, the compiler emits:

1. **A callable Effect schema** that decodes synchronously with `User(input)`.
2. **A static TypeScript type alias:** `export type User = typeof User.Type;`

The exported type is available to other tooling. With a generated type view
(`funkscript typegen` or the Vite `types` option) or the TypeScript 7 content
mapper, a TypeScript consumer can import it with a type-only import:

```ts
import type { User } from "./model.fun";
```

Top-level uppercase bindings created with named imports of `fromZod` and
`fromValibot` also provide a schema and its decoded type. For example,
`export Product = fromZod(ProductZod)` lets callers write `(p: Product) => p.price`.
Call `Product(input)` for synchronous validation or use `input |> decode(Product)`
to handle failures in an Effect and support asynchronous validation.

#### Supported TypeScript types

The compiler introspects the imported type using the TypeScript compiler API and derives corresponding Effect schemas:

| TypeScript construct                            | Derived Effect Schema                     | Notes                                                                                                                                                                                       |
| ----------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `string`                                        | `Schema.String`                           | Primitives                                                                                                                                                                                  |
| `number`                                        | `Schema.Number`                           | Primitives                                                                                                                                                                                  |
| `boolean`                                       | `Schema.Boolean`                          | Primitives                                                                                                                                                                                  |
| `null`                                          | `Schema.Null`                             | Primitives                                                                                                                                                                                  |
| `undefined`                                     | `Schema.Undefined`                        | Primitives                                                                                                                                                                                  |
| String literal (`"admin"`)                      | `Schema.Literal("admin")`                 | Exact string value                                                                                                                                                                          |
| Number literal (`200`)                          | `Schema.Literal(200)`                     | Exact numeric value                                                                                                                                                                         |
| Boolean literal (`true`)                        | `Schema.Literal(true)`                    | Literal boolean (or `Schema.Boolean` if both true and false are in a union)                                                                                                                 |
| Arrays (`T[]`, `Array<T>`, `ReadonlyArray<T>`)  | `Schema.Array(ElemSchema)`                | Supports nested arrays (`T[][]`)                                                                                                                                                            |
| Record index signatures (`Record<string, V>`)   | `Schema.Record(Schema.String, ValSchema)` | Key must be string                                                                                                                                                                          |
| Object interfaces and type literals (`{ ... }`) | `Schema.Struct({ ... })`                  | Field names preserved; nested structs supported                                                                                                                                             |
| Recursive root record                           | `Schema.suspend(() => schemaRef)`         | Supports finite data whose recursive references lead back to the imported root record, including through arrays and optional fields. Decoded arrays and records have readonly static types. |
| Optional properties (`field?: T`)               | `field: Schema.optional(FieldSchema)`     | Accepts omitted properties and present `undefined` values. `Schema.Struct` decoding strips undeclared extra keys from decoded output.                                                       |
| Nullable unions (`T \| null`)                   | `Schema.NullOr(InnerSchema)`              | Explicit nullable wrapper                                                                                                                                                                   |
| Optional unions (`T \| undefined`)              | `Schema.UndefinedOr(InnerSchema)`         | Explicit undefined wrapper                                                                                                                                                                  |
| Nullish unions (`T \| null \| undefined`)       | `Schema.NullishOr(InnerSchema)`           | Null or undefined                                                                                                                                                                           |
| General unions (`A \| B`)                       | `Schema.Union([SchemaA, SchemaB])`        | Disjoint or variant unions                                                                                                                                                                  |

#### Rejected types and strict diagnostics

To preserve FunkScript's runtime safety guarantees, the compiler strictly rejects types that cannot be safely converted to runtime data schemas without silent widening:

The check command and language server report these failures as `FS_IMPORTED_SCHEMA`,
point to the FunkScript schema declaration, and include the unsupported field path and
a suggested next step. When the TypeScript declaration is available on disk, diagnostics
also link to the unsupported field in that file.

- **`any`:** Strictly rejected. FunkScript does not allow silent widening to `Schema.Unknown`.
  `Type 'any' [in 'Path'] is not supported for schema derivation. FunkScript does not allow silent widening to Schema.Unknown.`
- **`unknown`:** Rejected as a target type for schema derivation.
  `Type 'unknown' [in 'Path'] is not supported for schema derivation.`
- **`never`:** Rejected.
  `Type 'never' [in 'Path'] is not supported for schema derivation.`
- **Functions and methods:** Types containing call signatures, construct signatures, or method declarations are rejected.
  `Function type is not supported for schema derivation.` or `Method 'Path.method' is not supported for schema derivation.`
- **Classes:** Class constructors and class instances are rejected (use structural interfaces instead).
  `Class 'ClassName' is not supported for schema derivation.`
- **Unsupported built-in objects:** JavaScript built-ins (`Date`, `RegExp`, `Map`, `Set`, `WeakMap`, `WeakSet`, `Promise`, `ArrayBuffer`, typed arrays, `Error`, etc.) are rejected with actionable diagnostics.
  `Type 'Date' is not supported for schema derivation.`
- **Other recursive types:** Cycles that do not lead back to the imported root record remain unsupported and produce a recursive type diagnostic. Cyclic JavaScript object values are not supported input.
- **Unresolved types:** Non-existent or un-imported type names produce clear compiler diagnostics locating the missing identifier.

#### Limits and constraints

1. **Source resolution:** The referenced TypeScript type must be imported into the FunkScript file via an `import` declaration (`import type { Target } from "./types.js"`) or declared locally within a `ts { ... }` escape block.
2. **NodeNext module resolution:** Imports are resolved relative to the FunkScript file using standard NodeNext ECMAScript module resolution.
3. **Monomorphic concrete types:** Schema derivation operates at compile time on concrete, resolved types. Generic schemas must provide concrete type arguments when deriving schemas.
4. **Recompilation reflection:** The FunkScript compiler reads external TypeScript source and declaration files during compilation. Modifying the external TypeScript types causes the derived schema to update automatically on the next compilation.

#### End-to-end example: validation and error reporting

The following example demonstrates declaring an Effect Schema from an external TypeScript interface, performing runtime validation on untrusted input, and reporting validation errors.

##### 1. External TypeScript definitions (`schema-types.d.ts`)

```ts
export type UserRole = "admin" | "member" | "guest";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  age?: number;
  bio: string | null;
  tags: string[];
}
```

##### 2. FunkScript schema and validation logic (`examples/ts-schema-validation.fun`)

```funkscript
import { fromTs } from "funkscript/schema"
import type { UserProfile } from "./schema-types.js"
import { Console, Option, Schema } from "effect"

// Declare Effect Schema from the external TypeScript interface
export User = fromTs(UserProfile)

// Decode unknown input returning Option<User> via Schema.decodeUnknownOption
export decodeUserOption = (raw: Unknown) =>
  Schema.decodeUnknownOption(User)(raw)

// Decode unknown input returning Result<User, SchemaError> via Schema.decodeUnknownResult
export decodeUserResult = (raw: Unknown) =>
  Schema.decodeUnknownResult(User)(raw)

export main =
  effect {
    _ <- Console.log("[FunkScript] Validating imported TypeScript schema...")

    // Valid payload satisfying UserProfile
    validInput = {
      id: "usr_100"
      name: "Ada Lovelace"
      email: "ada@example.com"
      role: "admin"
      bio: "Mathematician"
      tags: ["math", "computing"]
    }

    // 1. Direct synchronous decoder generated by the compiler
    directUser = User(validInput)
    _ <- Console.log("Direct User call decoded: {directUser.name} ({directUser.role})")

    // 2. Option-based decoding: yields Option.Some(user)
    userOpt = decodeUserOption(validInput)
    _ <- match
      | Option.isSome(userOpt) => Console.log("Option decoder: user validated successfully")
      | _ => Console.log("Option decoder: unexpected failure")

    // 3. Result-based decoding: yields Result.Success(user)
    validRes = decodeUserResult(validInput)
    _ <- match
      | validRes._tag #= "Success" => Console.log("Result decoder: user validated successfully")
      | _ => Console.log("Result decoder: unexpected failure")

    // Invalid payload missing required email and providing an invalid role
    invalidInput = {
      id: "usr_200"
      name: "Unknown Role"
      email: "test@example.com"
      role: "superadmin"
      bio: "Developer"
      tags: []
    }

    // Option decoder cleanly returns Option.None on validation failure
    invalidOpt = decodeUserOption(invalidInput)
    _ <- match
      | Option.isNone(invalidOpt) => Console.log("Option decoder: correctly rejected invalid role")
      | _ => Console.log("Option decoder: unexpected pass")

    // Result decoder captures detailed SchemaError message
    invalidRes = decodeUserResult(invalidInput)
    _ <- match
      | invalidRes._tag #= "Failure" => Console.log("Result decoder: rejected invalid input with error: {invalidRes.failure.message}")
      | _ => Console.log("Result decoder: unexpected pass")

    => 0
  }
```

Running this program validates the payload against the generated Effect Schema and outputs:

```text
[FunkScript] Validating imported TypeScript schema...
Direct User call decoded: Ada Lovelace (admin)
Option decoder: user validated successfully
Result decoder: user validated successfully
Option decoder: correctly rejected invalid role
Result decoder: rejected invalid input with error: Expected "admin" | "member" | "guest"
  at ["role"]
```

---

## 9. Effects

Effect is the only effect model. There is no `async`/`await`, no Promise chain, no
`setTimeout`, and no manual `try`/`catch` in the surface. Promise-based libraries are
interop, wrapped with `Effect.tryPromise` or an Effect platform module.

### 9.1 `effect` blocks (scoped by default)

The canonical form uses braces with one statement per line. In FunkScript, `effect` blocks are **scoped by default**, lowering to `Effect.scoped(Effect.gen(...))` to guarantee that resources acquired with `Effect.acquireRelease` are safely closed at the block boundary. Named effect bindings are automatically wrapped in `Effect.fn(name)` so the generated effect carries a tracing span:

```funkscript
export getUser = (id: String) =>
  effect {
    user <- UserRepo.find(id)
    org <- OrgRepo.find(user.orgId)
    => { user, org }
  }
```

```ts
export const getUser = (id: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const user = yield* (yield* UserRepo).find(id);
      const org = yield* (yield* OrgRepo).find(user.orgId);
      return { user, org };
    }),
  );
```

When the last step runs an effect and returns its success value, you can
combine `result <- readFile(file)` and `=> result` on one line:

```funkscript
export processFile = (path: String) => effect {
  file <- acquireFile(path)
  => result <- readFile(file)
}
```

The shorthand takes a single binding name and must be the last statement in
the block. Both forms use the same error propagation and scoping. Set
`rules.allowEffectReturnBind: false` in `funkscript.config.fun` to require
separate bind and return statements. A block with
only that step can fit on one line:

```funkscript
export load = effect { => result <- foobar() }
```

#### Scoped vs. Unscoped Effects (`effect` vs. `effect (unscoped)`)

In FunkScript, `effect` blocks are **scoped by default** (`Effect.scoped(Effect.gen(...))`). This provides safe, automatic cleanup boundaries for self-contained workflows, ensuring any resources acquired via `Effect.acquireRelease` or finalizers registered via `Effect.addFinalizer` are cleanly torn down when the block exits:

```funkscript
// Boundary (Consumer): opens and closes its own Scope
export processFile = (path: String) => effect {
  file <- acquireFile(path)
  data <- readFile(file)
  // 'file' is automatically closed here when the block exits!
  => data
}
```

```ts
export const processFile = (path: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const file = yield* acquireFile(path);
      const data = yield* readFile(file);
      return data;
    }),
  );
```

#### The Immediate-Close Trap and Resource Constructors

When writing a reusable **resource constructor** (provider) that creates a resource and attaches finalizers for a caller to manage, standard `effect` causes a silent runtime failure: `Effect.scoped` closes immediately when the constructor returns, executing finalizers and tearing down the resource before the caller can use it (leading to `EPIPE: broken pipe`, `Connection closed`, or closed stream errors).

To build resource constructors that pass open resources and attach finalizers to the **caller's scope**, use `effect (unscoped)`:

| Role                                | Responsibility                                                                               | Keyword             | Emitted TypeScript                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------- |
| **Resource Constructor** (Provider) | Creates a resource and attaches cleanup to the caller's scope without closing it.            | `effect (unscoped)` | `Effect.gen(...)` (requires `Scope` in environment `R`) |
| **Resource Consumer** (Boundary)    | Creates a fresh `Scope`, runs work using resources, and ensures all resources are torn down. | `effect` (default)  | `Effect.scoped(Effect.gen(...))`                        |

#### Resource Constructor Example:

```funkscript
// Resource Constructor: attaches cleanup to caller's scope
export spawnScopedProcess = (cmd: Array<String>, cwd: String) => effect (unscoped) {
  proc = Bun.spawn(cmd, { cwd: cwd })
  _ <- Effect.addFinalizer(() => proc.kill("SIGTERM"))
  => proc
}

// Resource Consumer (Boundary): manages the lifetime
export runAgentSession = (cmd: Array<String>, cwd: String) => effect {
  proc <- spawnScopedProcess(cmd, cwd)  // Finalizer attaches to runAgentSession's scope
  outText <- js Bun.readableStreamToText(proc.stdout)  // Stream reads successfully!
  code <- js proc.exited
  => { exitCode: code, output: outText }
}

// Scope closes here when runAgentSession completes or is cancelled,
// triggering the finalizer and guaranteeing zero orphan processes!
```

```ts
export const spawnScopedProcess = (cmd: ReadonlyArray<string>, cwd: string) =>
  Effect.gen(function* () {
    const proc = Bun.spawn(cmd, { cwd });
    yield* Effect.addFinalizer(() => Effect.sync(() => proc.kill("SIGTERM")));
    return proc;
  }); // Note: No Effect.scoped wrapper!
```

#### Compile-Time Guardrail: `FS_PREMATURE_FINALIZER_CLOSE`

`funkscript check` reports a likely premature close when a scoped `effect` block
registers a finalizer and returns a non-Void value, or returns a resource bound
from `Effect.acquireRelease`. The latter check follows simple local aliases and
providers, including named imports, namespace imports, and named re-exports of
FunkScript providers. It also recognizes Effect's `makeSpanScoped` and
`forkScoped` as scope-bound values. The check follows
resources into returned records, arrays, aliases, and closures, and rejects
object-valued properties that may still depend on the resource. It permits
independent literals and primitive properties such as a numeric `resource.fd`
when their type can be established. A primitive handle can itself represent a
resource, so returning one may still be unsafe; the check is conservative and
does not provide Rust-style lifetime guarantees. Unrecognized providers,
dynamic interop, and other indirect escapes still need review. Requiring an
Effect `Scope` alone does not establish that a result is scope-bound; unknown
external providers are not automatically treated as resource constructors.
This diagnostic is part of `funkscript check` and the normal checked `run` and
`build` paths. Transpilation alone and `--no-check` do not enforce it.

```text
src/proc.fun:4:8 - error PREMATURE_FINALIZER_CLOSE: Finalizer registered with 'Effect.addFinalizer' in a scoped effect block will execute immediately when this function returns, closing the returned resource or a resource it captures.
  4 |   _ <- Effect.addFinalizer(() => proc.kill("SIGTERM"))
    |        ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  help: Change 'effect' to 'effect (unscoped)' so the resource's lifetime is bound to the caller's scope, or finish using the resource inside this block and return an independent value.
```

#### Direct service calls

When calling a method on a service inside an `effect` block, you do not need an intermediate
service bind (`repo <- UserRepo`). Calling `user <- UserRepo.find(id)` directly desugars to
fetching the service from Context and invoking the method, auto-tracking `UserRepo` in the
effect's `R` (requirements) channel.

Explicit service binding (`repo <- UserRepo`) remains fully supported when you need to retain
a local reference to the service instance or invoke multiple operations on it.

### 9.2 Bind and discard

```funkscript
name <- fetchName()     // const name = yield* fetchName()
_ <- Console.log(name)  // execute and discard the result
```

- `<-` is the **only** way to execute an effect inside an `effect` block.
- `_ <-` executes an effect and discards its value.
- A bare expression is a value, not an execution.

### 9.3 The non-final expression rule and control-flow lowering

Inside an `effect` block, every non-final statement must be one of:

- a binding: `name = expression` or `mut name = expression`
- a reassignment of a local `mut` binding or `mut` field: `target = expression`
- an effect bind: `name <- expression` or `_ <- expression`
- a control-flow statement: `match` (boolean or value) or a nested `effect` block

The block must end with an explicit return, `=> value`.

Control-flow statements (`match` and nested `effect`) are effect-statement contexts:
their branches follow the same rule, and effects inside them must use `<-` or `_ <-`.
Because `yield*` in JavaScript cannot cross a plain `() => ...` callback boundary, the
emitter lowers `match` inside `effect` blocks as follows:

- **Subjectless (boolean) `match` in an `effect` block** lowers to native JavaScript
  `if / else if / else` statements inside the `Effect.gen(function* () { ... })` generator
  (hoisting a `let` declaration when the `match` is on the right-hand side of `=` or `<-`),
  so `yield*` stays in the generator scope.
- **Value `match` in an `effect` block:** if no arm uses `<-`, `match` lowers to a normal
  `ts-pattern` expression. If any arm uses `<-` (an _effectful match_), each arm body is
  wrapped in `Effect.gen(function* () { ... })` and the entire `match(...)...exhaustive()`
  expression is yielded with `yield*`.

This is a syntax rule, not a type-checking afterthought. It prevents the classic
`Effect.gen` mistake:

```funkscript
// Rejected: the Console.log effect is created but never executed.
effect {
  user <- UserRepo.find(id)
  Console.log("loaded")      // syntax error: non-final bare expression
  => user
}
```

The fix is explicit:

```funkscript
effect {
  user <- UserRepo.find(id)
  _ <- Console.log("loaded")
  => user
}
```

### 9.4 Return value

- An `effect` block ends with `=> value`, which returns that value.
- There is no `return` statement: branching uses `match`, and short-circuiting on a
  recoverable failure uses `<- Effect.fail(MyError(...))`.

An `Effect` value returned with `=>` is **not** automatically yielded. It is returned as a value.
The compiler's post-typecheck pass warns when an `effect` block's return type is itself an
`Effect`, because that is almost always a missing `_ <-`.

### 9.5 Typed error recovery

Recoverable failures are typed values in the `E` channel:

```funkscript
findUser = (id: String) =>
  UserRepo.find(id)
  |> catch
    | NotFound(cause) => Effect.succeed({ id: cause.id, name: "anonymous" })
    | DatabaseError => Effect.fail(ServiceUnavailable())
```

`catch` handles tagged failures from an Effect—either in a pipeline (`eff |> catch`) or
standalone (`catch eff` / `catch (eff)`)—and compiles to `Effect.catchTags`. Each arm
names one or more tags (including `Tag1(e) | Tag2(e)` or-patterns) and returns an
Effect. The optional single lowercase binding (or `_`) names the **whole error**, not
its first field. Tags must be unique; `when` guards, catch-all `_` arms, and
field-destructuring patterns are not supported. Unmatched failures remain in the error
channel, and failures and service requirements introduced by a handler are tracked.
Defects and interruptions are not handled. Pipeline order determines scope: stages before
`catch` are handled, stages after it are not. `catch` is not exception-style `try`/`catch`.

The ordinary Effect combinators remain available:

```funkscript
export findUser = (id: String) =>
  effect {
    user <- UserRepo.find(id)
    => user
  }
  |> catchTag("NotFound", (e) => Effect.succeed({ id: e.id, name: "anonymous" }))
```

### Matching an Effect result

Use the ordinary `match` syntax with `Failure(error)` and `Success(value)` arms when an
Effect should produce a plain value for either outcome:

```funkscript
operation = (id: String) =>
  UserRepo.find(id)
  |> match
    | Failure(error) => { kind: "missing", error }
    | Success(user) => { kind: "found", user }
```

For a statically known `Effect<A, E, R>`, this compiles to `Effect.match` and keeps the
Effect's requirements. Both arms must be present exactly once; their bindings may be omitted
or written as `_`, and guards are not supported. The same form works as `match operationEffect`.
It is type-directed, so `Success` and `Failure` matches on `Result` and other tagged unions
keep their ordinary matching behavior. When either handler should return another Effect, use
`Effect.matchEffect` explicitly.

#### Automatic error union tracking

When sequencing multiple effectful operations with different error types inside an `effect` block,
the generator's `E` channel automatically infers and tracks the union of all possible errors:

```funkscript
export checkout = (cartId: String) =>
  effect {
    cart <- CartRepo.find(cartId)  // fails with NotFound
    _ <- PaymentGateway.charge(cart.total)  // fails with PaymentDeclined
    _ <- Inventory.reserve(cart.items)  // fails with OutOfStock
    => cart
  }

// Return type inferred as:
// Effect<Cart, NotFound | PaymentDeclined | OutOfStock, CartRepo | PaymentGateway | Inventory>
```

Unhandled domain errors are tracked in the signature and can be handled exhaustively with
`match` or `Effect.catchTag`. If a downstream service adds a new error variant, the TypeScript
compiler flags all unhandled call sites automatically.

#### Zero-cost defect demotion (`orDie`)

When a failure is considered an unrecoverable defect or invariant violation (for example, failing
to load an embedded seed configuration or decoding a hardcoded constant), use `|> orDie`:

```funkscript
export loadDefaultConfig =
  effect {
    raw <- ConfigRepo.loadDefault |> orDie
    => raw
  }
```

`|> orDie` strips the error from the `E` channel (demoting `E` to `never`) and converts any failure
into an uncatchable Effect defect. Thanks to Type-Directed Pipeline Resolution (§8.1), bare `orDie`
resolves directly to `Effect.orDie` with zero extra imports.

Use `Effect.catch`, `Effect.catchTag`, `Effect.retry`, `Effect.timeout`,
`Effect.orElse`, and the rest of the combinators. Defects use `Effect.die`; they are not
part of the typed error channel.

There is no `await` and no `async`. Promise interop is explicit:

```funkscript
response <- Effect.tryPromise(() => fetch(url))
```

### 9.6 Effect type alias

In type position:

```funkscript
schema Fetch = (id: String) => Effect<User, NotFound>
```

```ts
type Fetch = (id: string) => Effect.Effect<User, NotFound>;
```

The full form supports requirements as the third parameter:

```funkscript
schema Program = Effect<Void, Never, UserRepo | Logger>
```

Prefer inference for function return types. If you annotate `Effect<A, E>` with only two
parameters, the requirement is `never`; this is correct only when the effect needs no
services.

### 9.7 Running effects: entry modules

Library code only describes effects; it never runs them. Running happens once, at the
edge, in an **entry module**.

```funkscript
// src/main.fun
import { Effect } from "effect"
import { program } from "./app.fun"
import { AppLive } from "./layers.fun"

export main =
  program
  |> Effect.provide(AppLive)
```

The scaffolded entry point (and `funkscript run`) executes the exported `main` with the
platform runtime's `runMain`:

```ts
// generated: .funkscript/entry.ts
import { NodeRuntime } from "@effect/platform-node";
import { main } from "../src/main.js";

NodeRuntime.runMain(main);
```

`runMain` handles `SIGINT`/`SIGTERM` interruption, runs finalizers, logs unhandled
failures, and sets the process exit code.

Rules:

- `Effect.runPromise`, `runSync`, `runFork`, `runCallback`, `runPromiseExit`,
  `runSyncExit`, `Runtime.run*`, and `ManagedRuntime` are allowed only in modules listed
  under `entry` in `funkscript.config.fun` (default `["src/main.fun"]`). Anywhere else they are a
  `funkscript check` error.
- Real runtime boundaries — an HTTP framework handler, a CLI library callback, a
  serverless handler — are added to `entry` explicitly, so every place that crosses from
  Effect into Promise-land is listed in one reviewed file.
- Tests use `it.effect` / `it.scoped` from `@effect/vitest` and never call `run*`.
- The entry module's `main` must have requirements `never`; a missing layer is a type
  error at `runMain`, not a runtime "service not found".

In entry modules, write pipeline runners as bare stages, for example
`program |> runPromise` or `program |> runSync`. Empty calls are rejected.

### 9.8 Concurrency: fibers, channels, and `select`

FunkScript has no `go` keyword, no `chan`, and no `select` statement, because Effect already
provides all three as ordinary values. **Fibers are goroutines**: lightweight green threads
scheduled by the Effect runtime. Unlike goroutines they are **structured** — a fiber is
owned by its parent or a `Scope`, interruption propagates automatically (no `ctx`
plumbing), and a failing worker cancels its siblings.

| Go                           | Effect v3                                                      | FunkScript                                                       |
| ---------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------- |
| `go f()`                     | `Effect.forkScoped` / `Effect.forkChild`                       | `fiber <- Effect.forkScoped(task)`                               |
| wait for a goroutine         | `Fiber.join`                                                   | `result <- Fiber.join(fiber)`                                    |
| `chan T` (buffered)          | `Queue.bounded<T>(n)`                                          | `jobs <- Queue.bounded<Job>(100)`                                |
| `ch <- v` / `v := <-ch`      | `Queue.offer` / `Queue.take`                                   | `_ <- Queue.offer(jobs, job)` / `job <- Queue.take(jobs)`        |
| `select` (first ready wins)  | `Effect.race` / `Effect.raceAll` / `Stream.merge`              | `data <- Effect.race(primary, replica)`                          |
| `errgroup` / `WaitGroup`     | `Effect.all` / `Effect.forEach` with `concurrency`, `FiberSet` | `users <- ids \|> Effect.forEach(fetchUser, { concurrency: 8 })` |
| `sync.Mutex` / semaphore     | `Semaphore.make(n)`, `SynchronizedRef`                         | `sem <- Semaphore.make(1)`                                       |
| `context.WithCancel`         | interruption (`Fiber.interrupt`, scope close)                  | automatic                                                        |
| `time.After` / `time.Ticker` | `Effect.timeout` / `Schedule.spaced`                           | `task \|> Effect.timeout("2 seconds")`                           |
| `defer`                      | `Effect.acquireRelease` / `Effect.ensuring`                    | runs even on interruption                                        |
| fan-out broadcast            | `PubSub`                                                       | `events <- PubSub.unbounded<Event>()`                            |
| one-shot promise / latch     | `Deferred` / `Latch`                                           | `ready <- Deferred.make<void>()`                                 |

#### Structured parallelism (`par`)

FunkScript provides the `par` construct for fork-join structured concurrency. `par` runs all bound tasks in parallel and defaults to `concurrency: "unbounded"`. Use `par (2)` to limit the number of tasks running at once.

```funkscript
export fetchDashboard = (userId: String) =>
  par {
    user <- fetchUser(userId)
    orders <- fetchOrders(userId)
  }

// Without '=>', returns all bound names, including names from destructuring binds
```

```ts
export const fetchDashboard = (userId: string) =>
  Effect.all(
    {
      user: fetchUser(userId),
      orders: fetchOrders(userId),
    },
    { concurrency: "unbounded" },
  );
```

Custom concurrency limits can be specified in parentheses:

```funkscript
export fetchLimited = par (2) {
  a <- taskA()
  b <- taskB()
  => a + b
}
```

> **Safety invariant**: Early returns (`when (...) =>`, when enabled via `rules.allowEarlyReturns`) are statically rejected inside `par` blocks to prevent leaving sibling fibers in an ambiguous or orphaned state.

Destructured effect results are unpacked before the implicit record is returned:

```funkscript
result = par {
  { user, orders } <- fetchDashboard()
}

// result is { user, orders }
```

#### Jittered exponential retries (`retry`)

In production, naive exponential backoffs lead to thundering herd outages. FunkScript's `retry({ backoff, times })` automatically applies `Schedule.jittered` under the hood:

```funkscript
export fetchWithRetry = apiCall |> retry({ backoff: "100 millis", times: 3 })
```

```ts
export const fetchWithRetry = pipe(
  apiCall,
  Effect.retry({
    schedule: Schedule.jittered(Schedule.exponential("100 millis")),
    times: 3,
  }),
);
```

To opt out of jitter (e.g., in deterministic unit tests), specify `jitter: false`.

Use `times` to limit retries. The optional `jitter` setting accepts the literals
`true` and `false` with `backoff`. For a custom policy, provide `schedule` instead
of `backoff`.

#### Structured parallelism with Effect combinators

Most concurrency is "do these N things in parallel and collect the results". That never
needs an explicit fork:

```funkscript
// errgroup: at most 8 in flight; the first failure interrupts the rest
users <- ids |> Effect.forEach(fetchUser, { concurrency: 8 })

// fixed set of heterogeneous tasks, run in parallel, typed record result
{ profile, orders, prefs } <-
  Effect.all({ profile: getProfile(id), orders: getOrders(id), prefs: getPrefs(id) }, { concurrency: 3 })

// select: first to succeed wins, the loser is interrupted
data <- Effect.race(fetchFromPrimary(key), fetchFromReplica(key))

// deadline
report <- buildReport |> Effect.timeout("30 seconds")
```

#### Channels and long-running workers

```funkscript
import { Effect, Queue, Schedule } from "effect"

producer = (jobs: Queue<Job>) =>
  pollNewJobs
  |> Effect.flatMap((batch) => Queue.offerAll(jobs, batch))
  |> repeat(Schedule.spaced("1 second"))

worker = (jobs: Queue<Job>, id: Number) =>
  effect {
    job <- Queue.take(jobs)
    result <- process(job) |> Effect.withSpan("worker.process", { attributes: { id } })
    => result
  }
  |> forever

export pipeline =
  effect {
    jobs <- Queue.bounded < Job > 100  // back-pressure: offer waits when full
    _ <- Effect.forkScoped(producer(jobs))  // "go producer(jobs)"
    _ <- Array.range(1, 4)
    |> Effect.forEach((i) => Effect.forkScoped(worker(jobs, i)))
    => Effect.Never
  }
  |> scoped  // closing the scope interrupts every fiber
```

Rules:

- **Prefer structure over forks.** `Effect.all`, `Effect.forEach`, `Effect.race`, and
  `Stream` cover most needs without ever holding a `Fiber`.
- **`Effect.forkScoped` is the default fork.** Its lifetime is the enclosing `Scope`, so it
  cannot outlive the work that started it. `Effect.forkChild` (owned by the parent fiber)
  is also allowed.
- **`Effect.forkDetach` is flagged by `funkscript check`** (a detached fiber is a goroutine
  leak by construction). Long-lived background work belongs in a layer
  (`Layer.effectDiscard(Effect.forkScoped(worker))`), so its lifetime is the application's.
- **Concurrency is explicit and bounded.** `Effect.forEach` / `Effect.all` are sequential
  unless you pass `concurrency`; `concurrency: "unbounded"` is a `funkscript check` warning
  that suggests a number.
- **Shared state between fibers** uses `Ref`, `SynchronizedRef`, `Queue`, or `PubSub` —
  never a closure-captured `mut` (already a compile error, §6.2).
- `Queue<A>`, `Fiber<A, E>`, `Deferred<A, E>`, `PubSub<A>`, and `Scope` are blessed type
  aliases (§12.1).

---

## 10. Services and layers

```funkscript
import { Config, Console, Effect } from "effect"

export service Greeter = {
  greet: (name: String) => Effect<String>
}

// Pure layer (no dependencies):
export GreeterLive = Greeter {
  greet: (name) => Effect.succeed("Hello, {name}!")
}

// Effectful layer (uses an `effect` block with `<-` to acquire dependencies):
export ConfigurableGreeterLive = Greeter {
  effect {
    prefix <- Config.String("GREETING_PREFIX")
    => {
      greet: (name) => Effect.succeed("{prefix}, {name}!")
    }
  }
}

export main =
  effect {
    message <- Greeter.greet("Ada")
    _ <- Console.log(message)
    => message
  }
  |> provide(GreeterLive)
```

When a service needs another service, put the acquisition inside the
`Service { effect { ... } }` sugar and provide the dependency layer through a
pipeline. Prefer this over writing `Layer.effect(Service, effect { ... })` by
hand:

```funkscript
import { Console, Effect } from "effect"

export service Database = {
  query: (sql: String) => Effect<Array<String>>
}

export service Repo = {
  listUsers: () => Effect<Array<String>>
}

export DatabaseLive = Database {
  query: (_sql) => Effect.succeed([])
}

export RepoLive =
  Repo {
    effect {
      database <- Database
      => {
        listUsers: () => database.query("select username from users")
      }
    }
  }
  |> provide(DatabaseLive)

export main =
  effect {
    users <- Repo.listUsers()
    _ <- Console.log("Loaded {users.length} users")
    => users
  }
  |> provide(RepoLive)
```

The sugar works for imported service keys as well:
`import { Repo } from "./repo.fun"` then `export RepoLive = Repo { ... }`.
Use the plain `Service { implementation }` form when construction is pure and
`Service { effect { ... } }` when the implementation acquires services or
resources. Keep dependencies private with `|> provide(...)` or combine layers
with `Layer.mergeAll(...)` at the composition root.

```ts
import { Config, Console, Context, Effect, Layer } from "effect";

export class Greeter extends Context.Service<
  Greeter,
  {
    readonly greet: (name: string) => Effect.Effect<string>;
  }
>()("app/Greeter") {}

export const GreeterLive = Layer.succeed(Greeter, {
  greet: (name) => Effect.succeed(`Hello, ${name}!`),
});

export const ConfigurableGreeterLive = Layer.effect(
  Greeter,
  Effect.gen(function* () {
    const prefix = yield* Config.String("GREETING_PREFIX");
    return {
      greet: (name) => Effect.succeed(`${prefix}, ${name}!`),
    };
  }),
);

export const main = Effect.gen(function* () {
  const message = yield* (yield* Greeter).greet("Ada");
  yield* Console.log(message);
  return message;
}).pipe(Effect.provide(GreeterLive));
```

Rules:

- `service Name = { ... }` uses `app/Name` as the tag.
- `service Name "custom/tag" = { ... }` sets an explicit tag.
- Member function types use `=>` (which compiles to TypeScript `=>`).
- Service names are UpperCamel.
- Duplicate service tags across a project are a `funkscript check` error.
- Services are the only dependency-injection mechanism. There are no globals,
  module-level singletons, or service locators.
- `Service { ... }` lowers to `Layer.succeed(Service, implementation)` and gives method parameters
  their types from the service declaration.
- `Service { effect { ... } }` lowers to `Layer.effect(Service, build)`. The effect's final `=>`
  supplies the implementation record. Resources acquired in this block are released when the
  layer's scope closes. The same forms work with imported service keys.
- **Prefer the service-layer sugar over manual `Layer.effect(Service, effect { ... })`.**
  It is the canonical source form and lets the compiler type every method from the service
  declaration instead of relying on a hand-written implementation record.
- Both forms return ordinary Effect layers for `provide`, `Layer.merge`, and other layer combinators.
  Pipe them with `|> provide(DependencyLive)` instead of calling `Layer.provide(self, dep)`.
- Direct service calls (`message <- Greeter.greet("Ada")`) automatically desugar to resolving the
  service tag from context (`(yield* Greeter).greet("Ada")`), tracking `Greeter` in the `R` channel.
- `yield* Greeter` (written `greeter <- Greeter`) accesses the full service instance when an explicit
  binding is preferred.

### 10.1 External package interop: services with `js` operator

When interacting with external third-party packages or SDKs (such as Redis, Stripe, AWS SDK, or custom npm libraries), declare a domain interface with `service <Name>` and implement it using a `Layer` whose methods lift foreign calls into Effects using the `js` interop operator (or `Effect.tryPromise`).

Static imports retain their TypeScript declarations. Calls to imported functions, including
overloaded and variadic functions, are checked by TypeScript; FunkScript does not add its own
arity or overload inference. An imported `any` remains TypeScript `any`, so it can bypass
static checks; wrap such APIs in a typed adapter or explicitly decode untrusted values at
the boundary. Importing a type or passing a value to a typed function does not validate it
at runtime. `Unknown` cannot be spread into JSX as a known props object without narrowing
or explicit decoding.

For immutable prop forwarding, an ordinary TypeScript helper can remove keys while retaining
the remaining types. The `omit` helper exported from `funkscript/record` uses a
distributive `Omit` to preserve discriminated unions and copies enumerable own properties
without mutating the input. TypeScript object types are open: omitting a known key does not
close an index signature or guarantee that no other keys exist.

#### Declaring the domain service contract

```funkscript
export error StripeError = { message: String }

export service StripeClient = {
  createCustomer: (email: String) => Effect<Customer, StripeError>
  deleteCustomer: (id: String) => Effect<DeletedCustomer, StripeError>
}
```

#### Implementing the Layer with `js` interop

```funkscript
import { Config, Effect, Layer, Redacted } from "effect"
import Stripe from "stripe"

export StripeClientLive = Layer.effect(
  StripeClient,
  effect {
    apiKey <- Config.redacted("STRIPE_SECRET_KEY")
    stripe = Stripe(Redacted.value(apiKey))
    => {
      createCustomer: (email) =>
        js stripe.customers.create({ email })
        |> Effect.mapError((e) => StripeError({ message: e.message })),
      deleteCustomer: (id) =>
        js stripe.customers.del(id)
        |> Effect.mapError((e) => StripeError({ message: e.message }))
    }
  }
)
```

Because `js` safely catches all Promise rejections and lifts them into `JsInteropError`, the compiler strictly requires mapping or handling errors before matching the service's declared error channel `StripeError`.

---

## 11. Modules

```funkscript
import { Effect, Console } from "effect"
import { UserRepo } from "./services/user-repo.fun"
import type { Lookup } from "./types.fun"
import "./app.css"
import React, { useState } from "react"
import * as ReactDOM from "react-dom/client"
import { default as stylesheet } from "./app.css?url"

export { Circle, Rect, Shape } from "./shapes.fun"
export greet = (name: String) => "Hello, {name}!"
```

Import local FunkScript modules by their source paths (`.fun` / `.funx`).
The compiler emits `.js` specifiers in the generated TypeScript so the result
runs as ordinary ESM; existing `.js` specifiers are also accepted when
matching TypeScript tooling or bundlers. Use `.fun`/`.funx` in source examples
so readers can tell at a glance which imports are FunkScript modules:

```funkscript
import { Effect } from "effect"
import { Database } from "./database.fun"
import { User, UserBody } from "./payloads.fun"

export save = (body: UserBody) =>
  effect {
    database <- Database
    _ <- database.insert(body.user)
    => User(body.user)
  }
```

Schemas derived from TypeScript interfaces (`Name = fromTs(Type)`)
work alongside `.fun` imports. Keeping raw boundary schemas in their own
module (for example `payloads.fun` with only a local `ts { ... }` block) is a
clean way to separate transport shapes from domain logic.

Rules:

- ES module syntax only. No `require`, `module.exports`, or dynamic `import()`.
- By default, the compiler rewrites relative `.fun`, `.funx`, `.ts` and `.tsx`
  imports and re-exports to `.js`. Bundler plugins preserve source paths
  so the bundler can resolve them.
- Top-level declarations are private unless prefixed with `export`.
  Each module may also have one `export default expression`.
- Use `export { Name } from "./other.fun"` to re-export a name. To export a
  local declaration, put `export` on the declaration itself.
- Static imports support side-effect-only, default, namespace, named, and combined default
  plus named or namespace forms. Named specifiers may use `default as name` and `type`.
  Type-only imports can use a default, namespace, or named clause; a type-only default
  cannot be combined with another clause.
- Module specifiers must be non-interpolated strings. Side-effect imports execute in source
  order and are not interchangeable with type-only imports.
- Import order is preserved. The formatter never reorders imports.

Exportable declarations:

```funkscript
export name = ...
export schema User = ...
export schema Shape = | Circle(radius: Number) | Rect(width: Number, height: Number)
export error NotFound = { id: String }
export service Greeter = { greet: (name: String) => Effect<String> }
export { Name } from "./other.fun"
export default name
```

---

## 12. Types and Schema integration

Type annotations are TypeScript enhanced with Effect `Schema` integration. Annotations on
bindings and parameters are optional.

```funkscript
count: Number = 0
user: User = { id: "1", name: "Ada" }
lookup: (id: String) => Effect<User, NotFound> = ...
```

### 12.1 Blessed Effect type aliases

Usable anywhere a type is accepted (the compiler auto-injects the corresponding `effect`
type import when needed):

| FunkScript        | TypeScript                |
| ----------------- | ------------------------- |
| `Effect<A, E, R>` | `Effect.Effect<A, E, R>`  |
| `Option<A>`       | `Option.Option<A>`        |
| `Result<A, E>`    | `Result.Result<A, E>`     |
| `Layer<A, E, R>`  | `Layer.Layer<A, E, R>`    |
| `Stream<A, E, R>` | `Stream.Stream<A, E, R>`  |
| `Array<A>`        | `ReadonlyArray<A>`        |
| `Queue<A>`        | `Queue.Queue<A>`          |
| `Fiber<A, E>`     | `Fiber.Fiber<A, E>`       |
| `Deferred<A, E>`  | `Deferred.Deferred<A, E>` |
| `PubSub<A>`       | `PubSub.PubSub<A>`        |
| `Ref<A>`          | `Ref.Ref<A>`              |
| `Scope`           | `Scope.Scope`             |

### 12.2 Enforcing Effect TS data types by default

FunkScript replaces JavaScript's fragile primitives (`number`, `Date`, mutable collections)
with typed Effect primitives by default:

| FunkScript type               | Under the hood                            | What it guarantees                                         |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------------------- |
| `Int`                         | `Schema.Int`                              | Integer value; rejects floats like `1.5`                   |
| `Float`                       | `Schema.Finite`                           | Rejects `NaN`, `Infinity`, `-Infinity`                     |
| `Decimal`                     | `Schema.BigDecimal`                       | Exact arbitrary-precision decimal (no float rounding bugs) |
| `BigInt`                      | `Schema.BigIntFromSelf`                   | 64-bit+ integers                                           |
| `NonEmptyString`, `Trimmed`   | `Schema.NonEmptyString`, `Schema.Trimmed` | Validates non-empty text, trims whitespace                 |
| `UUID`, `ULID`                | `Schema.UUID`, `Schema.ULID`              | Standard validated identifiers                             |
| `DateTimeUtc`, `Duration`     | `Schema.DateTimeUtc`, `Schema.Duration`   | Replaces `Date`; testable with `TestClock`                 |
| `ReadonlyArray<T>`            | `effect/Array`                            | Immutable array; no `.push()` or in-place mutation         |
| `HashMap<K, V>`, `HashSet<T>` | `effect/HashMap`, `effect/HashSet`        | Structural equality; replaces mutable `Map`/`Set`          |

`Number` is supported; use `Int`, `Float`, or `Decimal` when stronger domain constraints are required.
Any numeric or date type can be refined with `|> Schema.*` (`Int |> Schema.check(Schema.isBetween({ minimum: 1, maximum: 100 }))`).

### 12.3 Static guarantees and runtime boundaries

Inside FunkScript, the compiler checks the emitted TypeScript before execution or
build output. Passing a `Number` to a function that requires `String` is a static
error; the command exits non-zero with a source-mapped diagnostic. `--no-check`
explicitly skips this static gate for prototyping; it does not disable runtime
schema validation. See [tooling.md](https://github.com/de-angelov/FunkScript/blob/main/docs/tooling.md).

Type annotations alone cannot validate values supplied by JavaScript, HTTP JSON,
CLI arguments, environment variables, database rows, or file I/O. Treat those
values as `Unknown` and decode them before they enter domain logic:

```funkscript
schema User = {
  name: String
  age: Number
}

greet = (user: User) => "Hello, {user.name}!"

loadGreeting = (raw: Unknown) =>
  effect {
    user <- raw |> decode(User)
    => greet(user)
  }
```

The pipeline stage `payload |> decode(TargetSchema)` auto-resolves against
`Schema.decodeUnknownEffect(TargetSchema)` to parse and decode untrusted dictionaries
(e.g., webhook metadata, query params, JSON payloads) into typed FunkScript schemas.
It returns an Effect whose error channel contains `SchemaError`.
`Schema.decodeUnknownEffect(User)` also remains callable explicitly. `Schema.decodeUnknownResult(User)` returns a `Result` for explicit
success/failure handling. `Schema.decodeUnknownSync(User)` validates synchronously
and throws on invalid input; use it at synchronous boundaries, or catch that
exception with `Effect.try` when entering an Effect program. For JSON text, use `decodeJson(User)` to parse and validate in one step.

`export js` exposes a function to JavaScript and is a runtime validation boundary:
its generated wrapper validates annotated parameters before running the body.
Primitive parameters receive runtime type checks; schema-backed parameters use
their schema validator. An invalid foreign argument fails at that boundary.
Complex `ts` aliases have no runtime validator merely because they have a static
type; provide a boundary schema and decode those values explicitly (or use
`Name = fromTs(Type)` (§8.4) to derive runtime schemas from imported TypeScript types).

```funkscript
export js greet = (name: String) =>
  effect {
    => "Hello, {name}!"
  }
```

A parameter annotated as `user: User` has already been decoded when the body
starts. The compiler rejects a direct second decode such as `user |> decode(User)`.
Use the decoded value directly, or accept `raw: Unknown` and decode in the body
to handle failures in the Effect.

Keep the runtime validator and static type derived from the
same schema. Use `Option<T>` for absence, and `ts { ... }` for complex TypeScript
types; a type escape hatch does not replace boundary decoding. Neither a cast
nor `Unknown` itself proves that an external value satisfies a schema.

An `export js` function returns a Promise that resolves with the Effect's success
value and rejects if argument validation or the Effect fails. An `Option` success value remains an Effect
`Option` object; convert it explicitly if JavaScript callers need a nullish value.

### 12.3.1 Pit of Success guardrails and architectural boundaries

`funkscript check` enforces architectural boundaries to eliminate non-determinism, goroutine leaks, and ambient state coupling at compile time:

| Diagnostic Code            | Category | Enforced Rule                                                                                                                                                     | Safe Replacement                                                                                                                                                                                      |
| -------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FS_HIDDEN_INPUT`          | Error    | Non-deterministic global APIs (`Date.now()`, `Date()`, `Math.random()`, `performance.now()`, `crypto.randomUUID()`, `crypto.getRandomValues()`) are quarantined.  | Effect `Clock` (`Clock.currentTimeMillis`), `DateTime.now`, or `Random` (`Random.nextIntBetween`). Makes logic deterministic and testable with `TestClock`.                                           |
| `FS_EFFECT_RUN`            | Error    | Effect runners (`Effect.runPromise`, `Effect.runSync`, `Effect.runFork`, `Runtime.run*`, `NodeRuntime.runMain`, etc.) are forbidden outside entry modules.        | Return the composed `Effect` and execute it once at the application boundary (`main.fun`, `main.funx`, or modules exporting `main`).                                                                  |
| `FS_ENV_GLOBAL`            | Error    | Ambient environment variables (`process.env`, `Deno.env`, `Bun.env`) are forbidden outside entry modules.                                                         | Declare configuration using Effect's `Config` service (e.g. `Config.string("PORT")`) or pass configuration as explicit parameters.                                                                    |
| `FS_DETACHED_FIBER`        | Error    | `Effect.forkDetach` is forbidden outside entry modules because detached fibers outlive their caller with no owner.                                                | Use `Effect.forkScoped` (tied to an enclosing `Scope`) or `Effect.forkChild` (tied to parent fiber). Long-lived background tasks belong in a `Layer` (`Layer.effectDiscard(Effect.forkScoped(...))`). |
| `FS_UNBOUNDED_CONCURRENCY` | Warning  | `{ concurrency: "unbounded" }` is flagged to prevent resource exhaustion (socket, descriptor, or memory starvation under burst load).                             | Specify an explicit concurrency limit (e.g. `{ concurrency: 10 }`).                                                                                                                                   |
| `FS_THROW`                 | Error    | Raw `throw` statements and throwing methods (`Option.getOrThrow`, `Result.getOrThrow`, `JSON.parse`, `Error(...)`) are forbidden.                                 | Model failures with Effect typed errors (`Effect.fail`, `error Name = { ... }`), handle absence with `Option.getOrElse`/`match`, or decode JSON with `decodeJson`.                                    |
| `FS_NATIVE_API`            | Error    | Unmanaged native JS/Node APIs (`fetch`, `setTimeout`, `setInterval`, `console.log` in library code, `Promise.resolve`, etc.) are forbidden.                       | Use Effect ecosystem equivalents (`@effect/platform` `HttpClient`, `Effect.sleep`, `Schedule.spaced`, `Console.log`, `Effect.promise`) or isolate foreign calls with `js ...`.                        |
| `FS_INPLACE_MUTATION`      | Error    | In-place mutating array methods (`.push()`, `.pop()`, `.shift()`, `.unshift()`, `.splice()`, `.sort()`, `.reverse()`) are quarantined outside draft proxy blocks. | Use immutable functional alternatives (`Array.append`, `Array.remove`, `Array.modify`) or isolate mutable recipes inside `mut (draft) => { ... }`.                                                    |
| `FS_NON_EXHAUSTIVE_MATCH`  | Error    | Pattern match on schemas, variants, or tagged unions fails to handle all cases without a wildcard fallback.                                                       | Add an explicit pattern arm for the missing variant (e.g. `\| Overnight => ...`) or add a wildcard fallback `\| _ => ...`.                                                                            |
| `FS_UNHANDLED_ERROR`       | Error    | An Effect's typed error channel does not match the expected failure type (for example, a function declared as `Effect<A, Never, R>` whose body can fail).         | Handle the failing error with `Effect.catchTag`/`Effect.catch`, or update the declared error type to include it.                                                                                      |
| `FS_NESTED_EFFECT`         | Error    | Returning an `Effect` value from inside an `effect` block creates a nested `Effect<Effect<...>>`.                                                                 | Bind the effect using `<-` before returning it (`res <- myEffect; => res`). Prevents accidentally returning unexecuted effects.                                                                       |
| `FS_REF_RACE`              | Error    | Consecutive `Ref.get` and `Ref.set` on the same `Ref` identifier within an effect block creates race conditions under concurrency.                                | Use atomic transition combinators: `Ref.update(ref, fn)` or `Ref.modify(ref, fn)`.                                                                                                                    |
| `FS_MANUAL_SEMAPHORE`      | Error    | Calling `.take()` or `.release()` directly on semaphores leaks permits if the fiber is interrupted.                                                               | Use `semaphore.withPermits(n)(effect)` to guarantee permit acquisition and release.                                                                                                                   |
| `FS_UNBOUNDED_QUEUE`       | Warning  | Calling `Queue.unbounded()` or bare `Queue.make()` creates queues with infinite capacity that exhaust memory under backpressure.                                  | Prefer bounded queues (`Queue.bounded(capacity)`) or dropping/sliding strategies (`Queue.dropping(capacity)` / `Queue.sliding(capacity)`).                                                            |

#### Escape hatches

When interacting with third-party JavaScript libraries that require `Date`, raw `process.env`, or detached promises, isolate the foreign interop inside an explicit `ts { ... }` block. Raw TypeScript blocks bypass these static AST guardrails and remain visible in code review.

### 12.3.2 Standard Library Prelude & JSON Codec Helpers

To maintain idiomatic Effect code without boilerplates, common Effect modules (`Effect`, `Option`, `Result`, `Duration`, `Clock`, `Console`, `Random`, `Config`, `Schedule`, `Queue`, `Ref`, `Fiber`, `Layer`, `HashMap`, `HashSet`, `Stream`, `Chunk`) are ambiently available in FunkScript files without manual `import { ... } from "effect"` declarations. The compiler automatically tracks referenced Effect modules and generates optimal TypeScript header imports.

In type positions, types such as `Option<T>`, `Result<A, E>`, `Duration`, `Config<T>`, `Queue<T>`, `Ref<T>`, `Fiber<E, A>`, and `HashMap<K, V>` automatically resolve to their canonical Effect types (`Option.Option<T>`, `Duration.Duration`, etc.).

#### Decoding unknown values

Use `decode(User)` in a pipeline to get an Effect. Use `decodeSync(User)` when
the schema is synchronous and the caller can handle thrown errors.

```funkscript
export schema User = { name: String }
export read = (raw: Unknown) => raw |> decode(User)
export readSync = (raw: Unknown) => raw |> decodeSync(User)
export readDirect = (raw: Unknown) => decodeSync(User, raw)
export parseUser = decodeSync(User)
```

These functions accept an already parsed value. For JSON text, use the JSON codecs below.

#### Ambient JSON Codecs (`decodeJson` / `encodeJson`)

FunkScript provides first-class JSON codec helpers that lower directly to Effect's `Schema.fromJsonString`:

```funkscript
export schema User = {
  id: Number
  name: String
}

// 1. Pipeline style (Effect returning):
export parseUser = (rawJson: String) =>
  rawJson |> decodeJson(User)

// 2. Direct call style:
export userEff = decodeJson(User, rawJson)

// 3. Schema companion member style:
export userFromMember = rawJson |> User.decodeJson

// 4. Synchronous parsing:
export syncUser = rawJson |> decodeJsonSync(User)

// 5. Encoding to JSON string:
export userJson = user |> encodeJson(User)
export syncJson = user |> encodeJsonSync(User)
```

Member syntax such as `User.decodeJson` applies when the compiler recognizes
`User` as a schema. Ordinary objects can define their own `decodeJson`,
`encodeJson`, `decodeJsonSync` and `encodeJsonSync` methods. If a schema's type
is unknown at the call site, use the explicit helper form `decodeJson(User)`.

In `effect { ... }` blocks:

```funkscript
user <- rawJson |> decodeJson(User)
jsonText <- user |> encodeJson(User)
```

### 12.4 Typed holes (`???`)

`???` (optionally followed by a label string: `??? "handle discount"`) is a type-driven
development placeholder that can appear in any expression position:

```funkscript
export checkout = (user: User, cart: Cart) =>
  effect {
    total = calculateTotal(cart)
    => ??? "charge payment provider"
  }
```

Run `funkscript query src/checkout.fun` to locate holes and inspect each
label and expected type when TypeScript can infer it.

By default, `funkscript check` and `funkscript build` reject unfinished holes.
While sketching, set `rules.allowHoles` in `funkscript.config.fun` to `true`
or a list of project paths. If execution reaches a hole, the generated
expression throws an error such as `Typed hole reached: charge payment provider`.
Its inferred type is `never`.

---

## 13. High-Performance WebAssembly Kernels (AssemblyScript)

Top-level `as { ... }` blocks embed high-performance WebAssembly routines written in [AssemblyScript](https://www.assemblyscript.org/). Functions exported from an `as` block are automatically compiled to WebAssembly at FunkScript compile time and exposed locally as typed TypeScript functions.

```funkscript
as {
export function square(value: f64): f64 {
    return value * value;
  }

  export function addVectors(a: Float64Array, b: Float64Array, out: Float64Array): void {
    for (let i = 0; i < a.length; ++i) {
      out[i] = a[i] + b[i];
    }
  }
}

export calculate = (x: Number) => square(x)
```

### Supported Data Types

1. **Primitives:** `i32`, `u32`, `i64`, `u64`, `f32`, `f64`, `boolean`, and `string`.
2. **Typed Arrays:** `Float64Array`, `Float32Array`, `Int32Array`, `Uint32Array`, `Int16Array`, `Uint16Array`, `Int8Array`, `Uint8Array`.
3. **Structs & Classes:** Classes with primitive, string, boolean, array, and nested class fields are automatically read across the Wasm memory boundary.
4. **Tuples:** Native multi-value return types `[f64, f64]` or `[i32, string]` desugar into synthetic classes and return structured objects `{ _0, _1 }` in TypeScript.
5. **128-bit SIMD:** 128-bit SIMD vector intrinsics (`v128`, `f64x2`, `f32x4`, `i32x4`, `v128.load`, `v128.store`) are enabled by default for maximum vector math throughput.

### Dual Invocation Modes

Every exported Wasm kernel function provides both direct and Effect-wrapped execution:

- **Direct synchronous call:** `square(12)` calls Wasm synchronously with minimal overhead.
- **Effect call:** `square.effect(12)` runs the kernel wrapped in an Effect, checking input types and providing typed error reporting (`WasmInputError`, `WasmTrapError`, `WasmInitializationError`).

### Zero-Copy Chaining (`.raw` and `WasmHandle`)

For high-throughput pipelines, repeatedly converting buffers between JS and Wasm incurs allocation and copying overhead. The `.raw(...)` method executes synchronously with zero heap resets, accepting either JS TypedArrays or existing `WasmHandle` pointers:

```funkscript
as {
  export function step1(data: Float64Array): Float64Array { ... }
  export function step2(data: Float64Array): Float64Array { ... }
}

export pipeline = (input: Float64Array) =>
  // Chaining .raw keeps memory inside the Wasm linear heap without copying
  h1 = step1.raw(input)
  h2 = step2.raw(h1)
  result = h2.read()
  step1.reset() // manual heap reset after the chain completes
  result
```

### Managed Scope Lifecycle (`.scoped`)

To guarantee zero memory leaks and deterministic heap cleanup when working with Effect workflows, kernels provide a `.scoped(...)` companion:

```funkscript
import { Effect, Scope } from "effect"

as { export function processData(data: Float64Array): Float64Array { ... } }

export runTask = (input: Float64Array) =>
  Effect.scoped(effect {
    handle <- processData.scoped(input)
    result = handle.read()
    => result
  })
```

Upon exiting the `Scope` (whether by success, failure, or fiber interruption), the Wasm linear heap is automatically and deterministically reset.

---

## 14. Formatting

Set `indentSize`, `lineWidth`, and `pipelineStyle` under `format` in
`funkscript.config.fun`. The CLI, language server, and Prettier plugin use the
nearest config above the source file. See [formatter preferences](../../guides/tooling/#formatter).

- Two spaces per indentation level by default.
- No semicolons.
- One statement per line.
- One pipeline stage per line when there are three or more stages.
- Match arms aligned under `match` (or inline when a subjectless `match` has two short
  arms: `match | a => x | _ => y`).
- Blank line between top-level declarations.
- Imports preserved in source order.
- Trailing commas in multiline records/arrays.
- The formatter preserves string values and escapes literal opening braces in
  double-quoted strings.

`funkscript fmt` writes; `funkscript fmt --check` verifies in CI.

---

## 15. Complete example

```funkscript
// A small program using `schema`, tagged unions, `mut` copy-on-write, and effects.

import { Array, Console, Effect, Schema } from "effect"

export schema User = {
  id: NonEmptyString
  name: String |> Schema.check(Schema.isTrimmed()) |> Schema.check(Schema.isMinLength(1))
  active: Boolean
  logins: NonNegativeInt
}

export schema Role =
  | Admin
  | Member(since: String)

export error NotFound = { id: String }

export findUser = (users: Array<User>, id: String) =>
  users
  |> findFirst((u) => u.id #= id)
  |> Effect.fromOption(() => NotFound({ id }))

export recordLogin = (user: User) =>
  mut draft = user
  draft.logins = draft.logins + 1
  draft.active = true
  => draft

export label = (role: Role) =>
  match role
    | Admin => "admin"
    | Member(since) => "member since {since}"

export main =
  effect {
    rawUser <- Schema.decodeUnknownEffect(User)({
      id: "1"
      name: "Ada"
      active: false
      logins: 0
    })
    user = recordLogin(rawUser)
    _ <- Console.log("{user.name} ({user.logins}): {label(Admin)}")
    => user.name
  }
```

This example is deliberately ordinary: no macros, no hidden runtime, no FunkScript-specific
collections. It is Effect + ts-pattern + Mutative code with a calmer notation.

---

## Appendix A. Grammar sketch

This is a working EBNF, not a final parser specification. `INDENT` and `DEDENT` are
produced by the lexer. Types are parsed as balanced TypeScript token sequences with
optional `|> Schema.*` refinement stages.

```text
program        = { statement } EOF ;

statement      = importDecl
               | exportDecl
               | schemaDecl
               | errorDecl
               | serviceDecl
               | binding
               | mutBinding
               | assignStmt
               | "=>" expression
               | "when" expression ( "=>" expression | block | bracedBlock )
               | expression ;

exportDecl     = "export" ( "default" expression | schemaDecl | errorDecl | serviceDecl | binding | reExport ) ;
reExport       = "{" identList "}" "from" string ;

binding        = pattern [ ":" type ] "=" expression ;
mutBinding     = "mut" identifier [ ":" type ] "=" expression ;
assignStmt     = assignable "=" expression ;
assignable     = identifier { "." identifier | "[" expression "]" } ;

expression     = pipeline ;
pipeline       = logicalOr { ( "|>" | "|>>" ) ( pipeMatch | mutStage | "catch" | "try" | logicalOr ) } ;
pipeMatch      = "match" INDENT { matchArm } DEDENT ;
mutStage       = "mut" "(" identifier ")" "=>" ( expression | block ) ;
logicalOr      = logicalAnd { "or" logicalAnd } ;
logicalAnd     = equality { "and" equality } ;
equality       = comparison { ( "#=" | "#!" | "@=" | "@!" ) comparison } ;
comparison     = additive { ( "<" | "<=" | ">" | ">=" ) additive } ;
additive       = multiplicative { ( "+" | "-" ) multiplicative } ;
multiplicative = exponent { ( "*" | "/" | "%" ) exponent } ;
exponent       = unary [ "**" exponent ] ;
unary          = ( "not" | "-" ) unary | postfix ;
postfix        = primary { call | member | index } ;
call           = "(" [ callArg { "," callArg } ] ")" ;
callArg        = "_" | "..." expression | expression ;

primary        = literal
               | identifier
               | "(" expression ")"
               | record
               | array
               | matchExpr
               | effectExpr
               | parExpr
               | holeExpr
               | function
               | tsEscape
               | jsEscape
               | templateLiteral
               | string ;

record         = "{" [ recordEntry { ( "," | NEWLINE ) recordEntry } ] "}" ;
recordEntry    = "..." expression
               | dotPath ":" expression
               | string ":" expression
               | identifier ;
dotPath        = identifier { "." identifier } ;

holeExpr       = "???" [ string ] ;

function       = [ "<" typeParams ">" ] params [ ":" type ] "=>" ( expression | block ) ;
params         = "(" [ param { "," param } ] ")" ;
bracedBlock    = "{" { statement } "}" ;
param          = [ "..." ] ( identifier | recordPattern | arrayPattern ) [ ":" type ] [ "=" expression ] ;

matchExpr      = "match" expression INDENT { matchArm } DEDENT
               | "match" INDENT { condArm } DEDENT
               | "match" condArm { condArm } ;
matchArm       = "|" orPattern [ "when" expression ] "=>" ( expression | block ) ;
condArm        = "|" ( "_" | expression ) "=>" ( expression | block ) ;
orPattern      = pattern { "|" pattern } ;

effectExpr     = "effect" [ "(" "unscoped" ")" ] "{" { effectStatement } "=>" expression "}" ;
parExpr        = "par" "{" { effectStatement } [ "=>" expression ] "}" ;
tsEscape       = "ts" "{" (* raw TypeScript *) "}" ;
jsEscape       = "js" "{" (* raw JS/Promise expression *) "}" ;
effectStatement = binding
                | mutBinding
                | assignStmt
                | effectBind
                | matchExpr
                | expression ;
effectBind     = pattern "<-" expression ;

serviceDecl    = "service" UpperIdent [ string ] INDENT { serviceMember } DEDENT ;
serviceMember  = identifier ":" type ;


errorDecl      = "error" UpperIdent [ "(" [ field { "," field } ] ")" ] ;
schemaDecl     = [ "ts" ] "schema" UpperIdent [ "<" typeParams ">" ] "=" ( variantBlock | importedTsSchema | typeExpr ) ;
importedTsSchema = "from" "ts" "<" typeParams ">" ;
variantBlock   = INDENT variant { variant } DEDENT
               | variant { variant } ;
variant        = "|" UpperIdent [ "(" field { "," field } ")" ] ;
field          = identifier ":" typeExpr ;
typeExpr       = ( typeRecord | rawType ) { "|>" schemaStage } ;
typeRecord     = "{" [ typeField { ( "," | NEWLINE ) typeField } ] "}" ;
typeField      = identifier ":" typeExpr [ "=" expression ] ;

pattern        = "_"
               | literal
               | LowerIdent
               | UpperIdent [ "(" [ pattern { "," pattern } ] ")" ]
               | recordPattern
               | arrayPattern ;

recordPattern  = "{" [ fieldPattern { "," fieldPattern } ] "}" ;
fieldPattern   = ( identifier | string ) ":" pattern | identifier ;

arrayPattern   = "[" [ ( pattern { "," pattern } [ "," "..." identifier ] ) | "..." identifier ] "]" ;

block          = INDENT { statement } DEDENT ;
```

### Known parser edge cases

1. **Function vs. group.** A leading `(` (or `<` for type parameters followed by `(`) is
   scanned ahead to see whether its closing `)` is followed by `: type =>` or `=>`.
   `(a, b) => ...` is a function; `(a + b)` is a group.
2. **Division.** A slash following a value means division. See [Regular expressions](#17-regular-expressions).
3. **`|` in schemas vs. arms.** Tagged-union `schema` variants (`| Variant(...)`) are parsed
   in schema context; `match` arms (and `| A | B =>` or-patterns) are parsed in
   expression/pattern context.
4. **No `>>` operator.** Neither bitwise shift nor point-free `>>` composition is in V1;
   use `(x) => x |> f |> g` (which preserves TypeScript contextual type inference) or
   `flow(f, g)`.
5. **`_` in patterns vs. pipeline calls.** In patterns and `_ <-`, `_` is a wildcard /
   discard marker. In expressions, `_` is allowed only as a direct call argument of a
   pipeline stage (`value |> f(a, _)`); nested or standalone `_` in expressions is
   rejected.
6. **No TypeScript `as` casting (Option C).** TypeScript `as const`, `as Type`, and `as any`
   casts are not supported. Literal narrowing, fixed tuples, and branded types use schema
   constructors (`Pair([1, "ok"])`, `UUID("1")`) or `Schema.decodeUnknownEffect`. (`as` is only
   used for AssemblyScript `as { ... }` kernel blocks and `import { a as b }` aliases.)
7. **Raw TS/JS fences.** `ts { ... }`, `js { ... }`, and `as { ... }` blocks are scanned as
   brace-balanced raw source fences.
8. **Schema declarations and refinement pipelines.** A `schema` right-hand side ends at a
   newline that is not inside balanced `()`, `[]`, `{}`, or `<>` and is not continued by a
   leading `|>` or `|`, or at a dedent.
9. **Effect block statements.** A non-final bare expression is a parse error (see
   §9.3). This is intentional.
10. **Zero-argument and single-argument functions.** Write `() =>` or `(x) =>`;
    parameter lists are parenthesized.
11. **Nullary constructors.** `Red()` is rejected for a tagged-union `schema` variant; write
    `Red`. Declare an empty error with `error Boom = {}` and construct it with
    `Boom({})`.
12. **Banned words and symbols.** `let`, `var`, `const`, `class`, `null`, `undefined`,
    `return`, `data`, `type`, `fn`, `extern`, `;`, `++`, `--`, `:=`, `&&`, `||`, `!`,
    `==`, `!=`, `===`, `!==`, and `??` produce targeted lexer diagnostics with the
    Effect-first replacement.
13. **Dedent before leading pipeline.** On a newline with decreased indentation, the lexer
    emits all pending `DEDENT` tokens before suppressing `NEWLINE` for a leading `|>` or `.`.

---

## Appendix B. Syntax decisions made during review

These are the choices that came out of checking the surface for ambiguity:

| Decision                                                                      | Why                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unified `schema` = Effect `Schema` + Tagged Unions (`\| Variant`) + TS `type` | Naming the keyword `schema` (instead of `type` or `data`) makes it explicit that declarations compile to runtime Effect `Schema` validators + `Data.TaggedEnum` + static TypeScript types.                                                                          |
| Schema refinements, optional keys, and defaults                               | Refinements constrain values. `field: T \|> optionalKey` allows an omitted key on a named record schema, `Option<T>` models absence, and `field: T = default` fills in a value during decoding.                                                                     |
| `{ ...x, a.b: 1 }` and `mut` for immutable updates (no `with`)                | Shallow spreads emit `{ ...x, k: v }`, while nested dot-paths (`a.b: 1`) and `mut draft = x` / `\|> mut (d) => ...` lower to Mutative's `create(...)` with fast structural sharing on plain `Schema`/`ts-pattern` objects.                                          |
| Local `mut` + `=` with copy-on-write                                          | `mut` marks local mutable bindings and `\|> mut (d) =>` drafts explicitly up front; reassignment uses normal `=` (no extra `:=` operator) and path updates on a `mut` binding lower to `create(...)`.                                                               |
| `\|> f(a, _)` pipeline argument placeholder                                   | Lets uncurried multi-argument functions participate in pipelines without throwaway lambdas, while banning nested `_` (`_.x`, `f(g(_))`) to prevent scope ambiguity.                                                                                                 |
| Type-directed pipeline resolution                                             | Bare functions in pipelines (`\|> filter(...) \|> sort`) auto-resolve against the left-hand type's companion module (`Array`, `Option`, `Effect`) via `tsc`, eliminating visual repetition while emitting standard `pipe(xs, Array.filter, Array.sort)`.            |
| `\|> match` and `\| A \| B =>` or-patterns                                    | Eliminates dummy scrutinee names at the end of pipelines and maps multi-pattern arms directly to `ts-pattern`'s `.with(p1, p2, handler)`.                                                                                                                           |
| No dedicated `layer` keyword                                                  | `Svc { ... }` and `Svc { effect { ... } }` use ordinary Effect layers for service construction.                                                                                                                                                                     |
| No `>>` point-free composition operator                                       | Point-free `flow(f, g)` degrades TypeScript generic type inference; `(x) => x \|> f \|> g` is explicit and preserves contextual inference.                                                                                                                          |
| No `return` keyword                                                           | Function and effect blocks return with `=> value`; expression-bodied functions and match arms produce their expression.                                                                                                                                             |
| No `undefined` expression literal                                             | Alongside `null`, `undefined` is banned in expressions; use `Option` (`Option.none()`, `Option.fromNullishOr`, `Option.getOrUndefined`) or `Effect.void`.                                                                                                           |
| Typed holes (`???`)                                                           | `query` reports the expected type when available. `check` and `build` reject unfinished holes by default.                                                                                                                                                           |
| Constructor-header cache for `match`                                          | Resolves tagged-union `schema` and `error` positional field names across `.fun` files so generated TypeScript keeps readable named destructuring without `_0`, `_1` tuple pollution.                                                                                |
| `=>` in both terms and types                                                  | One arrow in the entire language (`(a: A) => B` for both lambdas and function types, compiling to `=>` in TypeScript); the same arrow is used throughout.                                                                                                           |
| No TypeScript `as` casts (Option C)                                           | TypeScript `as T` / `as any` / `as const` assertions are not supported (`as` is only for `as { ... }` AssemblyScript kernels and import aliases); `UUID("1")` / `Pair([1, "ok"])` use schema constructors, so brands cannot be forged and narrowing is non-magical. |
| `Clock` / `DateTime` / `Random` instead of `Date.now` / `Math.random`         | Time and randomness are services, so tests control them with `TestClock` and seeded `Random`.                                                                                                                                                                       |
| `Config` instead of `process.env`                                             | Configuration is typed, `Schema`-validated, `Redacted` for secrets, and overridable via `ConfigProvider` in tests.                                                                                                                                                  |
| `run*` only in `entry` modules                                                | Library code describes effects; `export main` is run once with `runMain`, and every Promise boundary is listed in `funkscript.config.fun`.                                                                                                                          |
| No `go` / `chan` / `select` syntax                                            | Effect fibers, `Queue`, and `Effect.race` already are goroutines, channels, and select — structured, interruptible, and typed. `forkScoped` is the default fork; `forkDetach` and unbounded concurrency are flagged.                                                |
| `and`/`or`/`not` only                                                         | One boolean spelling; symbols are rejected, not normalized.                                                                                                                                                                                                         |
| `match` for branching and `when` for conditional execution                    | `match x` checks structural patterns. Subjectless `match` checks boolean conditions. `when` guards an arm, a block of statements or an enabled early return.                                                                                                        |
| No bitwise operators                                                          | `\|` already has a language meaning; bitwise is rare and explicit via raw TS.                                                                                                                                                                                       |
| Capitalization is semantic                                                    | Pattern bindings vs. constructors need no guessing.                                                                                                                                                                                                                 |
| `_tag` reserved                                                               | The Effect/ts-pattern discriminant cannot be accidentally shadowed.                                                                                                                                                                                                 |
| No `throw` or exception-style `try`/`catch`                                   | Errors are values in Effect's `E` channel.                                                                                                                                                                                                                          |
| No `await`/`async`/`Promise`                                                  | One concurrency model: Effect. Promise is interop only.                                                                                                                                                                                                             |
| No `let`, `var`, `:=`, or unannotated reassignment                            | `=` declares an immutable binding unless preceded by `mut` or targeting a `mut` binding / `mut (d) =>` draft; `Effect.Ref` handles concurrent state.                                                                                                                |
| No loops or comprehensions                                                    | Pure iteration is Effect `Array`/`Record`; effectful iteration is `Effect.forEach`.                                                                                                                                                                                 |
| No `class`/`new`/`this`                                                       | Records, `schema` (Schema + tagged unions), and `service` cover the same ground without OOP.                                                                                                                                                                        |
| No `null`/`undefined`/`any`                                                   | `Option` and `unknown` + `Schema` are the safe representations.                                                                                                                                                                                                     |
| No `interface`/`enum`/`namespace`/`type`/`data`                               | `schema` is the one way to describe shapes, tagged unions, and schemas.                                                                                                                                                                                             |
| One function form                                                             | `=>` only; no `function`, method shorthand, or class methods.                                                                                                                                                                                                       |
| One zero-arg and single-arg form                                              | `() =>` and `(x) =>` (parameters are parenthesized).                                                                                                                                                                                                                |
| Nullary variant values, nullary error calls                                   | `Red` is a value; `Boom({})` allocates a fresh `Error` for stack traces. The compiler enforces the distinction.                                                                                                                                                     |
| Non-final bare expressions banned in `effect`                                 | Prevents silently creating an effect and never running it.                                                                                                                                                                                                          |
| Semicolons rejected                                                           | Newlines are the only statement separator.                                                                                                                                                                                                                          |
| Formatter preferences                                                         | Project config controls indentation, line width, and pipeline style.                                                                                                                                                                                                |
