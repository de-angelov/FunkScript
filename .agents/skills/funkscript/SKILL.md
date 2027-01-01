---
name: funkscript
description: >-
  Use when designing, writing, reviewing, or debugging FunkScript (.fun / .funx)
  or Effect code in a FunkScript project. Covers domain modeling with Effect schemas
  and typed errors, and the FunkScript compiler and verification workflow.
---

# FunkScript Authoring & Agent Loop

FunkScript (`.fun`, `.funx` for JSX) is an indentation-based language that compiles to readable TypeScript on the Effect v4 + `ts-pattern` + `Mutative` ecosystem. Use the project’s compiler to verify syntax and types.

## Choose the relevant functional programming skill

For a focused task, use the matching sibling skill when present. Each includes an example and checks for preserving behavior.

- [Model the domain](../funkscript-model-domain/SKILL.md) when IDs, shared codecs, partial updates or UI states cross boundaries. Check for primitive IDs even when no existing brand has been lost.
- [Refactor a function](../funkscript-refactor/SKILL.md) when simplifying bindings, record copies, Option matches and Effect blocks. Preserve when work runs and which fields can leave the service.
- [Review data access](../funkscript-data-access/SKILL.md) when loading collections, running reads concurrently or making related writes. Trace database calls inside callbacks before adding concurrency.

Inspect the installed compiler's `funkscript config rules --file <file> --json` output. Where available, review `noBrandWidening`, `noSentinelValue`, `noDuplicateSchema`, `noInvalidState` and `noLossyFallback`. These checks cover specific patterns. Review missing brands, redundant transformations, policy booleans, duplicated contracts across modules and query counts manually. Preserve project settings unless asked to change them.

## Design the domain before writing code

For each feature, answer these questions before choosing functions or services. For a small fix, check only the affected decisions.

1. Which existing types describe the domain? Decode external data once per boundary. Carry refined values and branded IDs through the application.
2. Which states and transitions are valid? Put case-specific data on a tagged union. Derive counts, permissions and labels from their source when possible. Keep a server's total distinct from the current page length.
3. Which decisions can run without I/O? Write pure functions of explicit inputs. Let a handler perform reads, pass the results into those functions and execute the resulting writes or UI commands.
4. What can be absent, invalid or unavailable? Make lookups total. Preserve expected failures until a caller can choose a meaningful recovery. A malformed feed must never silently become a successful empty feed.
5. Which operations depend on one another? Validate and authorize before writes. Use one transaction for changes that must succeed together.
6. Which invariant would expose a bug? Test it across representative inputs, including failure paths. For example, an omitted update preserves the old value and a rejected update performs no writes.

Use the smallest model that preserves these distinctions. Keep pure calculations out of services and `Effect`. Prefer immutable record updates and collection transformations. Extract a shared domain operation when the rules coincide. Similar syntax alone is insufficient reason for a generic helper, pipeline or new dependency.

### Review the model at each boundary

Trace a read and a write through the schema, storage, service, response decoder, UI model, message and command. Check the actual signatures, including collection elements and map keys. Ask which invalid calls still type-check.

- **Identity.** Refine the representation, then brand each distinct resource ID. Share the schema where the contracts agree. A numeric JSON comment ID decodes to `CommentId` and stays a `CommentId` through `DeleteComment`. Check that passing an `ArticleId` fails type checking. Test invalid raw values separately. A brand cannot prove existence, ownership or membership in the requested article.
- **Absence and intent.** Represent a guest viewer with `Option<UserId>` or a session variant. Translate a legacy zero sentinel only at the storage boundary. For edits, test omitted, cleared and replaced fields separately.
- **Ranges and units.** Check business limits on page sizes, positive page numbers and nonnegative counts. Separate values that share a representation but have different units, such as seconds and milliseconds. Derive offsets from validated pagination inputs.
- **Relationships.** Keep summary and detail records distinct when only the detail requires a body. Keep mutually exclusive filters on separate variants when combinations are invalid. Preserve valid combinations when the API supports them.
- **Time and scope.** Distinguish a resource key from a request ID. Test opening A, then B, then A again and completing the first A last. Reject stale errors and successes, including responses from a previous session.

## Agent Edit & Verification Loop

Read the project scripts, config and nearby tests. Use the installed CLI
(`npx --no-install funkscript` in npm projects). Substitute actual file paths
and symbol names below. See the [agent guide](https://denisangelov.xyz/FunkScript/guides/agents/)
for a worked example.

1. Run `funkscript config rules --file src/main.fun --json` for each target path. Read `config` and `active` before writing code. Use `severity` to prioritize errors, compare warnings with the baseline and match `diagnosticCode` to checker repairs. Honor `--warnings-as-errors` when CI uses it. For maintenance, read `comparison` and run `funkscript check src --against <base-ref> --json` with the actual base and target directory. Verify `comparison.completed` and review API, error channel and escape changes. Only acknowledge approved changes. Treat `suggestions` as review prompts. Use `verify` after editing and preserve existing project policies. Establish a baseline with `funkscript check --json`. Use `funkscript explain --list --json` and `funkscript explain match --json` to confirm syntax.
2. Inspect the contract with `funkscript query src/main.fun --symbol greet --json`. For effects, compare `files[].symbols[].effect` success, error and requirements before and after the edit. Apply [Modeling Effect contracts](#modeling-effect-contracts) to each contract you introduce or change.
3. Edit the original `.fun` or `.funx` source and add a focused test. Format only changed files with `funkscript fmt src/main.fun`.
4. Run `funkscript check --json --idiomatic`. Capture stdout on nonzero exit. Read `diagnostics[]` including `code`, `funCode`, file, location and message. Inspect `repairHints[].edits` when present. Check each replacement against current source and intent, then recheck. For example, `_ <- Console.log(message)` runs the effect while discarding its value. Complete any generated `???` arms.
5. For interactive edit loops in a terminal, `funkscript check src --watch` keeps a warm checker and re-checks on every save (add `--json` for one NDJSON result per cycle). Use one-shot `funkscript check --json` in CI and agent runs.
6. Review holes and `funkscript query src/main.fun --escapes --json`. Run the project check and relevant tests. Report the changed behavior, commands run and outstanding failures.

## Modeling Effect contracts

Apply this when designing or reviewing Effect UI commands, HTTP and RPC handlers, services, workflows, queues, and other Effect contracts. A passing type check can still accept invalid combinations of fields.

- Schema combinators work bare in value pipelines too, so inline endpoint specs need no `Schema` import: `{ authorization: AuthHeader |> optionalKey }`, `tag: schema String |> optionalKey`, `schema String |> NullOr`, and `Article |> check(makeFilter((a: Article) => a.body |> isSome))`. Bare `optionalKey`, `requiredKey`, `optional`, `NullOr`, `NullishOr` and `UndefinedOr` resolve to `Schema.*`, and unbound helpers inside `|> check(...)` (`makeFilter`, `makeFilterGroup`, `isPattern`, ...) are qualified automatically.
- For a derived record schema, use `schema PublicProfile = Account |> pick(["id", "name"])`. For partial updates on editable fields use `schema Patch = Editable |> map(optionalKey)`. See [the complete example](https://github.com/de-angelov/FunkScript/blob/main/examples/schema-derivation.fun).
- **Reuse the existing model first.** Find the schema or type that already defines the cases and their payloads. Carry it into the next operation when the cases mean the same thing. For example, an Effect UI page-loader command can take `{ route: AppRoute, auth: AuthState }` because `AppRoute` already validates its route-specific params and search fields. Derive values such as the route key from the route when needed. Use a separate type when the operation accepts a different set of cases or enforces different invariants.
- **Put case-specific data on the case that owns it.** For a new operation with a closed set of cases, use a FunkScript `schema` tagged union. Give each variant only its payload and keep shared fields in the enclosing record if needed. If each case is an independent operation with its own handler, use separate commands or service methods. Keep actual domain fields such as an article's `tag`. Match FunkScript variants by constructor (`SignedIn(user)`), and match external Effect tagged unions (`Route.union`, `Data.TaggedEnum`, etc.) with unit tags (`Settings`) and record-payload constructors (`Article({ params })`) instead of raw `{ _tag: "..." }` object patterns.
- **Exhaustively handle closed sets.** Match every case. When a case deliberately does no work, make that outcome explicit. For expected Effect failures with distinct recovery paths, preserve the existing typed errors or declare named `error` cases and carry them in the Effect error channel. Translate at the boundary that owns the external contract.
- **Use the call sites as the review check.** For every new or changed variant-bearing contract, inspect its producers and consumers. A broad `kind: String`, repeated mode strings, irrelevant optional fields, dummy arguments such as `""`, `0`, or `[]`, and a wildcard that silently succeeds on an unknown case are prompts to check the model. For a fixed wire or storage format, keep its representation at the boundary and decode it into the typed cases before dispatch. The check is complete when each internal case can be constructed with only its real data and adding a case requires a decision at each exhaustive match.

Use a union of existing errors for a shared Effect error channel such as `Effect<User, AppError>`.

```funkscript
export error NotFound = {
  resource: String
}
export error Conflict = {
  field: String
  message: String
}
export schema AppError = NotFound | Conflict
```

Both `schema AppError = NotFound | Conflict` and `schema AppError = | NotFound | Conflict` reuse the original error classes and support `decodeSync(AppError, input)`. Unions with type-only members cannot decode input.

### Review application code before adding boilerplate

Trace one request from input to render. Use the [article page example](https://denisangelov.xyz/FunkScript/guides/article-page/) as a review checklist.

- Decode untrusted input at the boundary with `Schema.decodeUnknownEffect`. Check positive IDs with `Int |> Schema.check(Schema.isGreaterThan(0))` and nonempty text with `String |> Schema.check(Schema.isMinLength(1))`. Give user, article and comment IDs separate brands, e.g. `schema ArticleId = PositiveId |> Schema.brand("ArticleId")` after defining the refined `PositiveId`.
- Use `description: Option<String>` for absence. Preserve meaningful empty values and apply display defaults in the view. Use a boolean for an independent yes/no choice. Model mutually exclusive states as shown below.
- In SSR handlers, call generated accessors such as `Articles.get(id)` directly. Provide the layer at the boundary. After validation and authorization, group independent reads in `par { ... }` (unbounded concurrency) or `par (2) { ... }` (up to two). Keep dependent work and ordered writes sequential.

### Model session and request states

Before writing an SPA model or update function, list the valid states. If several fields must change together, put their data on the variant that owns it. For a `User` without a token, start with these schemas.

```funkscript
schema AuthState =
  | CheckingSession
  | Anonymous
  | Authenticated(user: User, token: String)

schema RemoteData<A> =
  | NotAsked
  | Loading
  | Failed(message: String)
  | Loaded(value: A)
```

- Store `auth: AuthState`. Replace the whole state on session restoration, sign-in and logout. Logout sets `Anonymous`. Remove duplicate flags, empty users and token sentinels. If `User` owns the token, use `Authenticated(user: User)` and access `user.token` only in that arm.
- Use `article: RemoteData<Article>` for a request. Keep the payload in `Loaded` and the error in `Failed`. Give independent requests separate fields. For a feed, distinguish `Loaded([])` from `NotAsked`. Add `Refreshing(previous: A)` if stale data stays visible during refresh.
- Match every case explicitly in the view. Test logout, failed loads, retry and empty success. See the [worked SPA model](https://denisangelov.xyz/FunkScript/guides/agents/#model-session-and-request-states).

### Preserve intent through updates and effects

- For partial updates, decode the wire format into the actions the field permits. An omitted bio can mean keep, null can mean clear, and a supplied string can mean replace. Reject clearing a required title. Use a named mode such as `WithComments` when a boolean argument would hide a policy choice.
- Write the state transition as a pure function of the current model and a message. Return the next model and any commands. Keep I/O in command handlers. When requests can overlap, associate responses with their request ID and ignore stale successes and failures.
- Accumulate independent validation errors when the form should show all problems at once. Stop dependent work on failure. Bound concurrency for input-sized collections. Retry transient failures only when repeating the operation is safe. Preserve cancellation and scope resource cleanup to the work that owns it.
- Test properties such as route round trips and idempotent normalization. Use ordinary table-driven tests when sufficient. See the [functional design examples](https://denisangelov.xyz/FunkScript/guides/agents/#separate-domain-decisions-from-effects).

## Choosing do notation and pipelines

Default to do notation (`effect { ... }` with `<-`) for sequential business workflows. Give meaningful intermediate results names, especially when later decisions need several earlier values. Keep explicit `match` arms for distinct policies. Avoid nested `flatMap` callbacks and records created solely to carry values between stages.

- For a short linear flow, a pipeline with `flatMap` is an alternative when each stage needs only the previous result. Preserve a clear existing style. Never convert a workflow just to reduce its line count.
- When `Some(value)` only succeeds and `None` fails, use `Effect.fromOption(found, () => error)`. For repeated lookups, define `requireResource = (resource: String) => NotFound({ resource }) |>> Effect.fromOption` with the project's error constructor. Then write `article <- found |> requireResource("article")`.
- Use `Effect.fromResult(result)` to lift an existing typed failure. Consider `filterOrFail` for one predicate that preserves the successful value. Keep named arguments and explicit callbacks when they explain intent better than partial application.

See [the same authorization check in both styles](https://denisangelov.xyz/FunkScript/guides/do-notation/).

## Railway-Oriented Programming and Pipelines

- Prefer `|>` for a linear flow of transformations — never use JS `.pipe(...)` (write `UserResponse |> HttpApiSchema.status(201)`, not `UserResponse.pipe(...)`). Read the stages in execution order and keep a named binding when it explains a domain concept or is used more than once. Design as data flow: start from the input shape and make each stage small and pure.
- Prefer bare companion stages when the receiver type proves them (`xs |> map(f)`, `xs |> flatten`, `name |> trim`, `text |> length`, `opt |> getOrElse(() => "")`, `opt |> isSome`, `op |> filterOrFail(p, err)`). Qualify only when `funkscript check` reports ambiguity or the receiver is `Unknown`/a union (`Array.map`, `Effect.map`, `Effect.result`, `Effect.filterOrFail`, `Option.map`).
- Keep one runtime boundary per handler or program: `Effect.runPromise`/`Effect.runCallback` at a React Router action/loader or entry point, never inside an `effect { ... }` block or a render.
- Prefer a direct call for a single operation. A pipe can help when it makes a data-last helper read in order, as in `found |> requireResource("user")`.
- Use `|>>` when the next stage takes a thunk. For example, `commitSearch() |>> sync` builds an Effect that invokes `commitSearch` when run. Avoid `Effect.succeed(fn())` for function calls (triggers `EAGER_SUCCEED`); use `fn() |>> sync` or `Effect.sync(() => fn())`. Use `|>` for later stages that take the Effect value itself.
- Keep expected failures in `Result<A, E>` for synchronous work or `Effect<A, E, R>` for workflows that need effects or services. Use `Option<A>` for absence when the caller needs no error detail.
- Within a pipeline, use `map` for a pure success transformation and `flatMap` when the next stage returns the same kind of container (`Result` to `Result` or `Effect` to `Effect`). A failure skips the remaining success stages. Translate failures with `mapError` at a domain boundary and recover with `|> catch` when the caller has a fallback. Use tagged arms (`| NotFound(e) => ...`) for specific errors, and at most one final catch-all arm (`| _ => ...` or `| cause => ...`) to recover from every remaining error. A catch-all must be the last arm; guards are not allowed. Prefer tagged arms so new error cases stay visible. Let other failures propagate to the caller.
- Prefer native `match` over `Effect.match({ onSuccess, onFailure })`. For simple recovery use `|> catch` with a catch-all arm. To map both success and failure into one value (such as SPA commands mapping any API error into a UI message), convert with `|> result` (or `|> Effect.result`) and match the Effect `Result` natively with `Success({ success })` and `Failure({ failure })`.
- Use an `effect { ... }` block when later steps need several earlier values. Keep effects composed until the runtime boundary. For cancellable work started by a React effect, `Effect.runCallback` returns the function React can call during cleanup.
- When returning the final effect's success value unchanged, prefer `=> result <- operation()` as the last statement. If `rules.allowEffectReturnBind` is `false`, keep `result <- operation()` and `=> result` on separate lines. Use `=> expression` to return a computed value.

See [typed recovery](https://github.com/de-angelov/FunkScript/blob/main/examples/typed-recovery.fun)
for a runnable example. The validator exposes `EmptyName` and the caller chooses when to recover.

```funkscript
import { Effect } from "effect"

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
```

## Stay in FunkScript (Do Not Switch to TypeScript for App Code)

FunkScript is the application language, not a transpiler step to abandon when a
library is TypeScript-first. Effect, Effect UI (`effect/ui`, `effect/ui/html`),
HTTP, SQL, crypto, routing, React/Solid hosts, and browser apps are all written
as `.fun` / `.funx` modules. Do **not** implement a new frontend or backend
module in TypeScript merely because the framework's examples are TypeScript.

- Keep app source in `.fun` / `.funx`. TypeScript is reserved for external
  boundary declarations (`*.d.ts`, shared wire-contract types when a framework
  requires plain TS) and narrow FFI escapes via `js` / `ts { ... }`.
- Use the FunkScript Vite plugin (`funkscript/vite`) or Bun/esbuild plugin for
  browser SPAs instead of creating a separate TypeScript app.
- Effect UI in FunkScript:
  - Use `step` (not `$`) for the update/step parameter; `$` is not a valid
    identifier in FunkScript.
  - Define the model, props, and message schemas with FunkScript `schema` declarations (or inline `schema { route: AppRoute }` expressions for one-off boundary schemas), not raw `Schema.Struct`, `Schema.Union`, or `Schema.TaggedStruct` duplicates. Use tagged-union constructors directly (`ClickedIncrement`, `ClickedSet(value)`), not `Message.ClickedIncrement()`; imported `UiSchema` constructors are called as functions when they come from TS.
  - For library-constructed Effect schemas (such as `effect/ui`'s `Route.union(...)`), declare them with an expression-backed schema (`export schema AppRoute = Route.union({ ... })`) instead of a separate `export AppRoute = ...` plus `export schema AppRoute = typeof AppRoute["Type"]`. That preserves the library value's methods while registering `AppRoute` as a runtime schema for downstream FunkScript records and tagged unions.
  - Put `update` in a named function for typing; do not fight parser
    indentation by inlining a multi-arm `match` inside an object literal.
  - Use `h.div(...).on("click", Message)` builder calls from `effect/ui/html`.

```funkscript
import { Html } from "effect/ui/html"

export schema Msg =
  | ClickedIncrement
  | ClickedSet(value: Number)

export schema Model = {
  count: Number
}

updateCounter = (step, message: Msg) =>
  match message
    | ClickedIncrement => step.evolve({ count: (count) => count + 1 })
    | ClickedSet(value) => step.evolve({ count: value })

export Counter = Html.component({
  name: "Counter"
  model: Model
  message: Msg
}).make({
  init: () => { count: 0 }
  update: updateCounter
  view: (h, model) =>
    h.div(h.p("Count: {model.count}"), h.button.on("click", ClickedIncrement).children("+"))
})
```

If TypeScript-derived generics block a single boundary expression, keep the
domain/state/update/view in FunkScript and isolate only that expression in a
typed `.ts` helper; do not rewrite the feature in TypeScript.

## Imports, Services, and Companion Style

These three conventions are easy to miss when translating TypeScript habits:

- **Keep imports minimal:** `Effect<A, E, R>`, `Option<A>`, and `Result<A, E>` are built-in FunkScript types. Do not import `Effect`, `Option`, or `Array` from `"effect"` merely for type annotations, `effect { ... }` blocks, or bare companion stages (`|> map`, `|> getOrElse`, `|> isSome`, `|> flatten`, `|> length`). Import them only when calling qualified constructors or helpers (`Effect.succeed`, `Effect.fail`, `Effect.result`, `Option.some`, `Option.none()`).
- **Values are qualified, patterns are short:** construct with `Option.some(x)` / `Option.none()` and `Result.succeed(x)` / `Result.fail(e)`; match with `| Some(x) =>`, `| None =>`, `| Success({ success }) =>`, `| Failure({ failure }) =>`. Bare `Some(x)` and `None` are not value constructors. `Effect.succeed(...)` around pure constructors (ADT variants, `error` constructors, `Option.some`, `Result.succeed`/`fail`) does not trigger `EAGER_SUCCEED` as long as their arguments contain no function calls.
- **Local imports use source paths:** `import { Database } from "./database.fun"`,
  `import { Page } from "./page.funx"`, `import { UserBody } from "./payloads.fun"`.
  The compiler emits `.js` specifiers for runtime modules; `.js` specifiers are also
  accepted when needed for TypeScript tooling. Keep `fromTs(...)` boundary schemas in
  a module of their own when separating wire payloads from domain records.
- **Use the service-layer sugar:** define the contract with `export service S = { ... }`,
  then implement with `S { ... }` (pure) or `S { effect { ... } }` (acquires services
  or resources), piping dependencies with `|> provide(SLive)`. Avoid hand-writing
  `Layer.effect(S, effect { ... })` unless you need an escape hatch. Non-generic
  FunkScript service accessors (`Service.method(...)`) work directly in `<-` binds,
  inside `match` arms, before piped combinators (`Articles.get(slug, id) |> filterOrFail(...)`),
  and in standalone Effect expressions; bind `service <- Service` only for generic
  services or when reusing one bound instance across multiple calls.
- **Pipe through bare companion stages:** when the receiver type is proven, write
  `xs |> filter(f) |> map(g) |> join(", ")`, `name |> trim |> toLowerCase`,
  `opt |> getOrElse(() => "")`, or
  `operation |> mapError(toDomainError) |> provide(Live)`. Keep constructors and
  non-pipeline calls qualified (`Effect.succeed`, `Effect.fail`, `Option.some`,
  `Option.none()`, `Layer.mergeAll`). Qualify a pipeline stage only when the receiver
  is `Unknown`/a union or the checker cannot prove the companion (e.g. a raw SQL
  `Statement` before it is run, or the curried generic `Schema.decodeUnknownOption`
  result whose bare `getOrElse` stage infers `never`).
- **Extract small typed boundary helpers when 2+ callers repeat the same wrapper:**
  for shared API command wrappers that map success and failure to distinct message
  variants, use separate `Ok` and `Fail` type parameters (`callApi = <A, E, Ok, Fail>(run: (api: ApiClient) => Effect<A, E>, onSuccess: (r: A) => Ok, onFailure: (msg: String) => Fail): Effect<Ok | Fail> => ...`)
  so TypeScript unifies both arms into `Effect<Ok | Fail>` without casts. In HTTP/SSR
  handlers, extract small `effect` helpers (`currentMember`, `requireViewer`, `slugParam`)
  and let `Unauthorized` flow into a single boundary `|> handleErrors` instead of
  nesting `match viewer` in every handler.

```funkscript
import { Database } from "./database.fun"

export service Repo = {
  list: () => Effect<Array<String>>
}

export RepoLive =
  Repo {
    effect {
      database <- Database
      => {
        list: () =>
          effect {
            rows <- database.list()
            => rows
            |> map((row) => row.name |> trim)
            |> filter((name) => name #! "")
          }
      }
    }
  }
  |> provide(DatabaseLive)

export main =
  effect {
    names <- Repo.list()
    => names
  }
  |> provide(RepoLive)
```

See `docs/syntax.md` §5.1 (pipelines), §10 (services and layers), and §11 (modules).

## Canonical Surface Cheat Sheet

| Job            | FunkScript Way                                              | Notes                                                              |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| Binding        | `x = 1` / `x: Number = 1`                                   | Immutable by default                                               |
| Function       | `add = (a: Number, b: Number) => a + b`                     | Block bodies close with `=> expr`                                  |
| Pipeline       | `xs \|> map((x) => x * 2)`                                  | bare companion stages; keep constructors qualified                 |
| Schema / Union | `export schema User = { id: UserId }`                       | Tagged union: `\| Ok(v: Number) \| Err(msg: String)`               |
| Runtime Schema | `export schema AppRoute = Route.union({ ... })`             | Bind a library-constructed Effect Schema and derive its type       |
| Inline Schema  | `schema { id: String }` / `schema String \| Number`         | Anonymous runtime schema expression for Effect API boundaries      |
| TS Schema      | `Name = fromTs(ImportedTsType)`                             | Wrap external TS types cleanly                                     |
| Error          | `export error NotFound = { id: UserId }`                    | Recoverable error in Effect `E` channel                            |
| Service / DI   | `export service Repo = { ... }` + `Repo { effect { ... } }` | Provide with `\|> provide(RepoLive)`; avoids manual `Layer.effect` |
| Effect block   | `effect { => user <- Repo.find(id) }`                       | Optional final bind and return. Discard values with `_ <- effect`. |
| Match          | `match x \| Some(v) => v \| None => 0`                      | Omit `\| _ =>` for compile-time exhaustiveness                     |
| Guard          | `\| Circle(r) when r <= 0 => 0`                             | Subjectless: `match \| n > 0 => "pos" \| _ => "non-pos"`           |
| Local draft    | `mut d = user` / `u \|> mut (d) => d.name = "Ada"`          | Shallow record update: `{ ...u, name: "Ada" }`                     |
| Absence        | `Option<String>` (`Option.some`, `Option.none()`)           | Never use `null` or `undefined`                                    |
| Equality       | `#=` / `#!` (value), `@=` / `@!` (reference)                | Never use `==`, `===`, `!=`, `!==`                                 |
| Booleans       | `and`, `or`, `not`                                          | Never use `&&`, `\|\|`, `!`                                        |
| Typed hole     | `???` or `??? "todo"`                                       | Query expected type via `funkscript query --json`                  |
| JSX (`.funx`)  | `<Card title={t} {...rest}>{body}</Card>`                   | Fragments `<>...</>`                                               |

### Checked tail recursion

For a synchronous recursive algorithm with many steps, use `tailrec loop = (n: Number, acc: Number): Number => ...`. Return every self-call directly from a `match` arm or block. For `FS_NON_TAIL_RECURSION`, move pending work into the accumulator. See `examples/tailrec.fun`. Use Effect iteration for effects.

### Regular expressions

Use `digits: RegExp = /^[0-9]+$/` and `text |> test(digits)` for Boolean validation. In a value match use `| value when value |> test(digits) => ...`. For strict digit parsing, validate first and use `Number.parse(text)` from Effect. Use `String.match` for an `Option` and a global pattern for `String.matchAll` or `String.replaceAll`. See `examples/regex.fun`.

## Micro-Patterns (Testing & JS Interop)

- For a server renderer returning `String | Promise<String>`, bind
  `html <- js render(...)` inside an `effect` block and interpolate `html`.
  At a synchronous entry point where an immediate result is guaranteed,
  use `render(...) |> expectSync` from `funkscript/runtime` before
  interpolating. The generic helper throws if it receives a thenable.
- In wire schemas, use `field: JSNullish<String>` when omitted, null, and
  undefined must remain distinct. Use `field: Option<String>` to normalize
  those cases. Use `Option.getOrNull` in inferred response records for explicit JSON nulls and
  `Record.singleton(field, [message])` for dynamic keys.

```funkscript
// 1. Native test file (tests/*.test.fun)
import { describe, it, expect } from "funkscript/test"

suite = describe("Math", () =>
  it("adds", () => expect(1 + 2).toBe(3))
)
```

```funkscript
import { Option } from "effect"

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
- **Errors & async:** `throw`, JavaScript `try/catch/finally`, `async`, `await`, `Promise`, `.pipe(...)`, and `Effect.match({ onSuccess, onFailure })` (use `effect`, `error`, `Effect.tryPromise`, `js`, `|>`, tagged `|> catch`, or `|> result` + native `match` on `Success({ success })` / `Failure({ failure })`).
- **Types & nullability:** `class`, `interface`, `enum`, `type`, `data`, `null`, `undefined`, `any`, `as` casts, `??`, and raw `Schema.Struct` / `Schema.Union` / `Schema.TaggedStruct` duplicates where a FunkScript `schema` declaration applies.
- **Hidden globals:** `Date.now()`, `Math.random()`, `process.env` (use `Clock`, `Random`, `Config`), and unjustified `ts { ... }` blocks outside FFI boundaries.
