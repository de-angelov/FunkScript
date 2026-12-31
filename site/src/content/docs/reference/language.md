---
title: "Keyword and operator index"
description: "Look up one FunkScript keyword, construct, type or operator in the generated editor index."
tableOfContents:
  minHeadingLevel: 2
  maxHeadingLevel: 2
---

Use this index to look up one keyword, construct, type, or operator. It is the same metadata
used by Language Server hover help. For authoritative language rules, read the
[language manual](../language-rules/). For runnable programs, use the
[validated example inventory](../../reference/examples/) and [behavior-tested language examples](../../reference/tested-examples/).
Where useful, entries also link related constructs in other languages. These are
comparisons to help readers transfer familiar concepts, not claims of identical semantics.

## `???` (typed hole)

Typed hole placeholder for incomplete code.

```funkscript
??? [optionalMessage]
```

A hole placeholder that satisfies any type at compile time but raises a diagnostic or throws an uncatchable defect at runtime if reached. Ideal for rapid prototyping.

### Syntax-checked example

```funkscript
todoImplementation = (input: String): Result<String, String> => ??? "implement parser"
```

See also: `Never`.

## `@!` (reference inequality)

Compare reference inequality.

```funkscript
left @! right
```

Checks whether two reference-like values are different references. Use `#!` to compare values.

### Syntax-checked example

```funkscript
differentInstances = first @! second
```

See also: `@=`, `#=`, `#!`.

## `@=` (reference equality)

Compare reference identity.

```funkscript
left @= right
```

Checks whether two reference-like values are the same reference. Use `#=` to compare values.

### Syntax-checked example

```funkscript
sameInstance = first @= second
```

See also: `@!`, `#=`, `#!`.

## `#!` (value inequality)

Compare values for inequality.

```funkscript
left #! right
```

Negates value equality: primitives use strict equality and structured values use Effect `Equal.equals`.

### Syntax-checked example

```funkscript
differentName = user.name #! expectedName
```

See also: `#=`, `@=`, `@!`.

## `#=` (value equality)

Compare values for equality.

```funkscript
left #= right
```

Compares primitives with strict equality and structured values with Effect `Equal.equals`.

### Syntax-checked example

```funkscript
sameName = user.name #= expectedName
```

See also: `#!`, `@=`, `@!`.

## `<` (less than)

Numeric less-than comparison.

```funkscript
Number < Number
```

Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.

### Syntax-checked example

```funkscript
isBefore = (start: Number, end: Number) => start < end
```

See also: `Order.isLessThan`, `String.Order`.

## `<-` (effect bind)

Effect bind operator inside effect blocks.

```funkscript
binding <- effectExpression
```

Extracts the success value from an Effect within an `effect` block, short-circuiting on failure. Desugars to `yield*` in `Effect.gen`.

### Syntax-checked example

```funkscript
getName = effect {
  user <- UserRepo.find(id)
  => user.name
}
```

See also: `effect`, `Effect`.

## `<=` (less than or equal)

Numeric less-than-or-equal comparison.

```funkscript
Number <= Number
```

Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.

### Syntax-checked example

```funkscript
isWithinLimit = (count: Number, limit: Number) => count <= limit
```

See also: `Order.isLessThanOrEqualTo`, `String.Order`.

## `=>` (return arrow)

Function, match arm, and explicit return arrow.

```funkscript
(param: Type) => body
```

Expression-bodied functions return their expression. Function and effect blocks end with an explicit `=> value`. An effect block can also end with `=> result <- operation()` to bind and return the final effect's success value. Match arms use `=>` to introduce their result.

### Syntax-checked example

```funkscript
add = (a: Number, b: Number): Number => a + b
```

See also: `effect`.

## `>` (greater than)

Numeric greater-than comparison.

```funkscript
Number > Number
```

Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.

### Syntax-checked example

```funkscript
isPositive = (balance: Number) => balance > 0
```

See also: `Order.isGreaterThan`, `String.Order`.

## `>=` (greater than or equal)

Numeric greater-than-or-equal comparison.

```funkscript
Number >= Number
```

Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.

### Syntax-checked example

```funkscript
isEligible = (age: Number) => age >= 18
```

See also: `Order.isGreaterThanOrEqualTo`, `String.Order`.

## `|>` (pipeline)

Pipeline composition operator.

```funkscript
expression |> function(args...)
```

Passes the value of the left expression into the right expression: `value |> f` means `f(value)`, `value |> f(a)` means `f(a)(value)`, and `_` selects an explicit argument slot (`value |> f(_, b)` means `f(value, b)`). Compiles to `pipe(...)` or direct function invocation. Bare companion operations resolve only when the source proves a companion module. If multiple companions expose the name and the source is unproven, compilation reports the explicit namespaces to choose from.

Untrusted dictionaries and payloads can be safely decoded directly using `payload |> decode(TargetSchema)`.

### Syntax-checked example

```funkscript
formatted = (items: Array<Number>) =>
  items
  |> Array.filter((x) => x > 0)
  |> Array.map((x) => x * 2)

transformed =
  Effect.succeed(1)
  |> map((value) => value + 1)
  |> timeout("1 second")

voted =
  rawPayload
  |> decode(VotePayload)
```

### Similar constructs in other languages

#### [F#](https://learn.microsoft.com/en-us/dotnet/fsharp/language-reference/functions/#pipelines)

```fsharp
value |> function1 |> function2
```

F# uses `|>` for left-to-right function application. FunkScript shares that data-flow reading and extends the right-hand stage with partial-argument and companion-operation resolution rules.

#### [JavaScript / TypeScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map)

```typescript
value.map(...).filter(...)
```

Method chains commonly express sequential transformations in JavaScript and TypeScript. FunkScript's pipeline applies named functions from left to right and can chain Effect operations as well as pure functions.

See also: `pipe`, `Effect.map`, `Effect.timeout`.

## `|>>` (deferred pipeline)

Pass a deferred expression to a function.

```funkscript
expression |>> thunkFunction
```

Wraps the expression and earlier pipeline stages in a zero-argument function. Use `_` as a direct call argument to choose where that function goes. The receiving function decides when and how often to evaluate it.

### Syntax-checked example

```funkscript
readConfig = (path: String) =>
  readFile(path) |>> try |> orDie

buildPage = () =>
  makePage() |>> sync

choose = (primary: Option<Number>, findBackup: () => Option<Number>) =>
  findBackup() |>> Option.orElse(primary, _)
```

See also: `|>`, `Effect.sync`, `Option.orElse`.

## `and`

Logical short-circuit conjunction operator (&&).

```funkscript
expr1 and expr2
```

Evaluates to `true` if both `Boolean` operands are `true`. Short-circuits if the left operand is `false`. FunkScript requires `Boolean` operands for `and` and uses the English word `and` instead of `&&`.

### Syntax-checked example

```funkscript
isValid = (n: Number) => n >= 0 and n <= 100
```

See also: `or`, `not`.

## `Array`

Ordered sequence of elements of type T.

```funkscript
type Array<T>
```

Standard sequence collection. In FunkScript, Arrays are deeply immutable unless operated on inside an explicit `mut` draft. Compatible with Effect's `Array` module combinators (`Array.map`, `Array.filter`).

### Syntax-checked example

```funkscript
numbers: Array<Number> = [1, 2, 3, 4, 5]
```

See also: `Chunk`, `Record`, `mut`.

## `as`

Declares an embedded WebAssembly kernel compiled with AssemblyScript.

```funkscript
as {
  export function name(args...): Type { ... }
}
```

Embeds high-performance numeric WebAssembly routines directly in FunkScript using AssemblyScript.

Features:

- Automatic zero-cost TypeScript wrapper generation with validation.
- Dual execution modes: synchronous `fn(...)` and Effect-wrapped `fn.effect(...)`.
- Zero-copy pointer-level chaining via `fn.raw(...)` returning `WasmHandle`.
- Automatic Wasm memory lifecycle management via `fn.scoped(...)` with Effect `Scope`.
- Tuples: native multi-value return `[A, B]` desugared into zero-cost records.
- 128-bit SIMD intrinsics (`v128`, `f64x2`, `f32x4`, `i32x4`) enabled out of the box.

### Syntax-checked example

```funkscript
as {
  export function square(value: f64): f64 {
    return value * value;
  }
}

export squareNumber = (value: Number) => square(value)
```

See also: `effect`, `js`, `ts`.

## `between`

Typed range comparison resolved from static operand type.

```funkscript
value |> between(min, max)
# or direct call:
between(value, min, max)
```

Resolves unqualified between comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.between` or `DateTime.between`.

### Syntax-checked example

```funkscript
inRange = (score: Number) => score |> between(1, 100)
```

See also: `isLessThan`, `isGreaterThan`.

## `Boolean`

Primitive boolean logic type.

```funkscript
type Boolean = true | false
```

Represents logical truth values (`true` or `false`).

### Syntax-checked example

```funkscript
ready: Boolean = true
```

See also: `true`, `false`, `and`, `or`, `not`.

## `Brand`

Nominal brand declaration using Effect Brand and Schema.brand.

```funkscript
schema TypeName = BaseType |> Brand("BrandName")
```

Attaches a nominal brand to a schema for type-safe distinct identifiers without runtime overhead. Emits `Schema.brand("BrandName")` and TypeScript type `Brand.Brand<"BrandName">`.

### Syntax-checked example

```funkscript
schema UserId = String |> Brand("UserId")
schema PositiveInt = Int |> Brand("Positive")
```

See also: `schema`, `Int`, `String`.

## `catch`

Recover selected tagged Effect failures in a pipeline.

```funkscript
effectValue |> catch
  | ErrorTag(cause) => recoveryEffect
  | TagA(_) | TagB(_) => fallbackEffect
```

Handles typed failures by tag (including `|` or-patterns of tags). The optional binding (or `_`) is the whole error; unmatched failures propagate. Each arm returns an Effect. Defects and interruptions are not caught.

### Syntax-checked example

```funkscript
recoverUser = (id: String) =>
  loadUser(id)
  |> catch
    | NotFound(cause) => Effect.succeed(anonymous(cause.id))
    | Timeout(_) | Offline(_) => Effect.succeed(guest)
```

### Similar constructs in other languages

#### [JavaScript / TypeScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/try...catch)

```typescript
try { ... } catch (error) { ... }
```

JavaScript catch handles thrown values from a try block. FunkScript `catch` handles selected typed failures in an Effect's error channel; unmatched typed errors continue downstream, while defects and interruptions are not caught.

#### [Rust](https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html)

```rust
match operation() { Ok(value) => ..., Err(error) => ... }
```

Rust represents recoverable failure with `Result` and handles it through matching or propagation. FunkScript likewise makes typed failures explicit, but recovery operates on Effect values and can preserve the remaining error and service channels.

See also: `effect`, `error`, `match`.

## `Chunk`

High-performance, immutable indexed sequence from Effect.

```funkscript
type Chunk<A>
```

A fast, persistent sequential data structure with O(1) prepend, append, and slice operations, optimized for streaming and batch processing.

### Syntax-checked example

```funkscript
items = Chunk.make(1, 2, 3)
```

See also: `Array`.

## `Context`

Type-safe environment container for service tags and instances.

```funkscript
type Context<Services>
```

Represents the dependency environment `R` in `Effect<A, E, R>`, populated with `Context.Service` keys via `Context.empty()` and `Context.make`.

### Syntax-checked example

```funkscript
context = Context.empty()
```

See also: `service`, `Layer`.

## `DateTime`

Immutable representation of an absolute point in time.

```funkscript
type DateTime
```

Effect's modern date-time module replacing JavaScript's mutable `Date`.

### Syntax-checked example

```funkscript
currentTime = effect {
  now <- DateTime.now
  => now
}
```

See also: `Duration`.

## `default`

Exports an expression as the default export of the module.

```funkscript
export default <expression>
```

Specifies the default export of a module or route file.

Only one default export is permitted per file. Useful for framework integrations (e.g. Next.js, Remix, Vite) and route components.

### Syntax-checked example

```funkscript
export default () => <div />
```

See also: `export`, `import`.

## `Duration`

Representation of an elapsed time interval.

```funkscript
type Duration
```

Effect's type representing a time duration, constructed with `Duration.millis`, `Duration.seconds`, `Duration.minutes`, etc. Used for timeouts, delays, and scheduling.

### Syntax-checked example

```funkscript
waitFiveSec = Effect.sleep(Duration.seconds(5))
```

See also: `Schedule`, `DateTime`.

## `effect`

Introduces an effectful computation block with generator semantics.

```funkscript
effect {
  result <- effectfulCall
  _ <- logCall
  => result
}
```

Delimits an Effect workflow that compiles to `Effect.gen(function* () { ... })`. Named effect bindings are automatically wrapped in `Effect.fn(name)` for tracing. Bind effects with `<-`, discard results with `_ <-`, and finish with `=> value`. Use `=> result <- operation()` to bind and return the final effect's success value in one step. Unhandled error-channel mismatches are reported as FS_UNHANDLED_ERROR.

### Syntax-checked example

```funkscript
getUserProfile = (id: String) => effect {
  user <- UserRepo.find(id)
  _ <- Console.log("Found: " + user.name)
  => user.name
}
```

### Similar constructs in other languages

#### [JavaScript / TypeScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function)

```typescript
const user = await findUser(id);
```

`async`/`await` sequences Promise work. FunkScript's `effect` block sequences Effect values and preserves typed failure and service requirement channels; the block compiles to Effect generator syntax.

#### [Rust](https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html)

```rust
let user = find_user(id)?;
```

Rust's `?` propagates a Result error from a function. It is a useful error-flow comparison, but does not itself provide Effect's runtime, concurrency, or service environment.

See also: `Effect`, `service`, `fail`, `<-`.

## `Effect`

Core Effect type representing a lazy, concurrent computation.

```funkscript
type Effect<Success, Error = Never, Requirements = Never>
```

The foundational abstraction in FunkScript.

An `Effect<A, E, R>` represents a blueprint for a workflow that:

- Requires an environment/context `R`
- May fail with a typed error `E`
- May succeed with a value `A`

Effects are lazy, composable, cancellable, and fibers-based.

### Syntax-checked example

```funkscript
export schema UserFlow = Effect<User, NotFound, UserRepo>
```

See also: `service`, `effect`, `Layer`, `Context`.

## `Effect.all`

Executes multiple Effects concurrently or sequentially and combines results.

```funkscript
Effect.all<A, E, R>(effects: Array<Effect<A, E, R>>, options?: { concurrency?: Number | "unbounded" }): Effect<Array<A>, E, R>
```

Gathers multiple effects into a single Effect that collects all success values in an array or struct.

### Syntax-checked example

```funkscript
loadAll = effect {
  combined <- Effect.all([
    UserRepo.find("1"),
    OrderRepo.find("100"),
  ], { concurrency: "unbounded" })
  => combined
}
```

See also: `Effect.forEach`.

## `Effect.andThen`

Sequentially composes effects or functions.

```funkscript
Effect.andThen<A, B>(self: Effect<A, E, R>, next: Effect<B, E2, R2> | ((a: A) => B)): Effect<...>
```

Versatile combinator that chains an Effect or a pure function after another Effect succeeds.

### Syntax-checked example

```funkscript
action =
  Effect.succeed(10)
  |> Effect.andThen((n) => n * 2)
```

See also: `Effect.map`, `Effect.flatMap`.

## `Effect.catch`

Recovers from any error in the Effect's error channel.

```funkscript
Effect.catch<A, E, R, B, E2, R2>(self: Effect<A, E, R>, handler: (err: E) => Effect<B, E2, R2>): Effect<A | B, E2, R | R2>
```

Catches all typed errors in `E` and invokes a recovery function that returns an alternative Effect.

### Syntax-checked example

```funkscript
safeQuery =
  riskyQuery
  |> Effect.catch((err) => Effect.succeed(defaultFallback))
```

See also: `Effect.catchTag`, `fail`.

## `Effect.catchTag`

Recovers from a specific tagged error matching _tag.

```funkscript
Effect.catchTag<A, E, R, Tag, B, E2, R2>(self: Effect<A, E, R>, tag: Tag, handler: (err: Tagged) => Effect<B, E2, R2>): Effect<...>
# or in pipeline:
self |> Effect.catchTag(tag, handler)
```

Selectively catches errors matching a specific discriminant tag (from `error` schemas), leaving all other errors intact in the `E` channel. Can be called directly with `self` or data-last in a `|>` pipeline.

### Syntax-checked example

```funkscript
workflow = (id: String) =>
  UserRepo.find(id)
  |> Effect.catchTag("NotFound", (_err) => Effect.succeed(guestUser))
```

See also: `error`, `Effect.catch`.

## `Effect.die`

Halts fiber execution immediately with an unrecoverable defect.

```funkscript
Effect.die(defect: Unknown): Effect<Never>
```

Terminates the current fiber with an uncatchable defect (system bug or assertion failure).

### Syntax-checked example

```funkscript
fatalDefect = (reason: String) =>
  Effect.die(reason)
```

See also: `Effect.orDie`, `fail`.

## `Effect.flatMap`

Chains another Effectful computation onto the success of this Effect.

```funkscript
Effect.flatMap<A, B, E2, R2>(self: Effect<A, E, R>, f: (a: A) => Effect<B, E2, R2>): Effect<B, E | E2, R | R2>
```

Sequentially composes two Effectful actions where the second depends on the result of the first.

### Syntax-checked example

```funkscript
step =
  UserRepo.find(id)
  |> Effect.flatMap((user) => EmailService.sendWelcome(user))
```

See also: `Effect.map`, `Effect.andThen`.

## `Effect.forEach`

Iterates over an iterable, applying an effectful function to each element.

```funkscript
Effect.forEach<A, B, E, R>(elements: Array<A>, f: (a: A) => Effect<B, E, R>, options?: { concurrency?: Number | "unbounded" }): Effect<Array<B>, E, R>
```

Replaces imperative loops for effectful iteration. Can run sequentially or concurrently using the `concurrency` option.

### Syntax-checked example

```funkscript
loadUsers = (userIds: Array<String>) => effect {
  results <- Effect.forEach(userIds, (id) => UserRepo.find(id), {
    concurrency: 5,
  })
  => results
}
```

See also: `Effect.all`.

## `Effect.forkChild`

Spawns an Effect onto a new concurrent background fiber.

```funkscript
Effect.forkChild<A, E, R>(self: Effect<A, E, R>): Effect<Fiber<A, E>, Never, R>
```

Starts background execution of an Effect in an isolated green fiber.

### Syntax-checked example

```funkscript
startBackground = (backgroundTask: Effect<Void>) => effect {
  fiber <- Effect.forkChild(backgroundTask)
  => fiber
}
```

See also: `Effect.forkScoped`.

## `Effect.forkScoped`

Forks a fiber bound to the current Scope's lifetime.

```funkscript
Effect.forkScoped<A, E, R>(self: Effect<A, E, R>): Effect<Fiber<A, E>, Never, R | Scope>
```

Spawns a fiber that is automatically interrupted and cleaned up when the enclosing Scope closes.

### Syntax-checked example

```funkscript
startScoped = (longLivedService: Effect<Void>) => effect {
  scopedFiber <- Effect.forkScoped(longLivedService)
  => scopedFiber
}
```

See also: `Effect.forkChild`, `Effect.scoped`.

## `Effect.map`

Transforms the success value of an Effect using a pure function.

```funkscript
Effect.map<A, B>(self: Effect<A, E, R>, f: (a: A) => B): Effect<B, E, R>
```

Applies the mapping function `f` to the successful result of `self` without altering errors or dependencies.

### Syntax-checked example

```funkscript
lengthEffect =
  Effect.succeed("hello")
  |> Effect.map((s) => s.length)
```

See also: `Effect.flatMap`, `Effect.andThen`.

## `Effect.orDie`

Demotes all typed errors in E into fatal defects.

```funkscript
Effect.orDie<A, E, R>(self: Effect<A, E, R>): Effect<A, Never, R>
```

Converts recoverable errors in the `E` channel into defects, asserting that the operation cannot fail.

### Syntax-checked example

```funkscript
safeVal = riskyOp |> Effect.orDie
```

See also: `Effect.die`.

## `Effect.repeat`

Repeats a successful Effect according to a Schedule policy.

```funkscript
Effect.repeat<A, E, R, Out>(self: Effect<A, E, R>, policy: Schedule<Out, A>): Effect<Out, E, R>
# or in pipeline:
self |> Effect.repeat(policy)
```

Repeatedly executes an Effect as long as the Schedule allows. Can be called directly with `self` or data-last in a `|>` pipeline.

### Syntax-checked example

```funkscript
pollStatus = checkHealth |> Effect.repeat(Schedule.spaced(Duration.seconds(10)))
```

See also: `Schedule`, `Effect.retry`.

## `Effect.retry`

Retries a failing Effect according to a Schedule policy.

```funkscript
Effect.retry<A, E, R>(self: Effect<A, E, R>, policy: Schedule): Effect<A, E, R>
# or in pipeline:
self |> Effect.retry(policy)
```

Automatically re-executes an Effect upon failure until the schedule policy dictates termination. Can be called directly with `self` or data-last in a `|>` pipeline.

### Syntax-checked example

```funkscript
fetchWithRetry =
  apiCall
  |> Effect.retry(Schedule.exponential(Duration.millis(100)))
```

See also: `Schedule`, `Effect.repeat`.

## `Effect.runPromise`

Runs an Effect at the application boundary, returning a Promise.

```funkscript
Effect.runPromise<A, E>(effect: Effect<A, E, Never>): Promise<A>
```

Evaluates the Effect workflow to completion and resolves the resulting Promise with the success value. Only permitted in application entrypoints (`main`).

### Syntax-checked example

```funkscript
runMain = (mainProgram: Effect<Void>) =>
  Effect.runPromise(mainProgram)
```

See also: `Effect.runSync`.

## `Effect.runSync`

Synchronously executes an Effect that cannot fail and has no requirements.

```funkscript
Effect.runSync<A>(effect: Effect<A, Never, Never>): A
```

Executes an Effect synchronously. Throws if the Effect contains asynchronous fibers or unresolved failures. Only permitted in application entrypoints (`main`).

### Syntax-checked example

```funkscript
result = Effect.runSync(pureCalculation)
```

See also: `Effect.runPromise`.

## `Effect.scoped`

Provides a new Scope to an Effect and closes it upon completion.

```funkscript
Effect.scoped<A, E, R>(self: Effect<A, E, R | Scope>): Effect<A, E, R>
```

Creates an execution boundary for resources requiring deterministic cleanup (like files or sockets).

### Syntax-checked example

```funkscript
runScoped = (useTemporaryResource: Effect<Void, Never, Scope>) =>
  Effect.scoped(useTemporaryResource)
```

See also: `Effect.forkScoped`, `Layer.scoped`.

## `Effect.succeed`

Creates an Effect that succeeds immediately with the provided value.

```funkscript
Effect.succeed<A>(value: A): Effect<A>
```

Wraps a pure value in an Effect that succeeds synchronously without errors or dependencies.

### Syntax-checked example

```funkscript
pureValue = Effect.succeed(42)
```

See also: `Effect.fail`, `Effect.sync`.

## `Effect.sync`

Wraps a lazy, synchronous side effect into an Effect.

```funkscript
Effect.sync<A>(evaluate: () => A): Effect<A>
```

Defers execution of a synchronous function until the Effect is run, capturing any uncaught throws as defects.

### Syntax-checked example

```funkscript
computeValue = Effect.sync(() => 42)
```

See also: `Effect.succeed`, `Effect.tryPromise`.

## `Effect.timeout`

Enforces a maximum execution time on an Effect.

```funkscript
Effect.timeout<A, E, R>(self: Effect<A, E, R>, duration: Duration.Input): Effect<A, E | TimeoutError, R>
# or in pipeline:
self |> Effect.timeout(duration)
```

Aborts the Effect and fails with `TimeoutError` if it does not finish within the specified duration. Can be called directly with `self` or data-last in a `|>` pipeline. (Use `Effect.timeoutOption` for `Option<A>`.)

### Syntax-checked example

```funkscript
safeFetch = slowRequest |> Effect.timeout(Duration.seconds(3))
```

See also: `Duration`.

## `Effect.tryPromise`

Bridges an asynchronous Promise-based API into a typed Effect.

```funkscript
Effect.tryPromise<A>(evaluate: () => Promise<A>): Effect<A, UnknownError>
# or with error mapping:
Effect.tryPromise<A, E>({ "try": () => Promise<A>, "catch": (err: Unknown) => E }): Effect<A, E>
```

Safely converts external Promise calls into FunkScript Effects. Single-thunk calls map rejections to `UnknownError`; passing `{ "try", "catch" }` maps rejections into typed domain errors in the `E` channel.

### Syntax-checked example

```funkscript
fetchData = (url: String) =>
  Effect.tryPromise(() => loadRemote(url))
```

See also: `Effect`, `effect`.

## `error`

Declares a typed error schema backed by Schema.TaggedError.

```funkscript
error ErrorName = { field: Type, ... }
```

Defines a domain error with a discriminator `_tag` matching the error name. Reuse an existing record schema with `error ValidationError = FieldIssue`. Generic errors (`error Box<T extends String> = { ... }`) emit a typed `Box<T>` error and constructor. Every type parameter must be constrained to a runtime schema-backed type; unconstrained parameters are rejected so fields never silently validate with `Schema.Unknown`.

Because errors are typed values rather than unchecked runtime exceptions, they appear explicitly in the `E` channel of `Effect<A, E, R>` and can be matched by tag.

### Syntax-checked example

```funkscript
export error NotFound = { id: String }
export error Unauthorized = { reason: String }

lookup = (id: String) =>
  Effect.fail(NotFound({ id }))
```

See also: `fail`, `schema`, `Effect.catchTag`.

## `export`

Exports a binding, schema, error, service, or default value from the module.

```funkscript
export name = value
export schema Name = ...
export error Name = { ... }
export service Name = { ... }
export default expression
```

Exposes module members to other files. Supports both named exports (`export name = value`) and default exports (`export default expr`). All three named declarations share the `keyword Name [<T>] [tag] = body` shape.

### Syntax-checked example

```funkscript
export greet = (name: String) => "Hello, {name}!"
export schema User = { id: String, name: String }
export error ValidationError = { message: String }
export default greet
```

See also: `import`, `default`, `error`.

## `fail`

Constructs an Effect that fails with a recoverable typed error.

```funkscript
Effect.fail(error: E): Effect<Never, E, Never>
# in effect block:
_ <- Effect.fail(ErrorType(reason))
```

FunkScript eliminates unchecked exceptions, `throw`, and `try/catch`. All recoverable failures are modeled as typed values in the Effect `E` channel.

`fail` (or `Effect.fail`) produces an Effect that terminates execution along the error channel. Callers must handle the typed error exhaustively using `match`, `Effect.catchTag`, or `Effect.catch`.

### Syntax-checked example

```funkscript
findAccount = (id: String) =>
  match db.lookup(id)
    | Some(acc) => Effect.succeed(acc)
    | None => Effect.fail(AccountNotFound({ id }))
```

See also: `effect`, `error`, `Effect.succeed`, `Effect.catchTag`.

## `false`

Boolean literal representing falsehood.

```funkscript
false: Boolean
```

The primitive boolean value representing false.

### Syntax-checked example

```funkscript
isDone: Boolean = false
```

See also: `true`, `Boolean`.

## `from`

Specifies the module source in import and export declarations.

```funkscript
import { X } from "module"
```

Specifies the source file path or npm package name for `import` and `export { ... } from` statements.

### Syntax-checked example

```funkscript
import { Effect } from "effect"
```

See also: `import`, `export`.

## `HashMap`

Persistent immutable hash map data structure from Effect.

```funkscript
type HashMap<K, V>
```

Efficient immutable hash map with structural hashing and equality.

### Syntax-checked example

```funkscript
map = HashMap.make(["key", 42])
```

See also: `Record`, `HashSet`.

## `HashSet`

Persistent immutable set data structure from Effect.

```funkscript
type HashSet<A>
```

Efficient immutable collection of unique elements with structural hashing and equality.

### Syntax-checked example

```funkscript
set = HashSet.make(1, 2, 3)
```

See also: `HashMap`.

## `import`

Imports bindings, services, types, or schemas from another module.

```funkscript
import { Name } from "module"
```

Static ESM imports support named, default, namespace, side-effect-only, and type-only forms. Module specifiers must be non-interpolated strings.

### Syntax-checked example

```funkscript
import { Effect, Console, pipe } from "effect"
```

See also: `export`, `from`.

## `Int`

Refinement schema constraining numbers to 32-bit integers.

```funkscript
schema Int = Number |> Schema.int()
```

A refined numeric schema that validates numbers to be whole integers without fractional parts.

### Syntax-checked example

```funkscript
schema Age = Int |> Schema.between(0, 120)
```

See also: `Number`, `schema`.

## `isGreaterThan`

Typed greater-than comparison resolved from static operand type.

```funkscript
value |> isGreaterThan(target)
isGreaterThan(value, target)
```

Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isGreaterThan` or `DateTime.isGreaterThan`.

### Syntax-checked example

```funkscript
isAbove = (score: Number, minScore: Number) => score |> isGreaterThan(minScore)
```

See also: `isLessThan`, `isLessThanOrEqualTo`, `isGreaterThanOrEqualTo`, `between`.

## `isGreaterThanOrEqualTo`

Typed greater-than-or-equal comparison resolved from static operand type.

```funkscript
value |> isGreaterThanOrEqualTo(target)
isGreaterThanOrEqualTo(value, target)
```

Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isGreaterThanOrEqualTo` or `DateTime.isGreaterThanOrEqualTo`.

### Syntax-checked example

```funkscript
isPassed = (score: Number, passingScore: Number) => score |> isGreaterThanOrEqualTo(passingScore)
```

See also: `isLessThan`, `isLessThanOrEqualTo`, `isGreaterThan`, `between`.

## `isLessThan`

Typed less-than comparison resolved from static operand type.

```funkscript
value |> isLessThan(target)
isLessThan(value, target)
```

Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isLessThan` or `DateTime.isLessThan`.

### Syntax-checked example

```funkscript
isPast = (score: Number, deadline: Number) => score |> isLessThan(deadline)
isDirect = (score: Number, deadline: Number) => isLessThan(score, deadline)
```

See also: `isLessThanOrEqualTo`, `isGreaterThan`, `isGreaterThanOrEqualTo`, `between`.

## `isLessThanOrEqualTo`

Typed less-than-or-equal comparison resolved from static operand type.

```funkscript
value |> isLessThanOrEqualTo(target)
isLessThanOrEqualTo(value, target)
```

Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isLessThanOrEqualTo` or `DateTime.isLessThanOrEqualTo`.

### Syntax-checked example

```funkscript
isOk = (score: Number, maxScore: Number) => score |> isLessThanOrEqualTo(maxScore)
```

See also: `isLessThan`, `isGreaterThan`, `isGreaterThanOrEqualTo`, `between`.

## `js`

JavaScript and npm interop keyword for typed async interop.

```funkscript
res <- js promiseFn()
export js handler = (...) => ...
eff |> runPromise
```

Lifts JavaScript calls and Promises into Effects inside effect blocks (`res <- js promiseFn()`). Native throws and rejections become the typed `JsInteropError` channel. Declared nullable values become `Option<A>`; non-nullable values remain `A`. An `any`, `unknown`, or unresolved result becomes `Unknown`, preserving nullish values for schema validation. Exported JS functions return Promises (`export js handler`), as does `eff |> runPromise`.

### Syntax-checked example

```funkscript
fetchData = (url: String) => effect {
  res <- js fetch(url)
  result <- js res.json()
  => result
}
```

See also: `ts`, `effect`, `export`.

## `JSNullish`

A raw JavaScript value that can be null or undefined.

```funkscript
type JSNullish<A> = A | null | undefined
```

Record fields and React props of this type can be omitted. A standalone parameter still requires an argument. Match Some(value) for a present value and None for either absence. Use None(Null) and None(Undefined) for separate cases. Matching preserves the raw JavaScript representation.

### Syntax-checked example

```funkscript
show = (value: JSNullish<String>) =>
  match value
    | Some(text) => text
    | None(Null) => "null"
    | None(Undefined) => "undefined"
```

See also: `Option`, `Result`.

## `Layer`

Recipes for constructing, composing, and providing services.

```funkscript
type Layer<Out, Error = Never, In = Never>
```

A `Layer<Out, E, In>` specifies how to construct services `Out` given dependencies `In`. Layers enable modular dependency injection, memoization, parallel construction, and resource management.

### Syntax-checked example

```funkscript
export AppLive =
  UserRepoLive
  |> Layer.provide(DatabaseLive)
```

See also: `service`, `Layer.succeed`, `Layer.effect`.

## `Layer.effect`

Builds a Layer that constructs a service via an Effect.

```funkscript
Layer.effect<I, S, E, R>(tag: Context.Service<I, S>, build: Effect<S, E, R>): Layer<I, E, Exclude<R, Scope>>
```

Allows effectful setup (e.g. connecting to a database, reading config) and scoped resource management when instantiating a service.

### Syntax-checked example

```funkscript
export DbLive =
  Layer.effect(Database, effect {
    conn <- createConnection()
    => { query: (sql) => conn.execute(sql) }
  })
```

See also: `Layer`, `Layer.succeed`, `service`.

## `Layer.scoped`

Builds a Layer with managed lifecycle and resource cleanup.

```funkscript
Layer.effect<I, S, E, R>(tag: Context.Service<I, S>, build: Effect<S, E, R | Scope>): Layer<I, E, R>
```

Binds the constructed service to a `Scope` so it is automatically torn down when the layer is released. In Effect v4, `Layer.effect` manages `Scope` directly.

### Syntax-checked example

```funkscript
export PoolLive =
  Layer.scoped(ConnectionPool, acquirePool)
```

See also: `Layer`, `Layer.effect`, `Effect.scoped`.

## `Layer.succeed`

Builds a Layer that provides a service with a static implementation.

```funkscript
Layer.succeed<I, S>(tag: Context.Service<I, S>, implementation: S): Layer<I>
```

Supplies a pre-constructed service implementation directly without asynchronous setup.

### Syntax-checked example

```funkscript
export GreeterLive =
  Layer.succeed(Greeter, {
    greet: (name) => Effect.succeed("Hello " + name),
  })
```

See also: `Layer`, `Layer.effect`, `service`.

## `match`

Unified pattern matching and conditional branching construct.

```funkscript
match value
  | Pattern1 => result1
  | Pattern2 when guard => result2
  | _ => fallback
```

`match` is the sole branching construct in FunkScript, replacing `if`, `else`, and `switch`.

Features:

- Exhaustive structural pattern matching on tagged variants, literals, records, and arrays (via `ts-pattern`).
- External Effect tagged unions (`Route.union`, `Data.TaggedEnum`, etc.) match with unit tags (`Settings`) and record-payload constructors (`Article({ params })`, `Article({ params: { slug } })`).
- Compile-time exhaustiveness checking when the wildcard `_` arm is omitted.
- Subjectless boolean branching (`match | condition => expr | _ => default`).
- Pattern guards via `when` and or-patterns via `| A | B =>`.

### Syntax-checked example

```funkscript
schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

describe = (shape: Shape) =>
  match shape
    | Circle(r) when r <= 0 => "Degenerate circle"
    | Circle(r) => "Circle with radius {r}"
    | Rect(w, h) => "Rectangle of {w}x{h}"
```

### Similar constructs in other languages

#### [Rust](https://doc.rust-lang.org/book/ch06-02-match.html)

```rust
match shape { Shape::Circle(r) => ..., Shape::Rect(w, h) => ... }
```

Both are value-producing pattern matches and can require exhaustive cases. FunkScript adds ts-pattern-based record and array patterns, `when` guards, and subjectless boolean branches.

#### [Kotlin](https://kotlinlang.org/docs/control-flow.html)

```kotlin
when (shape) { is Circle -> ...; is Rect -> ... }
```

Kotlin `when` can be an expression and is exhaustive for suitable sealed or enum subjects. FunkScript uses one `match` form for value patterns and boolean conditions, with compiler diagnostics for non-exhaustive patterns.

#### [TypeScript](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)

```typescript
switch (shape.kind) { case 'circle': ... }
```

A discriminated-union `switch` narrows TypeScript types. Exhaustiveness is commonly made explicit with a `never` check; FunkScript's `match` checks supported patterns as part of compilation.

See also: `variant`, `when`, `schema`.

## `mut`

Declares a local mutable draft or mutable variable.

```funkscript
mut draft = initialValue
# or in pipeline:
value |> mut (draft) => draft.field = newValue
```

FunkScript bindings and data structures are immutable by default. The `mut` keyword enables explicit, controlled copy-on-write mutation backed by Mutative's `create(...)`.

Rules:

- Local reassignments are only permitted on `mut` bindings.
- Pipeline drafts (`|> mut (draft) => ...`) create isolated draft scopes.
- Top-level `mut` and closure-captured mutable mutation across fibers are prohibited.

### Syntax-checked example

```funkscript
addItems = (list: Array<String>, item: String) =>
  list |> mut (draft) =>
    draft.push(item)
```

### Similar constructs in other languages

#### [Rust](https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html)

```rust
let mut draft = value; draft.field = next;
```

Rust `mut` permits mutation through a mutable binding under ownership and borrowing rules. FunkScript `mut` uses an isolated copy-on-write draft and produces the updated value rather than mutating shared input in place.

#### [JavaScript / TypeScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax)

```typescript
const next = { ...value, field: nextField };
```

JavaScript object spread creates a shallow copy. FunkScript record updates support nested paths and lower deep updates to Mutative structural sharing.

See also: `record`, `|>`.

## `Never`

The bottom type representing values that never occur.

```funkscript
type Never
```

Uninhabited type used for functions that never return, effects that cannot fail (`Effect<A, Never>`), or unreachable branches in exhaustive pattern matching.

### Syntax-checked example

```funkscript
unreachable = (x: Never): Never => x
```

See also: `Unknown`, `Void`.

## `None`

Represents the absence of a value in an Option.

```funkscript
Option.none(): Option<Never>
```

Represents an empty `Option` container, replacing `null` and `undefined`.

### Syntax-checked example

```funkscript
emptyVal = Option.none()
```

See also: `Option`, `Some`.

## `NonEmptyString`

Refinement schema validating strings with length greater than zero.

```funkscript
schema NonEmptyString = String |> Schema.nonEmptyString()
```

Guarantees at compile and run time that a string contains at least one character.

### Syntax-checked example

```funkscript
schema Username = NonEmptyString
```

See also: `String`, `schema`.

## `not`

Logical negation operator (!).

```funkscript
not expression
```

Inverts a `Boolean` expression. Evaluates to `true` if the expression is `false`, and `false` otherwise. FunkScript uses `not` instead of `!`.

### Syntax-checked example

```funkscript
isEmpty = (list: Array<String>) => not (list.length > 0)
```

See also: `and`, `or`.

## `Number`

Double-precision IEEE 754 floating point and integer numeric primitive.

```funkscript
type Number
```

Represents all numbers in FunkScript, including floating-point values and integers. Can be refined to integers via `Int` schema.

### Syntax-checked example

```funkscript
count: Number = 42
ratio: Number = 3.14159
```

See also: `Int`, `String`, `Boolean`.

## `Option`

Data type modeling the presence or absence of a value.

```funkscript
type Option<A> = Some<A> | None
```

Domain absence can be represented with Effect `Option<A>`, containing `Some(value)` or `None`. At JavaScript boundaries, `JSNullish<A>` represents raw nullish values; convert explicitly when an Option is needed.

### Syntax-checked example

```funkscript
findUser = (id: String): Option<User> =>
  match id
    | "1" => Option.some({ id: "1", name: "Ada" })
    | _ => Option.none()
```

### Similar constructs in other languages

#### [Rust](https://doc.rust-lang.org/std/option/enum.Option.html)

```rust
Option<User> = Some(user) | None
```

Rust's standard `Option<T>` has the same present-or-absent shape. FunkScript uses Effect `Option` values and provides explicit adapters for JavaScript nullish values at interop boundaries.

#### [TypeScript](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)

```typescript
User | undefined;
```

A TypeScript union can represent absence but does not provide the `Some`/`None` constructors or pattern-matching shape. FunkScript keeps domain absence distinct from raw `null` and `undefined` values.

See also: `Some`, `None`, `Result`.

## `or`

Logical short-circuit disjunction operator (||).

```funkscript
expr1 or expr2
```

Evaluates to `true` if either `Boolean` operand is `true`. Short-circuits if the left operand is `true`. FunkScript requires `Boolean` operands for `or` and uses the English word `or` instead of `||`.

### Syntax-checked example

```funkscript
schema User = { isAdmin: Boolean, isOwner: Boolean }

canProceed = (user: User) =>
  user.isAdmin or user.isOwner
```

See also: `and`, `not`.

## `par`

Executes tasks in parallel using structured fork-join concurrency.

```funkscript
par (concurrency?) {
  a <- taskA
  b <- taskB
  => { a, b }
}
```

Delimits a structured concurrency block that runs all bound tasks in parallel. Plain `par` starts all tasks concurrently. Use `par (2)` to run at most two at a time. Compiles to `Effect.all(..., { concurrency })`.

### Syntax-checked example

```funkscript
export fetchBoth = (id: String) => par {
  user <- fetchUser(id)
  orders <- fetchOrders(id)
  => { user, orders }
}
```

### Similar constructs in other languages

#### [JavaScript / TypeScript](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all)

```typescript
const [user, orders] = await Promise.all([fetchUser(), fetchOrders()]);
```

`Promise.all` starts Promise work together and waits for all results. FunkScript `par` uses Effect structured concurrency, supports an explicit concurrency limit, and returns a typed Effect.

See also: `effect`, `Effect.all`.

## `pipe`

Chains values through functions from left to right.

```funkscript
pipe(value, f1, f2, ...): Result
```

Utility function for data-first function composition. In FunkScript, the `|>` pipeline operator is preferred syntax and compiles down to `pipe` calls.

### Syntax-checked example

```funkscript
res = pipe(
  5,
  (n) => n * 2,
  (n) => n + 1
)
```

See also: `|>`.

## `record`

Declares an immutable record schema or constructs an immutable record.

```funkscript
schema Name = { field: Type }
# or expression:
{ key: value, ...spread, path.nested: value }
```

FunkScript records are deeply immutable by default.

Record updates support shallow spread (`{ ...user, age: 37 }`) and deep nested dot-path updates (`{ ...order, shipping.carrier: "DHL" }`). Deep updates compile to Mutative's structural-sharing `create(...)` to guarantee both performance and purity without manual nested spreads.

### Syntax-checked example

```funkscript
export schema User = {
  id: String
  name: String
  address: { city: String, zip: String }
}

updateCity = (user: User, newCity: String) =>
  { ...user, address.city: newCity }
```

See also: `schema`, `mut`, `variant`.

## `Record`

Dictionary map of keys to values.

```funkscript
type Record<K, V>
```

Key-value dictionary mapping string keys to values of type `V`.

### Syntax-checked example

```funkscript
scores: Record<String, Number> = { alice: 100, bob: 95 }
```

See also: `HashMap`, `record`, `Array`.

## `Ref`

Fiber-safe concurrent mutable reference cell.

```funkscript
type Ref<A>
```

Effect's primitive for shared, concurrent state across fibers. All read and write operations (`Ref.get`, `Ref.set`, `Ref.update`) return Effects, ensuring atomic and lock-free thread safety.

### Syntax-checked example

```funkscript
incrementCounter = effect {
  counterRef <- Ref.make(0)
  _ <- Ref.update(counterRef, (n) => n + 1)
  current <- Ref.get(counterRef)
  => current
}
```

See also: `effect`, `Effect`.

## `RegExp`

A JavaScript regular expression.

```funkscript
/pattern/flags
```

Use a regex with String.split, String.replace, String.match or a test pipeline. Escape a delimiter with a backslash.

### Syntax-checked example

```funkscript
digits: RegExp = /^[0-9]+$/
```

See also: `String`, `test`.

## `Result`

A value representing either success or failure.

```funkscript
type Result<A, E> = Success<A, E> | Failure<A, E>
```

Use `Result.succeed(value)` and `Result.fail(error)` when success and failure must remain available as data.

### Syntax-checked example

```funkscript
divide = (a: Number, b: Number): Result<Number, String> =>
  match
    | b #= 0 => Result.fail("Division by zero")
    | _ => Result.succeed(a / b)
```

See also: `Option`, `Effect`.

## `Schedule`

Recurrence policy defining repetition and retry behavior.

```funkscript
type Schedule<Out, In = Unknown, Error = Never, Env = Never>
```

Configures delays, intervals, exponential backoffs, and iteration bounds for `retry` and `repeat`.

### Syntax-checked example

```funkscript
policy = Schedule.exponential(Duration.millis(100)) |> Schedule.upTo({ times: 5 })
```

See also: `Effect.retry`, `Effect.repeat`, `Duration`.

## `schema`

Unified declaration and inline expression for record shapes, tagged unions, refinements, runtime schema expressions, and type signatures.

```funkscript
schema Name = { field: Type, optional: Option<Type> }
# or tagged union:
schema Name = | CaseA | CaseB(v: Type)
# or runtime schema expression:
schema Name = Route.union({ ... })
# or inline anonymous schema:
schema { field: Type }
```

Declares data models backed by Effect Schema and `Data.TaggedEnum`, or creates inline anonymous runtime schemas (`schema { ... }`, `schema A | B`, `schema Array<T>`) in expression position.

Data schema fields declared with `Option<T>` decode missing, null, or undefined input to a real Effect `Option`; encoding `None` omits the field. Decoding is explicit. `SchemaInput<Name>` describes the encoded JavaScript input type without decoding it. A generic data record produces a schema factory: pass one runtime schema per type parameter; field defaults are applied during decoding. A monomorphic tagged union (including recursive and mutually recursive tagged unions via `Schema.suspend`) produces a `Schema.TaggedUnion` companion. Use `decodeSync(Name, input)` for synchronous decoding. A non-recursive, unconstrained generic tagged union produces a schema factory that accepts one schema per type parameter; recursive and constrained generic tagged unions remain type-only at runtime. A call expression body such as `schema AppRoute = Route.union({ ... })` binds the runtime Effect Schema value (verified against `Schema.Top`) while deriving `typeof Name.Type` so downstream schemas can reference it as a runtime decoder. Records and tagged unions with `Effect<A, E, R>` fields validate data fields fully and guard Effect fields with `Effect.isEffect`. A record containing a function callback is a compile-time contract with generated checked-callback decoders where supported.

### Syntax-checked example

```funkscript
export schema Order = {
  id: String
  note: Option<String>
}

parseOrder = (raw: Unknown) =>
  raw |> decode(Order)
```

### Similar constructs in other languages

#### [TypeScript](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)

```typescript
type User = { id: string; name: string };
```

A TypeScript type or interface describes values to the compiler but does not validate untrusted data at runtime. FunkScript data schemas also produce Effect Schema decoders for explicit runtime validation, subject to the documented partial-feature limits.

#### [Rust](https://doc.rust-lang.org/book/ch06-01-defining-an-enum.html)

```rust
enum Shape { Circle(f64), Rect { width: f64, height: f64 } }
```

Rust enums and structs define algebraic data shapes at compile time. FunkScript tagged variants provide a similar modeling shape and can additionally emit runtime Effect Schema support for supported declarations.

See also: `record`, `variant`, `error`, `SchemaInput`.

## `SchemaInput`

The encoded input type of a named runtime schema.

```funkscript
SchemaInput<SchemaName>
```

Describes values before schema decoding. Defaulted schema fields can be omitted in this type; defaults and validation only run when the schema is explicitly decoded.

### Syntax-checked example

```funkscript
schema Props = { name: String = "guest" }
export show = (props: SchemaInput<Props>) => props
```

See also: `schema`, `Option`.

## `service`

Declares a dependency-injected service interface.

```funkscript
service ServiceName = { methodName: (param: Type) => Effect<Success, Error> }
```

Defines a service contract that compiles to an Effect `Context.Service` tag. Generic services (`service Repo<T> = { ... }`) also emit a `Repo<T>` shape type for typed parameters and `Repo.Service` for the untyped shape. Direct calls such as `Repo.find(...)` are rejected: bind the service and pass it to a typed helper.

Calls to service methods (such as `UserRepo.find(id)`) inside `effect` blocks automatically resolve the service from Context and track its dependency in the Effect `R` channel. Use `Service { ... }` for a ready implementation or `Service { effect { ... } }` for construction that needs to run an Effect in the layer's scope.

### Syntax-checked example

```funkscript
export service UserRepo = {
  find: (id: String) => Effect<User, NotFound>
  save: (user: User) => Effect<Void>
}

export UserRepoLive = UserRepo {
  find: (id) => Effect.succeed({ id, name: "Ada" })
  save: (user) => Effect.void
}
```

### Similar constructs in other languages

#### [TypeScript](https://www.typescriptlang.org/docs/handbook/2/objects.html)

```typescript
interface UserRepo {
  find(id: string): Promise<User>;
}
```

An interface describes the service shape. FunkScript's `service` also creates an Effect Context tag, and implementations are assembled with Layers so requirements are tracked in the Effect environment.

#### [Rust](https://doc.rust-lang.org/book/ch10-02-traits.html)

```rust
trait UserRepo { fn find(&self, id: Id) -> Result<User, Error>; }
```

A Rust trait is a useful shape-level comparison. FunkScript services are runtime Effect dependencies, provided through Context and Layer rather than Rust trait dispatch or ownership.

See also: `Layer`, `Context`, `effect`, `Effect`, `js`.

## `Some`

Constructs an Option containing a defined value.

```funkscript
Option.some<A>(value: A): Option<A>
```

Represents the presence of a value in an `Option` container.

### Syntax-checked example

```funkscript
hasName = Option.some("Ada")
```

See also: `Option`, `None`.

## `String`

UTF-16 text string primitive type.

```funkscript
type String
```

Double-quoted strings interpolate expressions in braces. Escape literal braces as `\{` and `\}`. Backtick templates support multiple lines.

### Syntax-checked example

```funkscript
greeting: String = "Hello, FunkScript!"
placeholder: String = "Use \{name\} here."
```

See also: `NonEmptyString`, `Number`, `Boolean`, `tagged-template`.

## `tagged-template`

Pass template segments and interpolated arguments to a callable tag.

```funkscript
tag`text ${value}`
tag<Row>`text ${value}`
```

Backtick templates can span multiple lines. A tag receives the string segments and raw interpolated values, so the tag's signature determines the accepted arguments and result. Generic tags accept type arguments before the opening backtick. See [tagged templates](../language-rules/#tagged-templates) for a parameterized SQL example.

### Syntax-checked example

```funkscript
import { SqlClient } from "effect/sql"

export findUser = (id: Number) => effect {
  sql <- SqlClient.SqlClient
  => rows <- sql<{ id: Number }>`SELECT id FROM users WHERE id = ${id}`
}
```

See also: `String`, `effect`.

## `tailrec`

Check direct tail recursion and compile it to a loop.

```funkscript
tailrec name = (arguments) => body
```

Return each self-call directly. Move pending work into accumulator arguments. Each iteration gets fresh bindings and uses constant call-stack space.

### Syntax-checked example

```funkscript
tailrec count = (n: Number, total: Number): Number =>
  match
    | n <= 0 => total
    | _ => count(n - 1, total + 1)
```

See also: `match`, `when`.

## `test`

Check a string against a regular expression.

```funkscript
text |> test(pattern)
```

Returns a Boolean. Each test starts at index zero and leaves the original expression unchanged, including with g or y flags.

### Syntax-checked example

```funkscript
isWord = (text: String) => text |> test(/^\w+$/i)
```

See also: `RegExp`.

## `true`

Boolean literal representing truth.

```funkscript
true: Boolean
```

The primitive boolean value representing true.

### Syntax-checked example

```funkscript
isEnabled: Boolean = true
```

See also: `false`, `Boolean`.

## `ts`

TypeScript escape hatch for complex declarations, expressions, and types.

```funkscript
schema Dict = ts { Record<string, unknown> }
schema Position = ts { import('vscode-languageserver').Position }
```

Embeds verbatim TypeScript in a balanced `ts { ... }` block without expanding FunkScript's core grammar. Useful for generics, utility types, and third-party library types.

### Syntax-checked example

```funkscript
schema Options = {
  metadata: ts { Record<string, unknown> }
}
```

See also: `js`, `schema`.

## `Unknown`

The type-safe counterpart of any; represents an uninspected value.

```funkscript
type Unknown
```

Top type representing values whose type is not statically known (e.g. from external API payloads). Must be narrowed via `raw |> decode(TargetSchema)` or `match` before access.

### Syntax-checked example

```funkscript
export schema User = { id: String, name: String }

parsePayload = (raw: Unknown) =>
  raw |> decode(User)
```

See also: `Never`, `schema`.

## `UUID`

Refinement schema validating RFC 4122 compliant UUID strings.

```funkscript
schema UUID = String |> Schema.UUID
```

Validates and types canonical UUID strings (such as `123e4567-e89b-12d3-a456-426614174000`).

### Syntax-checked example

```funkscript
userId: UUID = UUID("550e8400-e29b-41d4-a716-446655440000")
```

See also: `String`, `schema`.

## `variant`

Declares a tagged union variant constructor within a schema.

```funkscript
schema TypeName =
  | VariantA(param: Type)
  | VariantB
```

Declares a variant case of a discriminated union algebraic data type.

Under the hood, variants compile to Effect `Data.TaggedEnum`. Monomorphic unions also emit a `Schema.TaggedUnion` companion. Use `decodeSync(Name, input)` for synchronous decoding. Non-recursive, unconstrained generic unions emit a schema factory that accepts one schema per type parameter. Recursive and constrained unions remain type-only at runtime. Each variant can be instantiated directly as a constructor function (e.g. `Circle(10)`) or constant (`None`) and pattern-matched exhaustively with `match`.

### Syntax-checked example

```funkscript
export schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

area = (s: Shape) =>
  match s
    | Circle(r) => Math.PI * r * r
    | Rect(w, h) => w * h
```

See also: `schema`, `match`, `error`.

## `Void`

Void type and value representing the absence of meaningful data.

```funkscript
type Void
```

Used as the canonical void type and discard return value in FunkScript (e.g. '=> Void' or 'Effect<Void>'). Compiles cleanly to TypeScript void.

### Syntax-checked example

```funkscript
logInfo = (msg: String): Effect<Void> => effect {
  _ <- Console.log(msg)
  => Void
}
```

See also: `Unknown`, `Never`, `effect`.

## `when`

Pattern match guard condition within a match arm.

```funkscript
| Pattern when condition => result
```

Adds a boolean predicate to a `match` arm. The arm matches only if both the structural pattern matches and the `when` condition evaluates to `true`.

### Syntax-checked example

```funkscript
categorizeAge = (age: Number) =>
  match age
    | a when a < 13 => "child"
    | a when a < 20 => "teen"
    | _ => "adult"
```

See also: `match`.
