---
name: funkscript
description: >-
  Author, debug, type-check, and refactor FunkScript (.fun / .funx) programs
  using the canonical Effect v4 syntax and CLI workflow (explain, fmt, check --json,
  query --json, test, run). Use whenever writing, reviewing, or fixing .fun or
  .funx code in a FunkScript project.
---

# FunkScript Authoring & Agent Loop

FunkScript (`.fun`, `.funx` for JSX) is an indentation-based language that compiles to readable TypeScript on the Effect v4 + `ts-pattern` + `Mutative` ecosystem. There is one canonical construct per job; JS/TS escape idioms are rejected by the parser or `funkscript check`.

## Agent Edit & Verification Loop

Follow this loop instead of guessing types or scraping prose logs:

1. **Look up syntax from the compiler catalogue (never guess):**
   ```sh
   funkscript explain <topic> --json   # or: funkscript explain --list --json
   ```
2. **Edit `.fun` / `.funx` files, then format:**
   ```sh
   funkscript fmt src tests
   ```
3. **Run machine-readable type & policy checks and inspect `repairHints`:**
   ```sh
   funkscript check --json --idiomatic
   ```
   - Apply deterministic `repairHints[].edits` when emitted (e.g. `_ <- expr` for bare non-final effects, missing `match` arms, `|> Effect.provide(<Service>Live)`).
4. **Inspect resolved `Effect<A, E, R>` channels, schemas, and `???` holes:**
   ```sh
   funkscript query src --json
   funkscript query src --symbol <name> --json
   funkscript query src --escapes --json   # audit ts {}, js, | _ =>, ???
   ```
5. **Run tests or entrypoints:**
   ```sh
   funkscript test
   funkscript run src/main.fun
   ```

## Railway-Oriented Programming and Pipelines

- Prefer `|>` for a linear flow of transformations. Read the stages in execution order and keep a named binding when it explains a domain concept or is used more than once. Design as data flow: start from the input shape and make each stage small and pure.
- Prefer bare companion stages when the receiver type proves them (`xs |> map(f)`, `name |> trim`). Qualify only when `funkscript check` reports ambiguity or the receiver is `Unknown`/a union (`Array.map`, `Effect.map`, `Option.map`).
- Keep one runtime boundary per handler or program: `Effect.runPromise`/`Effect.runCallback` at a React Router action/loader or entry point, never inside an `effect { ... }` block or a render.
- Avoid ceremonial pipes: `x |> f` should be `f(x)` unless the stage needs a placeholder (`x |> add(1, _)`).
- Use `|>>` when the next stage takes a thunk. For example, `commitSearch() |>> sync` builds an Effect that invokes `commitSearch` when run. Use `|>` for later stages that take the Effect value itself.
- Keep expected failures in `Result<A, E>` for synchronous work or `Effect<A, E, R>` for workflows that need effects or services. Use `Option<A>` for absence when the caller needs no error detail.
- Use `map` for a pure success transformation and `flatMap` when the next stage returns a `Result` or `Effect` of its own. A failure skips the remaining success stages. Translate failures with `mapError` at a domain boundary and recover with `Effect.catchTag` when the caller has a fallback for that specific error. Let other failures propagate to the caller.
- Use an `effect { ... }` block when later steps need several earlier values. Keep effects composed until the runtime boundary. For cancellable work started by a React effect, `Effect.runCallback` returns the function React can call during cleanup.

```funkscript
import { Effect } from "effect"

export error EmptyName = {
  input: String
}

validateName = (input: String): Effect<String, EmptyName> =>
  name = input |> trim
  => match name
    | "" => Effect.fail(EmptyName({ input }))
    | _ => Effect.succeed(name)

displayName = (input: String) =>
  Effect.succeed(input)
  |> flatMap(validateName)
  |> map((name) => "Hello, " + name)
  |> catchTag("EmptyName", (_) => Effect.succeed("Hello, guest"))
```

## Canonical Surface Cheat Sheet

| Job            | FunkScript Way                                     | Notes                                                               |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------- |
| Binding        | `x = 1` / `x: Number = 1`                          | Immutable by default                                                |
| Function       | `add = (a: Number, b: Number) => a + b`            | Block bodies close with `=> expr`                                   |
| Pipeline       | `xs \|> map((x) => x * 2)`                         | bare when the receiver type is proven; `\|>` eager, `\|>>` deferred |
| Schema / Union | `export schema User = { id: String }`              | Tagged union: `\| Ok(v: Number) \| Err(msg: String)`                |
| TS Schema      | `ts schema Name = ImportedTsType`                  | Wrap external TS types cleanly                                      |
| Error          | `export error NotFound = { id: String }`           | Recoverable error in Effect `E` channel                             |
| Service / DI   | `export service Repo = { ... }` + `Layer.succeed`  | Provide with `\|> Effect.provide(RepoLive)`                         |
| Effect block   | `effect { u <- Repo.find(id); => u }`              | Discard side effects explicitly: `_ <- Console.log(...)`            |
| Match          | `match x \| Some(v) => v \| None => 0`             | Omit `\| _ =>` for compile-time exhaustiveness                      |
| Guard          | `\| Circle(r) when r <= 0 => 0`                    | Subjectless: `match \| n > 0 => "pos" \| _ => "non-pos"`            |
| Local draft    | `mut d = user` / `u \|> mut (d) => d.name = "Ada"` | Shallow record update: `{ ...u, name: "Ada" }`                      |
| Absence        | `Option<String>` (`Option.some`, `Option.none()`)  | Never use `null` or `undefined`                                     |
| Equality       | `#=` / `#!` (value), `@=` / `@!` (reference)       | Never use `==`, `===`, `!=`, `!==`                                  |
| Booleans       | `and`, `or`, `not`                                 | Never use `&&`, `\|\|`, `!`                                         |
| Typed hole     | `???` or `??? "todo"`                              | Query expected type via `funkscript query --json`                   |
| JSX (`.funx`)  | `<Card title={t} {...rest}>{body}</Card>`          | Fragments `<>...</>`                                                |

## Micro-Patterns (Testing & JS Interop)

```funkscript
// 1. Native test file (tests/*.test.fun)
import { describe, it, expect } from "funkscript/test"

suite = describe("Math", () =>
  it("adds", () => expect(1 + 2).toBe(3))
)
```

```funkscript
// 2. Promise / nullable JS interop (lifts Promise<T | null> -> Effect<Option<T>, JsInteropError>)
ts { const fetchRaw = (id: string): Promise<string | null> => Promise.resolve(id); }

loadName = (id: String) => effect {
  raw <- js fetchRaw(id)
  => raw |> Option.getOrElse(() => "guest")
}
```

## Boundary Decoding Recipe

Decode untrusted input once at the edge and pass typed values inward:

1. Model the raw payload as a schema with `Option<Unknown>` fields for keys that may be absent.
2. Decode the raw shape with `Schema.decodeUnknownOption(Payload)(input)` (or an Effect decoder when failure belongs in the error channel). For JSON bodies, wrap `Effect.tryPromise(() => request.json())` in `Effect.option`; for `FormData`, lift `form.get(key)` with `Option.fromNullishOr` and decode each value with `Schema.decodeUnknownOption`.
3. Normalize aliases and missing values in a pure function returning a typed domain record; never use `??`, casts, or `Reflect`.
4. Validate invariants in a pure function returning a typed tagged result or named `error`, then perform effects only with the decoded value. Do not re-decode the same payload downstream.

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
  Option.flatMap(Schema.decodeUnknownOption(UpdatePayload)(input), (payload) =>
    Option.map(decodeText(payload.name), (name) =>
      { name: name, nickname: decodeText(payload.nickname) }
    )
  )

export readProfileUpdate = (request: Request): Effect<Option<ProfileUpdate>> =>
  Effect.map(Effect.option(Effect.tryPromise(() => request.json())), (body) =>
    match body
      | Some(value) => decodeProfileUpdate(value)
      | None => Option.none()
  )
```

## Banned JS/TS Habits (Do Not Emit)

- **Bindings & mutation:** `let`, `var`, `const`, `++`, `--`, top-level `mut`.
- **Control flow:** `if`, `else`, `switch`, ternary `? :`, `for`, `while`, `return` (use `match`, `when`, `=> value`, `Array.*`, `Effect.forEach`).
- **Errors & async:** `throw`, `try`, `catch`, `finally`, `async`, `await`, `Promise` (use `effect`, `error`, `Effect.tryPromise`, `js`).
- **Types & nullability:** `class`, `interface`, `enum`, `type`, `data`, `null`, `undefined`, `any`, `as` casts, `??`.
- **Hidden globals:** `Date.now()`, `Math.random()`, `process.env` (use `Clock`, `Random`, `Config`), and unjustified `ts { ... }` blocks outside FFI boundaries.
