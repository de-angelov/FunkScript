# Changelog

## Unreleased

## 0.6.4

- [View the published package](https://www.npmjs.com/package/funkscript/v/0.6.4).

## 0.6.3

- Add expression-backed runtime schemas (`export schema AppRoute = Route.union({ ... })`,
  verified against `Schema.Top`) and member-access runtime schemas (`AppRoute.Home`) so
  library-constructed Effect schemas compose natively inside FunkScript records and tagged unions.
- Add inline anonymous schema expressions (`schema { ... }`, `schema A | B`, `schema Array<T>`)
  for Effect HTTP, SQL, and UI boundaries.
- Emit runtime `Schema.TaggedUnion` + `Schema.suspend` codecs for monomorphic recursive and
  mutually recursive tagged unions, and `Effect.isEffect` partial runtime codecs for
  `Effect<A, E, R>` fields in records and tagged unions.
- Support record-payload constructor patterns (`Article({ params })`,
  `Article({ params: { slug } })`) and fix `OrPattern` destructuring on external Effect
  tagged unions.
- Flag raw `Schema.Struct`, `Schema.Union`, `Schema.TaggedStruct`, and `Schema.TaggedUnion`
  calls under `funkscript check --idiomatic`.
- Report actionable `FS_UNHANDLED_NULLISH` diagnostics when matching raw `T | null | undefined`
  values with `Some`/`None` patterns, and generalize `banShadowing` exclusions to piped `par`
  destructuring binds.

## 0.6.2

- [View the published package](https://www.npmjs.com/package/funkscript/v/0.6.2).

## 0.6.1

- [View the published package](https://www.npmjs.com/package/funkscript/v/0.6.1).

## 0.6.0

- **Breaking change** — Use `|> runPromise` and `|> runSync` without empty
  parentheses. This also applies to the qualified Effect runners.
- **Breaking change** — Use `times` for the retry limit in
  `retry({ backoff: "100 millis", times: 3 })`. The `max` alias was removed.
- Preserve user-defined runner and retry functions in pipelines. Both checkers
  now track scoped resources through or-patterns.

- Add `rules.banShadowing` to reject inner value bindings that reuse an outer
  binding name. It is enabled by default; set `rules.banShadowing` to `false`
  in `funkscript.config.fun` to allow shadowing.

## 0.5.0

- **Breaking change** — Removed the built-in comparison names `lessThan`,
  `lessThanOrEqualTo`, `greaterThan` and `greaterThanOrEqualTo`. Use
  `isLessThan`, `isLessThanOrEqualTo`, `isGreaterThan` and
  `isGreaterThanOrEqualTo` with the same argument order.
- **Breaking change** — Removed generated `NameFromUnknown` helpers and
  `compiler.exportFromUnknown`. Import the schema and use `decodeSync(Name, input)`
  in FunkScript or `Schema.decodeUnknownSync(Name)(input)` in TypeScript.
- Respect user-defined functions and imports that share names with
  comparisons, codec helpers, `Brand` or built-in constructors.
- Editor indexing and navigation now recognize `.fun` and `.funx` as
  FunkScript sources. Rename legacy `.funs` files to `.fun`.

## 0.4.0

- **Breaking change** — Removed `InteropSchema` and the four `decodeUnknown*`
  aliases from `funkscript/zod`. Import `Schema` from `effect` and use
  `Schema.decodeUnknownEffect`, `Schema.decodeUnknownSync`,
  `Schema.decodeUnknownPromise` or `Schema.decodeUnknownResult` on the
  schema returned by `fromZod`.
- Use `raw |> decodeSync(User)` for synchronous validation. The compiler
  rejects direct repeated decoding of typed JS parameters and invalid codec
  argument counts. Private `NameFromUnknown` helpers are emitted on demand.
  Set `compiler.exportFromUnknown` to `false` to do the same for exports.

- Share a record schema between tagged errors with `error ValidationError = FieldIssue`.
  Each error retains its own tag and reuses the record's field validators.

- **Breaking change** — Reject missing runtime field decoders instead of
  accepting unchecked inputs. Tagged unions containing static contracts
  retain their constructors and types without an unsafe decoder.
- Match fields derived with `map(JSNullish)` or `map(NullishOr)` directly,
  including through literal `pick` and `omit` projections and re-exports.
  This also works for records from `fromTs`, `fromZod` and `fromValibot`.

- Preserve qualified Effect decoders such as `Schema.Trim` in schema
  pipelines and record fields so checks run on the decoded value.
- Derive fields with `map(NullOr)`, `map(UndefinedOr)`, `map(NullishOr)`
  and `map(JSNullish)`. Only the last also makes required keys optional.
- Derive Effect structs from plain Zod and Valibot objects with `pick`,
  `omit` and field maps. Project before adding whole-object rules or defaults.

- **Breaking change** — Remove legacy TypeScript schema adapter spellings
  `schema User = from ts<UserProfile>`, `schema User = fromTs<UserProfile>`,
  and `ts schema User = UserProfile`. Derive schemas with
  `User = fromTs(UserProfile)` after
  `import { fromTs } from "funkscript/schema"`. The removed forms now fail
  with an actionable diagnostic pointing to the canonical syntax.
- Exported `fromTs` schemas expose their generated TypeScript types to
  TypeScript tooling. With a type view or the TypeScript 7 content mapper,
  consumers can use `import type { User } from "./model.fun"`.

## 0.3.0

- **Breaking change** — Replace `JSOptional<T>` with `JSNullish<T>`. A direct
  `JSNullish<T>` record field or React prop can now be omitted. For a required
  schema key that accepts nullish values, use `field: T |> NullishOr`.
  Match fields ending in `NullishOr` directly with `Some` and `None`.
  Standalone function parameters keep their arity.
- **Breaking change** — Replace `name?: String` with `name: String |> optionalKey`
  and `bio?: JSNullish<String>` with `bio: JSNullish<String>`.
- **Breaking change** — Match raw `JSNullish<T>` values with `Some(value)` and
  `None`, or distinguish `None(Null)` from `None(Undefined)`. The compiler
  rejects `Success` and `Failure` on these values. Effect, Result and tagged
  union patterns are unchanged.
- Use `pick`, `omit` and `map(optionalKey)` directly in schema pipelines, as in
  `schema Patch = Profile |> omit(["id"]) |> map(optionalKey)`.
  Explicit `mapFields` remains supported.

## 0.2.41

- Derive record schemas with `mapFields` in schema pipelines. For example,
  `schema Patch = Editable |> mapFields(map(optionalKey))` makes each field
  optional while keeping its validator.

- Inline arrows can return shorthand records directly, as in
  `(name, email) => { name, email }`. Parenthesized records still work.
  The formatter removes unnecessary parentheses around record returns,
  including spreads and records with explicit fields.

## 0.2.40

- Top-level uppercase bindings made with `fromZod` and `fromValibot` now
  provide the decoded type alongside the validator. A schema created with
  `User = fromTs(UserType)` also supports direct synchronous calls like
  `User(input)`. Use `input |> decode(User)` for Effect-based validation.

## 0.2.39

- Import `fromTs`, `fromZod` and `fromValibot` together from
  `funkscript/schema`. Write `User = fromTs(UserType)` with a type-only
  import of `UserType`. The compiler derives the schema at build time.
  The shared module also provides `toZod` and `toValibot`. Existing
  schema declarations, adapter paths and Valibot names still work.

## 0.2.38

- The default authoring skill and agent guide now cover pure domain
  decisions, session and request states, partial updates, safe effect
  sequencing and tests for application invariants.

- `JSNullish` matches now infer field types through nested schemas,
  immutable aliases, destructured bindings and parameters, and effect
  binds with a known success type, including `Effect.succeed`.

- Inline service implementations now infer `JSNullish` fields from the method
  signature, including fields from imported schemas. You can write
  `match fields.title` directly in record and effect layers.

## 0.2.37

- The Playground restores updated presets for untouched examples, preserves
  drafts, and uses the correct TypeScript mode for hovers and diagnostics.
- Checked callbacks on typed Effect contracts preserve decoded arguments and
  results. The checker rejects explicit `undefined` for exact optional keys.
- String interpolation consistently rejects unknown and nested composite values.
  Effect block formatting preserves comments after the closing brace.
- Git baseline checks include local TypeScript dependencies. CLI type checking
  honors authoring policy, and formatting respects bare-pipeline rules.

- Member hovers reuse exported type aliases from imported project modules,
  keeping generic return types such as UI element message unions compact.
- The Playground uses package declarations to show inferred hover types for
  Effect programs, schemas, pattern matches, and JSX.
- Five new runnable examples are available in the Playground and linked from the
  homepage.

## 0.2.36

- Inferred function hovers reuse visible type aliases, drop inline import
  qualifiers, and spell Effect's `Option`/`Result` types in FunkScript style.
- Hovering members, record keys, imports, comments, strings, or TypeScript
  escape code no longer shows banned-keyword or banned-symbol warnings for
  valid text.
- The Playground shows inferred TypeScript symbol signatures and documentation
  on hover.

## 0.2.35

- Set `rules.allowEffectReturnBind: false` in `funkscript.config.fun` to require
  separate bind and return statements in Effect blocks. The combined
  `=> name <- operation()` shorthand remains enabled by default.

## 0.2.34

- Interpolating a renderer result that may be asynchronous now suggests resolving
  the HTML with a `js` binding inside an Effect. The JSX fixture covers both
  synchronous and promised HTML.
- Named record schemas support optional keys such as `bio?: JSNullish<String>`
  and preserve the distinction between omitted, null, and undefined values.
- The in-place mutation check distinguishes arrays from typed APIs with methods
  such as `push`, including lowercase aliases for Effect's router.
- Inlay hints reuse TypeScript programs and refresh when dependency buffers or
  workspace files change. The editor offers quick fixes for redundant `let`
  and `const` keywords.

## 0.2.33

- The formatter preserves quoted record keys, including HTTP header names and
  literal keys containing dots, in expressions, schemas, and record types.
- `funkscript fmt --explain-pipelines` reports skipped rewrites and their
  source locations to stderr. Formatting also avoids redundant parsing and
  type analysis when no stage can be rewritten.
- The language server reuses pipeline inference for unchanged FunkScript source
  and refreshes it when local dependencies change on disk or in open buffers.
- Runtime schemas can combine existing local errors and preserve their classes,
  tags, and payloads. Matches over imported error unions remain exhaustive.
- Lowercase primitive types have structured CLI repair edits and editor quick
  fixes. The scaffolded agent skill explains type-only and runtime error
  unions.

## 0.2.32

- **Breaking:** `+` rejects implicit string conversion, including in Effect blocks.
  Replace `"Count: " + n` for a number with `"Count: {n}"`.
- String interpolation rejects composite values (`FS_STRING_CONVERSION`) instead of
  printing `[object Object]`; interpolate `String`, `Number`, or `Boolean` fields or use
  an explicit formatter such as Effect `Formatter.format` or `Inspectable.toStringUnknown`.
- The browser playground can run an exported `main`, display logs and results,
  and stop a running program.
- `funkscript fmt` parenthesizes record-returning arrow bodies (`=> ({ ... })`)
  instead of emitting an invalid braced function body.
- Pipeline inference resolves companions for branded primitive intersections and
  Effect-subtype receivers such as SQL `Statement`; string, numeric-comparison,
  and boolean validators reuse the inferred pipeline facts so bare stages such as
  `(text |> length) < 8` check correctly.
- Positional patterns over imported tagged-union variants destructure by field
  name, including variants with mixed payload types and re-exports.
- The in-place mutation rule allows namespace/class-rooted calls such as
  `Router.push(...)` and `AppNavigation.Home.push()`, while still flagging
  mutations on data receivers.
- Explicit `Void` unit expressions and `Void` match arms no longer trigger
  `UNHANDLED_NULLISH`.
- Lowercase primitive type names such as `never` report the expected PascalCase
  spelling (`Never`) and continue to be rejected.
- Newly scaffolded projects receive the current FunkScript authoring skill.

## 0.2.31

- Type checking now warns with `FS_REQUIRE_CHECKED_CALLBACKS` when a callback-bearing
  contract declaration has no generated checked decoder, including the unsupported reason.
  The new `rules.requireCheckedCallbacks` setting defaults to `"warning"` and accepts
  `"error"` or `"off"` for projects that want to reject unchecked callback boundaries.
- `funkscript/callback` now includes `checkedPromise`, caches wrappers weakly by callback and
  schema identity, and the generated `NameDecodeChecked` decoder supports mixed
  sync/Void/Promise/Effect callbacks, optional `Option` callback fields, defaulted data fields,
  rest callback parameters, literal unions, `Array`/`ReadonlyArray` and `Record` containers,
  richer tagged-union payloads, and local/imported data schemas including refinements. Generated
  adapters reuse their schemas so repeated decodes retain wrapper identity.

## 0.2.30

- Valibot interoperability now supports asynchronous decoding in both directions. `toValibotSchema` delegates to the original Effect decoder, preserving checks, transformations and defaults. It returns a validation pipeline, so migrate code that inspects native Valibot object or variant metadata. See the [migration guide](docs/interop-valibot.md).

- Added `check --against <git-ref>` to review public API changes, Effect error channels and new interop escapes. Use `--accept-change` to acknowledge reviewed findings.

- Added twelve optional authoring checks including `noOrDie` and `noSwallowedErrors`, `rules.strict` and per-rule severity. `config rules` reports severity and repair guidance for coding agents.

- Added grouped project configuration and `config show`. Use `config rules --file src/main.fun --json` for file-specific agent guidance.
- Match depth now defaults to two levels, including in `tailrec` functions. Set `rules.maxMatchDepth` to `1` for the previous strict limit or `0` for unlimited nesting.

- Added the reserved keyword `tailrec` for checked direct tail recursion. The compiler emits a loop or reports `FS_NON_TAIL_RECURSION`. Rename existing bindings called `tailrec`.

- Added JavaScript regex literals, `RegExp` annotations, repeatable `text |> test(pattern)` checks and `FS_INVALID_REGEX` diagnostics. See [the example](examples/regex.fun).

## 0.2.29

- The CLI starter now demonstrates pipelines, and new projects include instructions for coding agents.
- Added a typed recovery example and guides to the Bun and Node.js login applications.
- For projects scaffolded with 0.2.28, use `npm run run` to start the app. New starters use `npm start`.

## Earlier history

- The generated agent skill now spells out pipeline-first design, when to use
  bare versus qualified companion stages, and keeping one runtime boundary per
  handler. It also documents a boundary-decoding recipe: model raw payloads with
  `Option<Unknown>` fields, decode once with `Schema.decodeUnknownOption`,
  normalize and validate purely, then perform effects on typed values.
- Bare pipeline stages resolve `ReadonlyArray` receivers to the `Array`
  companion, and ambiguity diagnostics are concise and receiver-aware: they
  point out when a known receiver type matches specific companions, suggest
  common qualified examples for unproven receivers, and keep the nullable-lift
  hint only when the receiver can be nullish.
- Scope-free effect blocks emit `Effect.gen` without a redundant `Effect.scoped`
  wrapper, and effect-returning functions whose body becomes scope-free flatten
  to `Effect.fn("name")(function* (...) { ... })`. Effects that require a
  `Scope` stay wrapped, and nested scopes elide without disturbing surrounding
  declarations.
- Defaulted record fields lower to `withDefault(value, fallback)` from
  `funkscript/runtime` instead of a temporary binding, unary operators omit
  redundant parentheses, and generator bodies use two-space indentation with
  aligned closing braces.
- Service layers use the plain `Layer` import unless a user binding or import
  already owns that name, in which case the `$funscriptServiceLayer` alias is kept.
- Generated default bindings use readable names (`props$className`,
  `props$className$raw`), binary expressions add parentheses only where
  precedence or associativity requires them, and `as const` is omitted when an
  annotated binding already supplies the literal type.
- Emitted TypeScript keeps nested constructs readable: multiline record literals
  use one entry per line, and pipeline, match, and statement continuations are
  indented relative to their statement. String, template, and JSX text contents
  are preserved.
- Defaulted props in a `.funx` component whose parameter is `SchemaInput<Props>`
  for a local or imported record schema are lowered to defaulted field reads,
  matching React's `undefined` semantics. Field reads emit directly instead of
  rebuilding the props object. `withDefaults` remains for forwarded props.
- Generated modules import `fromNullishOr`, `fromNullishOrElse`, and `optionTry`
  from the new `funkscript/runtime` entry point instead of inlining a copy of each
  helper into every file.
- Emitted TypeScript is closer to the source: `Effect<A>` omits unused `never`
  channels, runtime helpers reference `Option.Option` instead of inline
  `import()` types, error constructors use a named argument type with a readable
  signature, and generic arrows no longer carry a stray TSX comma outside `.tsx`.
- Language server hover and inlay hints reuse compile results while a document and
  its imports are unchanged, and one module index now serves all source-level
  compiler rules per check run.
- The Vitest worker cap is configurable with `FS_TEST_WORKERS` and defaults to 4
  outside CI, so suites that spawn the native TypeScript 7 compiler no longer
  exhaust memory on development machines.
- A guard test keeps examples and fixtures on the canonical braced `error`/`service`
  declarations removed under the Strict Zero-Alias policy.

- The CLI, editor integration, project configuration, and public plugin
  identifiers now use the FunkScript spelling throughout. The package installs
  a single `funkscript` command. Projects upgrading should use
  `funkscript.config.fun`, the `funkscript.` VS Code settings prefix, and
  `funkscriptPlugin` for the Vite plugin. Regenerate type views and build output.
- `schema`, `error`, and `service` now share one declaration shape:
  `keyword Name [<T>] [tag] = body`. Error and service declarations accept a
  braced body (`error NotFound = { id: Number }`,
  `service Greeter = { greet: ... }`). The legacy `error Name(...)` and indented
  `service Name` bodies were removed under the Strict Zero-Alias policy and now
  fail with a diagnostic that shows the canonical form. Type
  parameters work on all three: generic errors emit a typed constructor and
  interface, and generic services emit a shape interface plus a typed alias for
  parameter annotations. Generic error type parameters must be constrained to a
  runtime schema-backed type; unconstrained parameters produce
  `FS_UNCONSTRAINED_GENERIC_ERROR`, so error fields never validate with `Schema.Unknown`.
  Direct calls on generic services are rejected with `FS_GENERIC_SERVICE_DIRECT_CALL`
  instead of silently widening to `any`.
- Layout continuations now match the syntax guide: trailing binary operators and
  pipelines, leading member chains, multiline grouping parentheses, and newline-separated
  array elements are accepted.
- Generic data-schema factories now support field defaults, applied during decoding,
  including nested record fields and imported factories.
- Non-recursive, unconstrained generic tagged unions now emit runtime schema factories.
  Pass one schema per type parameter, for example `Result(Schema.Number, Schema.String)`,
  to decode and encode generic payloads. Constructor type-parameter constraints are
  preserved; recursive and constrained unions remain type-only at runtime.
- Long boolean conditions accept leading and trailing `and`/`or` continuations. The
  formatter normalizes both forms to leading style.
- Identifiers now accept Unicode letters and digits using Unicode `ID_Start`/`ID_Continue`.
  Uppercase letters start UpperCamel names; caseless scripts start lowerCamel names.
  Identifiers that mix writing systems produce a warning to make confusable characters
  easier to spot.
- CI now runs a Bun executable smoke test and a deterministic lexer/parser fuzz
  harness, and GitHub Actions use their current Node 24 runtimes.
- The docs site now includes generated language, CLI, package entry point,
  diagnostics, example, and tested-example references, with FunkScript syntax
  highlighting. `npm run docs:generate` refreshes the repository and site
  references together, and the generated CLI reference now lists `funkscript help`.
- Diagnostics and tagged-union documentation now reflect shipped behavior: type errors
  render a single FunkScript code frame, and generic tagged unions work at compile time.
- Monomorphic tagged unions now emit a `Schema.TaggedUnion` companion and a
  `NameFromUnknown` decoder, so shaped variants can be validated at runtime. Generic
  tagged unions remain compile-time only at runtime.
- The language server now advertises range formatting, so editors request and
  apply the existing selected-range formatter.
- Bun preloads now route TypeScript 7's synchronous client through the FIFO
  spawn shim, so `funkscript run`, `funkscript test --engine bun`, and Bun
  preloads no longer fail with `stdout._handle.fd` undefined.
- Documentation: added a categorized feature coverage map (`docs/feature-coverage.md`) and
  its website counterpart. Each feature is labelled shipped, partial, or planned, and corrected
  stale claims about `funkscript test`, the CLI command set, and the syntax guide version.
- Tagged-union constructors now retain their specific variant type. Scoped
  resource diagnostics also follow simple local aliases and providers when the
  acquired resource is returned.
- Generated code that uses the `js` interop operator now imports the shared
  `funkscript/js` adapter. Applications must make the FunkScript package available
  at runtime or bundle the adapter with their application. `JsInteropError` is
  exported from `funkscript/js` and shares its class identity across modules that
  use the same installed package instance.
