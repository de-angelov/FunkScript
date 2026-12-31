/**
 * FunkScript Language Documentation Catalog & Markdown Hover Generator
 */

export type DocCategory =
  "keyword" | "primitive" | "effect" | "operator" | "schema";

export interface DocItem {
  name: string;
  category: DocCategory;
  signature: string;
  summary: string;
  description: string;
  snippet: string;
  seeAlso?: string[] | undefined;
  aliases?: string[] | undefined;
  comparisons?: LanguageComparison[] | undefined;
}

export interface LanguageComparison {
  language: string;
  syntax: string;
  explanation: string;
  url: string;
}

type DocDef = [
  category: DocCategory,
  signature: string,
  summary: string,
  description: string,
  snippet: string,
  seeAlso?: string[] | undefined,
  aliases?: string[] | undefined,
  comparisons?: LanguageComparison[] | undefined,
];

/** Shared language catalogue used by LSP hover and generated reference docs. */
export const DOC_MAP: Record<string, DocDef> = {
  service: [
    "keyword",
    "service ServiceName = { methodName: (param: Type) => Effect<Success, Error> }",
    "Declares a dependency-injected service interface.",
    "Defines a service contract that compiles to an Effect `Context.Service` tag. Generic services (`service Repo<T> = { ... }`) also emit a `Repo<T>` shape type for typed parameters and `Repo.Service` for the untyped shape. Direct calls such as `Repo.find(...)` are rejected: bind the service and pass it to a typed helper.\n\nCalls to service methods (such as `UserRepo.find(id)`) inside `effect` blocks automatically resolve the service from Context and track its dependency in the Effect `R` channel. Use `Service { ... }` for a ready implementation or `Service { effect { ... } }` for construction that needs to run an Effect in the layer's scope.",
    'export service UserRepo = {\n  find: (id: String) => Effect<User, NotFound>\n  save: (user: User) => Effect<Void>\n}\n\nexport UserRepoLive = UserRepo {\n  find: (id) => Effect.succeed({ id, name: "Ada" })\n  save: (user) => Effect.void\n}',
    ["Layer", "Context", "effect", "Effect", "js"],
    undefined,
    [
      {
        language: "TypeScript",
        syntax: "interface UserRepo { find(id: string): Promise<User> }",
        explanation:
          "An interface describes the service shape. FunkScript's `service` also creates an Effect Context tag, and implementations are assembled with Layers so requirements are tracked in the Effect environment.",
        url: "https://www.typescriptlang.org/docs/handbook/2/objects.html",
      },
      {
        language: "Rust",
        syntax:
          "trait UserRepo { fn find(&self, id: Id) -> Result<User, Error>; }",
        explanation:
          "A Rust trait is a useful shape-level comparison. FunkScript services are runtime Effect dependencies, provided through Context and Layer rather than Rust trait dispatch or ownership.",
        url: "https://doc.rust-lang.org/book/ch10-02-traits.html",
      },
    ],
  ],
  record: [
    "keyword",
    "schema Name = { field: Type }\n# or expression:\n{ key: value, ...spread, path.nested: value }",
    "Declares an immutable record schema or constructs an immutable record.",
    'FunkScript records are deeply immutable by default.\n\nRecord updates support shallow spread (`{ ...user, age: 37 }`) and deep nested dot-path updates (`{ ...order, shipping.carrier: "DHL" }`). Deep updates compile to Mutative\'s structural-sharing `create(...)` to guarantee both performance and purity without manual nested spreads.',
    "export schema User = {\n  id: String\n  name: String\n  address: { city: String, zip: String }\n}\n\nupdateCity = (user: User, newCity: String) =>\n  { ...user, address.city: newCity }",
    ["schema", "mut", "variant"],
  ],
  variant: [
    "keyword",
    "schema TypeName =\n  | VariantA(param: Type)\n  | VariantB",
    "Declares a tagged union variant constructor within a schema.",
    "Declares a variant case of a discriminated union algebraic data type.\n\nUnder the hood, variants compile to Effect `Data.TaggedEnum`. Monomorphic unions also emit a `Schema.TaggedUnion` companion. Use `decodeSync(Name, input)` for synchronous decoding. Non-recursive, unconstrained generic unions emit a schema factory that accepts one schema per type parameter. Recursive and constrained unions remain type-only at runtime. Each variant can be instantiated directly as a constructor function (e.g. `Circle(10)`) or constant (`None`) and pattern-matched exhaustively with `match`.",
    "export schema Shape =\n  | Circle(radius: Number)\n  | Rect(width: Number, height: Number)\n\narea = (s: Shape) =>\n  match s\n    | Circle(r) => Math.PI * r * r\n    | Rect(w, h) => w * h",
    ["schema", "match", "error"],
  ],
  effect: [
    "keyword",
    "effect {\n  result <- effectfulCall\n  _ <- logCall\n  => result\n}",
    "Introduces an effectful computation block with generator semantics.",
    "Delimits an Effect workflow that compiles to `Effect.gen(function* () { ... })`. Named effect bindings are automatically wrapped in `Effect.fn(name)` for tracing. Bind effects with `<-`, discard results with `_ <-`, and finish with `=> value`. Use `=> result <- operation()` to bind and return the final effect's success value in one step. Unhandled error-channel mismatches are reported as FS_UNHANDLED_ERROR.",
    'getUserProfile = (id: String) => effect {\n  user <- UserRepo.find(id)\n  _ <- Console.log("Found: " + user.name)\n  => user.name\n}',
    ["Effect", "service", "fail", "<-"],
    undefined,
    [
      {
        language: "JavaScript / TypeScript",
        syntax: "const user = await findUser(id)",
        explanation:
          "`async`/`await` sequences Promise work. FunkScript's `effect` block sequences Effect values and preserves typed failure and service requirement channels; the block compiles to Effect generator syntax.",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function",
      },
      {
        language: "Rust",
        syntax: "let user = find_user(id)?;",
        explanation:
          "Rust's `?` propagates a Result error from a function. It is a useful error-flow comparison, but does not itself provide Effect's runtime, concurrency, or service environment.",
        url: "https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html",
      },
    ],
  ],
  match: [
    "keyword",
    "match value\n  | Pattern1 => result1\n  | Pattern2 when guard => result2\n  | _ => fallback",
    "Unified pattern matching and conditional branching construct.",
    "`match` is the sole branching construct in FunkScript, replacing `if`, `else`, and `switch`.\n\nFeatures:\n- Exhaustive structural pattern matching on tagged variants, literals, records, and arrays (via `ts-pattern`).\n- External Effect tagged unions (`Route.union`, `Data.TaggedEnum`, etc.) match with unit tags (`Settings`) and record-payload constructors (`Article({ params })`, `Article({ params: { slug } })`).\n- Compile-time exhaustiveness checking when the wildcard `_` arm is omitted.\n- Subjectless boolean branching (`match | condition => expr | _ => default`).\n- Pattern guards via `when` and or-patterns via `| A | B =>`.",
    'schema Shape =\n  | Circle(radius: Number)\n  | Rect(width: Number, height: Number)\n\ndescribe = (shape: Shape) =>\n  match shape\n    | Circle(r) when r <= 0 => "Degenerate circle"\n    | Circle(r) => "Circle with radius {r}"\n    | Rect(w, h) => "Rectangle of {w}x{h}"',
    ["variant", "when", "schema"],
    undefined,
    [
      {
        language: "Rust",
        syntax:
          "match shape { Shape::Circle(r) => ..., Shape::Rect(w, h) => ... }",
        explanation:
          "Both are value-producing pattern matches and can require exhaustive cases. FunkScript adds ts-pattern-based record and array patterns, `when` guards, and subjectless boolean branches.",
        url: "https://doc.rust-lang.org/book/ch06-02-match.html",
      },
      {
        language: "Kotlin",
        syntax: "when (shape) { is Circle -> ...; is Rect -> ... }",
        explanation:
          "Kotlin `when` can be an expression and is exhaustive for suitable sealed or enum subjects. FunkScript uses one `match` form for value patterns and boolean conditions, with compiler diagnostics for non-exhaustive patterns.",
        url: "https://kotlinlang.org/docs/control-flow.html",
      },
      {
        language: "TypeScript",
        syntax: "switch (shape.kind) { case 'circle': ... }",
        explanation:
          "A discriminated-union `switch` narrows TypeScript types. Exhaustiveness is commonly made explicit with a `never` check; FunkScript's `match` checks supported patterns as part of compilation.",
        url: "https://www.typescriptlang.org/docs/handbook/2/narrowing.html",
      },
    ],
  ],
  catch: [
    "keyword",
    "effectValue |> catch\n  | ErrorTag(cause) => recoveryEffect\n  | TagA(_) | TagB(_) => fallbackEffect",
    "Recover selected tagged Effect failures in a pipeline.",
    "Handles typed failures by tag (including `|` or-patterns of tags). The optional binding (or `_`) is the whole error; unmatched failures propagate. Each arm returns an Effect. Defects and interruptions are not caught.",
    "recoverUser = (id: String) =>\n  loadUser(id)\n  |> catch\n    | NotFound(cause) => Effect.succeed(anonymous(cause.id))\n    | Timeout(_) | Offline(_) => Effect.succeed(guest)",
    ["effect", "error", "match"],
    undefined,
    [
      {
        language: "JavaScript / TypeScript",
        syntax: "try { ... } catch (error) { ... }",
        explanation:
          "JavaScript catch handles thrown values from a try block. FunkScript `catch` handles selected typed failures in an Effect's error channel; unmatched typed errors continue downstream, while defects and interruptions are not caught.",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/try...catch",
      },
      {
        language: "Rust",
        syntax: "match operation() { Ok(value) => ..., Err(error) => ... }",
        explanation:
          "Rust represents recoverable failure with `Result` and handles it through matching or propagation. FunkScript likewise makes typed failures explicit, but recovery operates on Effect values and can preserve the remaining error and service channels.",
        url: "https://doc.rust-lang.org/book/ch09-02-recoverable-errors-with-result.html",
      },
    ],
  ],
  tailrec: [
    "keyword",
    "tailrec name = (arguments) => body",
    "Check direct tail recursion and compile it to a loop.",
    "Return each self-call directly. Move pending work into accumulator arguments. Each iteration gets fresh bindings and uses constant call-stack space.",
    "tailrec count = (n: Number, total: Number): Number =>\n  match\n    | n <= 0 => total\n    | _ => count(n - 1, total + 1)",
    ["match", "when"],
  ],
  mut: [
    "keyword",
    "mut draft = initialValue\n# or in pipeline:\nvalue |> mut (draft) => draft.field = newValue",
    "Declares a local mutable draft or mutable variable.",
    "FunkScript bindings and data structures are immutable by default. The `mut` keyword enables explicit, controlled copy-on-write mutation backed by Mutative's `create(...)`.\n\nRules:\n- Local reassignments are only permitted on `mut` bindings.\n- Pipeline drafts (`|> mut (draft) => ...`) create isolated draft scopes.\n- Top-level `mut` and closure-captured mutable mutation across fibers are prohibited.",
    "addItems = (list: Array<String>, item: String) =>\n  list |> mut (draft) =>\n    draft.push(item)",
    ["record", "|>"],
    undefined,
    [
      {
        language: "Rust",
        syntax: "let mut draft = value; draft.field = next;",
        explanation:
          "Rust `mut` permits mutation through a mutable binding under ownership and borrowing rules. FunkScript `mut` uses an isolated copy-on-write draft and produces the updated value rather than mutating shared input in place.",
        url: "https://doc.rust-lang.org/book/ch03-01-variables-and-mutability.html",
      },
      {
        language: "JavaScript / TypeScript",
        syntax: "const next = { ...value, field: nextField }",
        explanation:
          "JavaScript object spread creates a shallow copy. FunkScript record updates support nested paths and lower deep updates to Mutative structural sharing.",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax",
      },
    ],
  ],
  fail: [
    "keyword",
    "Effect.fail(error: E): Effect<Never, E, Never>\n# in effect block:\n_ <- Effect.fail(ErrorType(reason))",
    "Constructs an Effect that fails with a recoverable typed error.",
    "FunkScript eliminates unchecked exceptions, `throw`, and `try/catch`. All recoverable failures are modeled as typed values in the Effect `E` channel.\n\n`fail` (or `Effect.fail`) produces an Effect that terminates execution along the error channel. Callers must handle the typed error exhaustively using `match`, `Effect.catchTag`, or `Effect.catch`.",
    "findAccount = (id: String) =>\n  match db.lookup(id)\n    | Some(acc) => Effect.succeed(acc)\n    | None => Effect.fail(AccountNotFound({ id }))",
    ["effect", "error", "Effect.succeed", "Effect.catchTag"],
    ["Effect.fail"],
  ],
  schema: [
    "keyword",
    "schema Name = { field: Type, optional: Option<Type> }\n# or tagged union:\nschema Name = | CaseA | CaseB(v: Type)\n# or runtime schema expression:\nschema Name = Route.union({ ... })\n# or inline anonymous schema:\nschema { field: Type }",
    "Unified declaration and inline expression for record shapes, tagged unions, refinements, runtime schema expressions, and type signatures.",
    "Declares data models backed by Effect Schema and `Data.TaggedEnum`, or creates inline anonymous runtime schemas (`schema { ... }`, `schema A | B`, `schema Array<T>`) in expression position.\n\nData schema fields declared with `Option<T>` decode missing, null, or undefined input to a real Effect `Option`; encoding `None` omits the field. Decoding is explicit. `SchemaInput<Name>` describes the encoded JavaScript input type without decoding it. A generic data record produces a schema factory: pass one runtime schema per type parameter; field defaults are applied during decoding. A monomorphic tagged union (including recursive and mutually recursive tagged unions via `Schema.suspend`) produces a `Schema.TaggedUnion` companion. Use `decodeSync(Name, input)` for synchronous decoding. A non-recursive, unconstrained generic tagged union produces a schema factory that accepts one schema per type parameter; recursive and constrained generic tagged unions remain type-only at runtime. A call expression body such as `schema AppRoute = Route.union({ ... })` binds the runtime Effect Schema value (verified against `Schema.Top`) while deriving `typeof Name.Type` so downstream schemas can reference it as a runtime decoder. Records and tagged unions with `Effect<A, E, R>` fields validate data fields fully and guard Effect fields with `Effect.isEffect`. A record containing a function callback is a compile-time contract with generated checked-callback decoders where supported.",
    "export schema Order = {\n  id: String\n  note: Option<String>\n}\n\nparseOrder = (raw: Unknown) =>\n  raw |> decode(Order)",
    ["record", "variant", "error", "SchemaInput"],
    undefined,
    [
      {
        language: "TypeScript",
        syntax: "type User = { id: string; name: string }",
        explanation:
          "A TypeScript type or interface describes values to the compiler but does not validate untrusted data at runtime. FunkScript data schemas also produce Effect Schema decoders for explicit runtime validation, subject to the documented partial-feature limits.",
        url: "https://www.typescriptlang.org/docs/handbook/2/everyday-types.html",
      },
      {
        language: "Rust",
        syntax: "enum Shape { Circle(f64), Rect { width: f64, height: f64 } }",
        explanation:
          "Rust enums and structs define algebraic data shapes at compile time. FunkScript tagged variants provide a similar modeling shape and can additionally emit runtime Effect Schema support for supported declarations.",
        url: "https://doc.rust-lang.org/book/ch06-01-defining-an-enum.html",
      },
    ],
  ],
  error: [
    "keyword",
    "error ErrorName = { field: Type, ... }",
    "Declares a typed error schema backed by Schema.TaggedError.",
    "Defines a domain error with a discriminator `_tag` matching the error name. Reuse an existing record schema with `error ValidationError = FieldIssue`. Generic errors (`error Box<T extends String> = { ... }`) emit a typed `Box<T>` error and constructor. Every type parameter must be constrained to a runtime schema-backed type; unconstrained parameters are rejected so fields never silently validate with `Schema.Unknown`.\n\nBecause errors are typed values rather than unchecked runtime exceptions, they appear explicitly in the `E` channel of `Effect<A, E, R>` and can be matched by tag.",
    "export error NotFound = { id: String }\nexport error Unauthorized = { reason: String }\n\nlookup = (id: String) =>\n  Effect.fail(NotFound({ id }))",
    ["fail", "schema", "Effect.catchTag"],
  ],
  import: [
    "keyword",
    'import { Name } from "module"',
    "Imports bindings, services, types, or schemas from another module.",
    "Static ESM imports support named, default, namespace, side-effect-only, and type-only forms. Module specifiers must be non-interpolated strings.",
    'import { Effect, Console, pipe } from "effect"',
    ["export", "from"],
  ],
  export: [
    "keyword",
    "export name = value\nexport schema Name = ...\nexport error Name = { ... }\nexport service Name = { ... }\nexport default expression",
    "Exports a binding, schema, error, service, or default value from the module.",
    "Exposes module members to other files. Supports both named exports (`export name = value`) and default exports (`export default expr`). All three named declarations share the `keyword Name [<T>] [tag] = body` shape.",
    'export greet = (name: String) => "Hello, {name}!"\nexport schema User = { id: String, name: String }\nexport error ValidationError = { message: String }\nexport default greet',
    ["import", "default", "error"],
  ],
  default: [
    "keyword",
    "export default <expression>",
    "Exports an expression as the default export of the module.",
    "Specifies the default export of a module or route file.\n\nOnly one default export is permitted per file. Useful for framework integrations (e.g. Next.js, Remix, Vite) and route components.",
    "export default () => <div />",
    ["export", "import"],
  ],
  when: [
    "keyword",
    "| Pattern when condition => result",
    "Pattern match guard condition within a match arm.",
    "Adds a boolean predicate to a `match` arm. The arm matches only if both the structural pattern matches and the `when` condition evaluates to `true`.",
    'categorizeAge = (age: Number) =>\n  match age\n    | a when a < 13 => "child"\n    | a when a < 20 => "teen"\n    | _ => "adult"',
    ["match"],
  ],
  and: [
    "keyword",
    "expr1 and expr2",
    "Logical short-circuit conjunction operator (&&).",
    "Evaluates to `true` if both `Boolean` operands are `true`. Short-circuits if the left operand is `false`. FunkScript requires `Boolean` operands for `and` and uses the English word `and` instead of `&&`.",
    "isValid = (n: Number) => n >= 0 and n <= 100",
    ["or", "not"],
  ],
  or: [
    "keyword",
    "expr1 or expr2",
    "Logical short-circuit disjunction operator (||).",
    "Evaluates to `true` if either `Boolean` operand is `true`. Short-circuits if the left operand is `true`. FunkScript requires `Boolean` operands for `or` and uses the English word `or` instead of `||`.",
    "schema User = { isAdmin: Boolean, isOwner: Boolean }\n\ncanProceed = (user: User) =>\n  user.isAdmin or user.isOwner",
    ["and", "not"],
  ],
  not: [
    "keyword",
    "not expression",
    "Logical negation operator (!).",
    "Inverts a `Boolean` expression. Evaluates to `true` if the expression is `false`, and `false` otherwise. FunkScript uses `not` instead of `!`.",
    "isEmpty = (list: Array<String>) => not (list.length > 0)",
    ["and", "or"],
  ],
  par: [
    "keyword",
    "par (concurrency?) {\n  a <- taskA\n  b <- taskB\n  => { a, b }\n}",
    "Executes tasks in parallel using structured fork-join concurrency.",
    "Delimits a structured concurrency block that runs all bound tasks in parallel. Plain `par` starts all tasks concurrently. Use `par (2)` to run at most two at a time. Compiles to `Effect.all(..., { concurrency })`.",
    "export fetchBoth = (id: String) => par {\n  user <- fetchUser(id)\n  orders <- fetchOrders(id)\n  => { user, orders }\n}",
    ["effect", "Effect.all"],
    undefined,
    [
      {
        language: "JavaScript / TypeScript",
        syntax:
          "const [user, orders] = await Promise.all([fetchUser(), fetchOrders()])",
        explanation:
          "`Promise.all` starts Promise work together and waits for all results. FunkScript `par` uses Effect structured concurrency, supports an explicit concurrency limit, and returns a typed Effect.",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/all",
      },
    ],
  ],
  "#=": [
    "operator",
    "left #= right",
    "Compare values for equality.",
    "Compares primitives with strict equality and structured values with Effect `Equal.equals`.",
    "sameName = user.name #= expectedName",
    ["#!", "@=", "@!"],
  ],
  "#!": [
    "operator",
    "left #! right",
    "Compare values for inequality.",
    "Negates value equality: primitives use strict equality and structured values use Effect `Equal.equals`.",
    "differentName = user.name #! expectedName",
    ["#=", "@=", "@!"],
  ],
  "@=": [
    "operator",
    "left @= right",
    "Compare reference identity.",
    "Checks whether two reference-like values are the same reference. Use `#=` to compare values.",
    "sameInstance = first @= second",
    ["@!", "#=", "#!"],
  ],
  "@!": [
    "operator",
    "left @! right",
    "Compare reference inequality.",
    "Checks whether two reference-like values are different references. Use `#!` to compare values.",
    "differentInstances = first @! second",
    ["@=", "#=", "#!"],
  ],
  "<": [
    "operator",
    "Number < Number",
    "Numeric less-than comparison.",
    "Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.",
    "isBefore = (start: Number, end: Number) => start < end",
    ["Order.isLessThan", "String.Order"],
  ],
  "<=": [
    "operator",
    "Number <= Number",
    "Numeric less-than-or-equal comparison.",
    "Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.",
    "isWithinLimit = (count: Number, limit: Number) => count <= limit",
    ["Order.isLessThanOrEqualTo", "String.Order"],
  ],
  ">": [
    "operator",
    "Number > Number",
    "Numeric greater-than comparison.",
    "Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.",
    "isPositive = (balance: Number) => balance > 0",
    ["Order.isGreaterThan", "String.Order"],
  ],
  ">=": [
    "operator",
    "Number >= Number",
    "Numeric greater-than-or-equal comparison.",
    "Native ordering operators are available only when both operands are proven numbers. Compare strings and domain values with an explicit Effect Order.",
    "isEligible = (age: Number) => age >= 18",
    ["Order.isGreaterThanOrEqualTo", "String.Order"],
  ],
  isLessThan: [
    "operator",
    "value |> isLessThan(target)\nisLessThan(value, target)",
    "Typed less-than comparison resolved from static operand type.",
    "Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isLessThan` or `DateTime.isLessThan`.",
    "isPast = (score: Number, deadline: Number) => score |> isLessThan(deadline)\nisDirect = (score: Number, deadline: Number) => isLessThan(score, deadline)",
    [
      "isLessThanOrEqualTo",
      "isGreaterThan",
      "isGreaterThanOrEqualTo",
      "between",
    ],
  ],
  isLessThanOrEqualTo: [
    "operator",
    "value |> isLessThanOrEqualTo(target)\nisLessThanOrEqualTo(value, target)",
    "Typed less-than-or-equal comparison resolved from static operand type.",
    "Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isLessThanOrEqualTo` or `DateTime.isLessThanOrEqualTo`.",
    "isOk = (score: Number, maxScore: Number) => score |> isLessThanOrEqualTo(maxScore)",
    ["isLessThan", "isGreaterThan", "isGreaterThanOrEqualTo", "between"],
  ],
  isGreaterThan: [
    "operator",
    "value |> isGreaterThan(target)\nisGreaterThan(value, target)",
    "Typed greater-than comparison resolved from static operand type.",
    "Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isGreaterThan` or `DateTime.isGreaterThan`.",
    "isAbove = (score: Number, minScore: Number) => score |> isGreaterThan(minScore)",
    ["isLessThan", "isLessThanOrEqualTo", "isGreaterThanOrEqualTo", "between"],
  ],
  isGreaterThanOrEqualTo: [
    "operator",
    "value |> isGreaterThanOrEqualTo(target)\nisGreaterThanOrEqualTo(value, target)",
    "Typed greater-than-or-equal comparison resolved from static operand type.",
    "Resolves unqualified comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.isGreaterThanOrEqualTo` or `DateTime.isGreaterThanOrEqualTo`.",
    "isPassed = (score: Number, passingScore: Number) => score |> isGreaterThanOrEqualTo(passingScore)",
    ["isLessThan", "isLessThanOrEqualTo", "isGreaterThan", "between"],
  ],
  between: [
    "operator",
    "value |> between(min, max)\n# or direct call:\nbetween(value, min, max)",
    "Typed range comparison resolved from static operand type.",
    "Resolves unqualified between comparison against the static type of the operand, lowering to matching Effect APIs such as `Number.between` or `DateTime.between`.",
    "inRange = (score: Number) => score |> between(1, 100)",
    ["isLessThan", "isGreaterThan"],
  ],
  true: [
    "keyword",
    "true: Boolean",
    "Boolean literal representing truth.",
    "The primitive boolean value representing true.",
    "isEnabled: Boolean = true",
    ["false", "Boolean"],
  ],
  false: [
    "keyword",
    "false: Boolean",
    "Boolean literal representing falsehood.",
    "The primitive boolean value representing false.",
    "isDone: Boolean = false",
    ["true", "Boolean"],
  ],
  from: [
    "keyword",
    'import { X } from "module"',
    "Specifies the module source in import and export declarations.",
    "Specifies the source file path or npm package name for `import` and `export { ... } from` statements.",
    'import { Effect } from "effect"',
    ["import", "export"],
  ],
  js: [
    "keyword",
    "res <- js promiseFn()\nexport js handler = (...) => ...\neff |> runPromise",
    "JavaScript and npm interop keyword for typed async interop.",
    "Lifts JavaScript calls and Promises into Effects inside effect blocks (`res <- js promiseFn()`). Native throws and rejections become the typed `JsInteropError` channel. Declared nullable values become `Option<A>`; non-nullable values remain `A`. An `any`, `unknown`, or unresolved result becomes `Unknown`, preserving nullish values for schema validation. Exported JS functions return Promises (`export js handler`), as does `eff |> runPromise`.",
    "fetchData = (url: String) => effect {\n  res <- js fetch(url)\n  result <- js res.json()\n  => result\n}",
    ["ts", "effect", "export"],
  ],
  as: [
    "keyword",
    "as {\n  export function name(args...): Type { ... }\n}",
    "Declares an embedded WebAssembly kernel compiled with AssemblyScript.",
    "Embeds high-performance numeric WebAssembly routines directly in FunkScript using AssemblyScript.\n\nFeatures:\n- Automatic zero-cost TypeScript wrapper generation with validation.\n- Dual execution modes: synchronous `fn(...)` and Effect-wrapped `fn.effect(...)`.\n- Zero-copy pointer-level chaining via `fn.raw(...)` returning `WasmHandle`.\n- Automatic Wasm memory lifecycle management via `fn.scoped(...)` with Effect `Scope`.\n- Tuples: native multi-value return `[A, B]` desugared into zero-cost records.\n- 128-bit SIMD intrinsics (`v128`, `f64x2`, `f32x4`, `i32x4`) enabled out of the box.",
    "as {\n  export function square(value: f64): f64 {\n    return value * value;\n  }\n}\n\nexport squareNumber = (value: Number) => square(value)",
    ["effect", "js", "ts"],
  ],
  ts: [
    "keyword",
    "schema Dict = ts { Record<string, unknown> }\nschema Position = ts { import('vscode-languageserver').Position }",
    "TypeScript escape hatch for complex declarations, expressions, and types.",
    "Embeds verbatim TypeScript in a balanced `ts { ... }` block without expanding FunkScript's core grammar. Useful for generics, utility types, and third-party library types.",
    "schema Options = {\n  metadata: ts { Record<string, unknown> }\n}",
    ["js", "schema"],
  ],
  String: [
    "primitive",
    "type String",
    "UTF-16 text string primitive type.",
    "Double-quoted strings interpolate expressions in braces. Escape literal braces as `\\{` and `\\}`. Backtick templates support multiple lines.",
    String.raw`greeting: String = "Hello, FunkScript!"
placeholder: String = "Use \{name\} here."`,
    ["NonEmptyString", "Number", "Boolean", "tagged-template"],
    ["string-interpolation", "string interpolation"],
  ],
  Number: [
    "primitive",
    "type Number",
    "Double-precision IEEE 754 floating point and integer numeric primitive.",
    "Represents all numbers in FunkScript, including floating-point values and integers. Can be refined to integers via `Int` schema.",
    "count: Number = 42\nratio: Number = 3.14159",
    ["Int", "String", "Boolean"],
  ],
  Boolean: [
    "primitive",
    "type Boolean = true | false",
    "Primitive boolean logic type.",
    "Represents logical truth values (`true` or `false`).",
    "ready: Boolean = true",
    ["true", "false", "and", "or", "not"],
  ],
  Void: [
    "primitive",
    "type Void",
    "Void type and value representing the absence of meaningful data.",
    "Used as the canonical void type and discard return value in FunkScript (e.g. '=> Void' or 'Effect<Void>'). Compiles cleanly to TypeScript void.",
    "logInfo = (msg: String): Effect<Void> => effect {\n  _ <- Console.log(msg)\n  => Void\n}",
    ["Unknown", "Never", "effect"],
  ],
  Unknown: [
    "primitive",
    "type Unknown",
    "The type-safe counterpart of any; represents an uninspected value.",
    "Top type representing values whose type is not statically known (e.g. from external API payloads). Must be narrowed via `raw |> decode(TargetSchema)` or `match` before access.",
    "export schema User = { id: String, name: String }\n\nparsePayload = (raw: Unknown) =>\n  raw |> decode(User)",
    ["Never", "schema"],
  ],
  Never: [
    "primitive",
    "type Never",
    "The bottom type representing values that never occur.",
    "Uninhabited type used for functions that never return, effects that cannot fail (`Effect<A, Never>`), or unreachable branches in exhaustive pattern matching.",
    "unreachable = (x: Never): Never => x",
    ["Unknown", "Void"],
  ],
  Array: [
    "primitive",
    "type Array<T>",
    "Ordered sequence of elements of type T.",
    "Standard sequence collection. In FunkScript, Arrays are deeply immutable unless operated on inside an explicit `mut` draft. Compatible with Effect's `Array` module combinators (`Array.map`, `Array.filter`).",
    "numbers: Array<Number> = [1, 2, 3, 4, 5]",
    ["Chunk", "Record", "mut"],
  ],
  Record: [
    "primitive",
    "type Record<K, V>",
    "Dictionary map of keys to values.",
    "Key-value dictionary mapping string keys to values of type `V`.",
    "scores: Record<String, Number> = { alice: 100, bob: 95 }",
    ["HashMap", "record", "Array"],
  ],
  SchemaInput: [
    "primitive",
    "SchemaInput<SchemaName>",
    "The encoded input type of a named runtime schema.",
    "Describes values before schema decoding. Defaulted schema fields can be omitted in this type; defaults and validation only run when the schema is explicitly decoded.",
    'schema Props = { name: String = "guest" }\nexport show = (props: SchemaInput<Props>) => props',
    ["schema", "Option"],
  ],
  JSNullish: [
    "primitive",
    "type JSNullish<A> = A | null | undefined",
    "A raw JavaScript value that can be null or undefined.",
    "Record fields and React props of this type can be omitted. A standalone parameter still requires an argument. Match Some(value) for a present value and None for either absence. Use None(Null) and None(Undefined) for separate cases. Matching preserves the raw JavaScript representation.",
    'show = (value: JSNullish<String>) =>\n  match value\n    | Some(text) => text\n    | None(Null) => "null"\n    | None(Undefined) => "undefined"',
    ["Option", "Result"],
  ],
  Option: [
    "primitive",
    "type Option<A> = Some<A> | None",
    "Data type modeling the presence or absence of a value.",
    "Domain absence can be represented with Effect `Option<A>`, containing `Some(value)` or `None`. At JavaScript boundaries, `JSNullish<A>` represents raw nullish values; convert explicitly when an Option is needed.",
    'findUser = (id: String): Option<User> =>\n  match id\n    | "1" => Option.some({ id: "1", name: "Ada" })\n    | _ => Option.none()',
    ["Some", "None", "Result"],
    undefined,
    [
      {
        language: "Rust",
        syntax: "Option<User> = Some(user) | None",
        explanation:
          "Rust's standard `Option<T>` has the same present-or-absent shape. FunkScript uses Effect `Option` values and provides explicit adapters for JavaScript nullish values at interop boundaries.",
        url: "https://doc.rust-lang.org/std/option/enum.Option.html",
      },
      {
        language: "TypeScript",
        syntax: "User | undefined",
        explanation:
          "A TypeScript union can represent absence but does not provide the `Some`/`None` constructors or pattern-matching shape. FunkScript keeps domain absence distinct from raw `null` and `undefined` values.",
        url: "https://www.typescriptlang.org/docs/handbook/2/everyday-types.html",
      },
    ],
  ],
  Some: [
    "primitive",
    "Option.some<A>(value: A): Option<A>",
    "Constructs an Option containing a defined value.",
    "Represents the presence of a value in an `Option` container.",
    'hasName = Option.some("Ada")',
    ["Option", "None"],
  ],
  None: [
    "primitive",
    "Option.none(): Option<Never>",
    "Represents the absence of a value in an Option.",
    "Represents an empty `Option` container, replacing `null` and `undefined`.",
    "emptyVal = Option.none()",
    ["Option", "Some"],
  ],
  Result: [
    "primitive",
    "type Result<A, E> = Success<A, E> | Failure<A, E>",
    "A value representing either success or failure.",
    "Use `Result.succeed(value)` and `Result.fail(error)` when success and failure must remain available as data.",
    'divide = (a: Number, b: Number): Result<Number, String> =>\n  match\n    | b #= 0 => Result.fail("Division by zero")\n    | _ => Result.succeed(a / b)',
    ["Option", "Effect"],
  ],
  Ref: [
    "primitive",
    "type Ref<A>",
    "Fiber-safe concurrent mutable reference cell.",
    "Effect's primitive for shared, concurrent state across fibers. All read and write operations (`Ref.get`, `Ref.set`, `Ref.update`) return Effects, ensuring atomic and lock-free thread safety.",
    "incrementCounter = effect {\n  counterRef <- Ref.make(0)\n  _ <- Ref.update(counterRef, (n) => n + 1)\n  current <- Ref.get(counterRef)\n  => current\n}",
    ["effect", "Effect"],
  ],
  Duration: [
    "primitive",
    "type Duration",
    "Representation of an elapsed time interval.",
    "Effect's type representing a time duration, constructed with `Duration.millis`, `Duration.seconds`, `Duration.minutes`, etc. Used for timeouts, delays, and scheduling.",
    "waitFiveSec = Effect.sleep(Duration.seconds(5))",
    ["Schedule", "DateTime"],
  ],
  DateTime: [
    "primitive",
    "type DateTime",
    "Immutable representation of an absolute point in time.",
    "Effect's modern date-time module replacing JavaScript's mutable `Date`.",
    "currentTime = effect {\n  now <- DateTime.now\n  => now\n}",
    ["Duration"],
  ],
  Int: [
    "primitive",
    "schema Int = Number |> Schema.int()",
    "Refinement schema constraining numbers to 32-bit integers.",
    "A refined numeric schema that validates numbers to be whole integers without fractional parts.",
    "schema Age = Int |> Schema.between(0, 120)",
    ["Number", "schema"],
  ],
  Brand: [
    "schema",
    'schema TypeName = BaseType |> Brand("BrandName")',
    "Nominal brand declaration using Effect Brand and Schema.brand.",
    'Attaches a nominal brand to a schema for type-safe distinct identifiers without runtime overhead. Emits `Schema.brand("BrandName")` and TypeScript type `Brand.Brand<"BrandName">`.',
    'schema UserId = String |> Brand("UserId")\nschema PositiveInt = Int |> Brand("Positive")',
    ["schema", "Int", "String"],
  ],
  UUID: [
    "primitive",
    "schema UUID = String |> Schema.UUID",
    "Refinement schema validating RFC 4122 compliant UUID strings.",
    "Validates and types canonical UUID strings (such as `123e4567-e89b-12d3-a456-426614174000`).",
    'userId: UUID = UUID("550e8400-e29b-41d4-a716-446655440000")',
    ["String", "schema"],
  ],
  NonEmptyString: [
    "primitive",
    "schema NonEmptyString = String |> Schema.nonEmptyString()",
    "Refinement schema validating strings with length greater than zero.",
    "Guarantees at compile and run time that a string contains at least one character.",
    "schema Username = NonEmptyString",
    ["String", "schema"],
  ],
  Chunk: [
    "primitive",
    "type Chunk<A>",
    "High-performance, immutable indexed sequence from Effect.",
    "A fast, persistent sequential data structure with O(1) prepend, append, and slice operations, optimized for streaming and batch processing.",
    "items = Chunk.make(1, 2, 3)",
    ["Array"],
  ],
  HashMap: [
    "primitive",
    "type HashMap<K, V>",
    "Persistent immutable hash map data structure from Effect.",
    "Efficient immutable hash map with structural hashing and equality.",
    'map = HashMap.make(["key", 42])',
    ["Record", "HashSet"],
  ],
  HashSet: [
    "primitive",
    "type HashSet<A>",
    "Persistent immutable set data structure from Effect.",
    "Efficient immutable collection of unique elements with structural hashing and equality.",
    "set = HashSet.make(1, 2, 3)",
    ["HashMap"],
  ],
  Effect: [
    "effect",
    "type Effect<Success, Error = Never, Requirements = Never>",
    "Core Effect type representing a lazy, concurrent computation.",
    "The foundational abstraction in FunkScript.\n\nAn `Effect<A, E, R>` represents a blueprint for a workflow that:\n- Requires an environment/context `R`\n- May fail with a typed error `E`\n- May succeed with a value `A`\n\nEffects are lazy, composable, cancellable, and fibers-based.",
    "export schema UserFlow = Effect<User, NotFound, UserRepo>",
    ["service", "effect", "Layer", "Context"],
  ],
  "Effect.succeed": [
    "effect",
    "Effect.succeed<A>(value: A): Effect<A>",
    "Creates an Effect that succeeds immediately with the provided value.",
    "Wraps a pure value in an Effect that succeeds synchronously without errors or dependencies.",
    "pureValue = Effect.succeed(42)",
    ["Effect.fail", "Effect.sync"],
    ["succeed"],
  ],
  "Effect.sync": [
    "effect",
    "Effect.sync<A>(evaluate: () => A): Effect<A>",
    "Wraps a lazy, synchronous side effect into an Effect.",
    "Defers execution of a synchronous function until the Effect is run, capturing any uncaught throws as defects.",
    "computeValue = Effect.sync(() => 42)",
    ["Effect.succeed", "Effect.tryPromise"],
    ["sync"],
  ],
  "Effect.tryPromise": [
    "effect",
    'Effect.tryPromise<A>(evaluate: () => Promise<A>): Effect<A, UnknownError>\n# or with error mapping:\nEffect.tryPromise<A, E>({ "try": () => Promise<A>, "catch": (err: Unknown) => E }): Effect<A, E>',
    "Bridges an asynchronous Promise-based API into a typed Effect.",
    'Safely converts external Promise calls into FunkScript Effects. Single-thunk calls map rejections to `UnknownError`; passing `{ "try", "catch" }` maps rejections into typed domain errors in the `E` channel.',
    "fetchData = (url: String) =>\n  Effect.tryPromise(() => loadRemote(url))",
    ["Effect", "effect"],
  ],
  "Effect.map": [
    "effect",
    "Effect.map<A, B>(self: Effect<A, E, R>, f: (a: A) => B): Effect<B, E, R>",
    "Transforms the success value of an Effect using a pure function.",
    "Applies the mapping function `f` to the successful result of `self` without altering errors or dependencies.",
    'lengthEffect =\n  Effect.succeed("hello")\n  |> Effect.map((s) => s.length)',
    ["Effect.flatMap", "Effect.andThen"],
    ["map"],
  ],
  "Effect.flatMap": [
    "effect",
    "Effect.flatMap<A, B, E2, R2>(self: Effect<A, E, R>, f: (a: A) => Effect<B, E2, R2>): Effect<B, E | E2, R | R2>",
    "Chains another Effectful computation onto the success of this Effect.",
    "Sequentially composes two Effectful actions where the second depends on the result of the first.",
    "step =\n  UserRepo.find(id)\n  |> Effect.flatMap((user) => EmailService.sendWelcome(user))",
    ["Effect.map", "Effect.andThen"],
    ["flatMap"],
  ],
  "Effect.andThen": [
    "effect",
    "Effect.andThen<A, B>(self: Effect<A, E, R>, next: Effect<B, E2, R2> | ((a: A) => B)): Effect<...>",
    "Sequentially composes effects or functions.",
    "Versatile combinator that chains an Effect or a pure function after another Effect succeeds.",
    "action =\n  Effect.succeed(10)\n  |> Effect.andThen((n) => n * 2)",
    ["Effect.map", "Effect.flatMap"],
    ["andThen"],
  ],
  "Effect.catch": [
    "effect",
    "Effect.catch<A, E, R, B, E2, R2>(self: Effect<A, E, R>, handler: (err: E) => Effect<B, E2, R2>): Effect<A | B, E2, R | R2>",
    "Recovers from any error in the Effect's error channel.",
    "Catches all typed errors in `E` and invokes a recovery function that returns an alternative Effect.",
    "safeQuery =\n  riskyQuery\n  |> Effect.catch((err) => Effect.succeed(defaultFallback))",
    ["Effect.catchTag", "fail"],
    ["catch"],
  ],
  "Effect.catchTag": [
    "effect",
    "Effect.catchTag<A, E, R, Tag, B, E2, R2>(self: Effect<A, E, R>, tag: Tag, handler: (err: Tagged) => Effect<B, E2, R2>): Effect<...>\n# or in pipeline:\nself |> Effect.catchTag(tag, handler)",
    "Recovers from a specific tagged error matching _tag.",
    "Selectively catches errors matching a specific discriminant tag (from `error` schemas), leaving all other errors intact in the `E` channel. Can be called directly with `self` or data-last in a `|>` pipeline.",
    'workflow = (id: String) =>\n  UserRepo.find(id)\n  |> Effect.catchTag("NotFound", (_err) => Effect.succeed(guestUser))',
    ["error", "Effect.catch"],
    ["catchTag"],
  ],
  "Effect.all": [
    "effect",
    'Effect.all<A, E, R>(effects: Array<Effect<A, E, R>>, options?: { concurrency?: Number | "unbounded" }): Effect<Array<A>, E, R>',
    "Executes multiple Effects concurrently or sequentially and combines results.",
    "Gathers multiple effects into a single Effect that collects all success values in an array or struct.",
    'loadAll = effect {\n  combined <- Effect.all([\n    UserRepo.find("1"),\n    OrderRepo.find("100"),\n  ], { concurrency: "unbounded" })\n  => combined\n}',
    ["Effect.forEach"],
    ["all"],
  ],
  "Effect.forEach": [
    "effect",
    'Effect.forEach<A, B, E, R>(elements: Array<A>, f: (a: A) => Effect<B, E, R>, options?: { concurrency?: Number | "unbounded" }): Effect<Array<B>, E, R>',
    "Iterates over an iterable, applying an effectful function to each element.",
    "Replaces imperative loops for effectful iteration. Can run sequentially or concurrently using the `concurrency` option.",
    "loadUsers = (userIds: Array<String>) => effect {\n  results <- Effect.forEach(userIds, (id) => UserRepo.find(id), {\n    concurrency: 5,\n  })\n  => results\n}",
    ["Effect.all"],
    ["forEach"],
  ],
  "Effect.die": [
    "effect",
    "Effect.die(defect: Unknown): Effect<Never>",
    "Halts fiber execution immediately with an unrecoverable defect.",
    "Terminates the current fiber with an uncatchable defect (system bug or assertion failure).",
    "fatalDefect = (reason: String) =>\n  Effect.die(reason)",
    ["Effect.orDie", "fail"],
    ["die"],
  ],
  "Effect.orDie": [
    "effect",
    "Effect.orDie<A, E, R>(self: Effect<A, E, R>): Effect<A, Never, R>",
    "Demotes all typed errors in E into fatal defects.",
    "Converts recoverable errors in the `E` channel into defects, asserting that the operation cannot fail.",
    "safeVal = riskyOp |> Effect.orDie",
    ["Effect.die"],
    ["orDie"],
  ],
  "Effect.retry": [
    "effect",
    "Effect.retry<A, E, R>(self: Effect<A, E, R>, policy: Schedule): Effect<A, E, R>\n# or in pipeline:\nself |> Effect.retry(policy)",
    "Retries a failing Effect according to a Schedule policy.",
    "Automatically re-executes an Effect upon failure until the schedule policy dictates termination. Can be called directly with `self` or data-last in a `|>` pipeline.",
    "fetchWithRetry =\n  apiCall\n  |> Effect.retry(Schedule.exponential(Duration.millis(100)))",
    ["Schedule", "Effect.repeat"],
    ["retry"],
  ],
  "Effect.repeat": [
    "effect",
    "Effect.repeat<A, E, R, Out>(self: Effect<A, E, R>, policy: Schedule<Out, A>): Effect<Out, E, R>\n# or in pipeline:\nself |> Effect.repeat(policy)",
    "Repeats a successful Effect according to a Schedule policy.",
    "Repeatedly executes an Effect as long as the Schedule allows. Can be called directly with `self` or data-last in a `|>` pipeline.",
    "pollStatus = checkHealth |> Effect.repeat(Schedule.spaced(Duration.seconds(10)))",
    ["Schedule", "Effect.retry"],
    ["repeat"],
  ],
  "Effect.timeout": [
    "effect",
    "Effect.timeout<A, E, R>(self: Effect<A, E, R>, duration: Duration.Input): Effect<A, E | TimeoutError, R>\n# or in pipeline:\nself |> Effect.timeout(duration)",
    "Enforces a maximum execution time on an Effect.",
    "Aborts the Effect and fails with `TimeoutError` if it does not finish within the specified duration. Can be called directly with `self` or data-last in a `|>` pipeline. (Use `Effect.timeoutOption` for `Option<A>`.)",
    "safeFetch = slowRequest |> Effect.timeout(Duration.seconds(3))",
    ["Duration"],
    ["timeout"],
  ],
  "Effect.forkChild": [
    "effect",
    "Effect.forkChild<A, E, R>(self: Effect<A, E, R>): Effect<Fiber<A, E>, Never, R>",
    "Spawns an Effect onto a new concurrent background fiber.",
    "Starts background execution of an Effect in an isolated green fiber.",
    "startBackground = (backgroundTask: Effect<Void>) => effect {\n  fiber <- Effect.forkChild(backgroundTask)\n  => fiber\n}",
    ["Effect.forkScoped"],
    ["forkChild"],
  ],
  "Effect.forkScoped": [
    "effect",
    "Effect.forkScoped<A, E, R>(self: Effect<A, E, R>): Effect<Fiber<A, E>, Never, R | Scope>",
    "Forks a fiber bound to the current Scope's lifetime.",
    "Spawns a fiber that is automatically interrupted and cleaned up when the enclosing Scope closes.",
    "startScoped = (longLivedService: Effect<Void>) => effect {\n  scopedFiber <- Effect.forkScoped(longLivedService)\n  => scopedFiber\n}",
    ["Effect.forkChild", "Effect.scoped"],
    ["forkScoped"],
  ],
  "Effect.scoped": [
    "effect",
    "Effect.scoped<A, E, R>(self: Effect<A, E, R | Scope>): Effect<A, E, R>",
    "Provides a new Scope to an Effect and closes it upon completion.",
    "Creates an execution boundary for resources requiring deterministic cleanup (like files or sockets).",
    "runScoped = (useTemporaryResource: Effect<Void, Never, Scope>) =>\n  Effect.scoped(useTemporaryResource)",
    ["Effect.forkScoped", "Layer.scoped"],
    [],
  ],
  "Effect.runPromise": [
    "effect",
    "Effect.runPromise<A, E>(effect: Effect<A, E, Never>): Promise<A>",
    "Runs an Effect at the application boundary, returning a Promise.",
    "Evaluates the Effect workflow to completion and resolves the resulting Promise with the success value. Only permitted in application entrypoints (`main`).",
    "runMain = (mainProgram: Effect<Void>) =>\n  Effect.runPromise(mainProgram)",
    ["Effect.runSync"],
    ["runPromise"],
  ],
  "Effect.runSync": [
    "effect",
    "Effect.runSync<A>(effect: Effect<A, Never, Never>): A",
    "Synchronously executes an Effect that cannot fail and has no requirements.",
    "Executes an Effect synchronously. Throws if the Effect contains asynchronous fibers or unresolved failures. Only permitted in application entrypoints (`main`).",
    "result = Effect.runSync(pureCalculation)",
    ["Effect.runPromise"],
    ["runSync"],
  ],
  Layer: [
    "effect",
    "type Layer<Out, Error = Never, In = Never>",
    "Recipes for constructing, composing, and providing services.",
    "A `Layer<Out, E, In>` specifies how to construct services `Out` given dependencies `In`. Layers enable modular dependency injection, memoization, parallel construction, and resource management.",
    "export AppLive =\n  UserRepoLive\n  |> Layer.provide(DatabaseLive)",
    ["service", "Layer.succeed", "Layer.effect"],
  ],
  "Layer.succeed": [
    "effect",
    "Layer.succeed<I, S>(tag: Context.Service<I, S>, implementation: S): Layer<I>",
    "Builds a Layer that provides a service with a static implementation.",
    "Supplies a pre-constructed service implementation directly without asynchronous setup.",
    'export GreeterLive =\n  Layer.succeed(Greeter, {\n    greet: (name) => Effect.succeed("Hello " + name),\n  })',
    ["Layer", "Layer.effect", "service"],
  ],
  "Layer.effect": [
    "effect",
    "Layer.effect<I, S, E, R>(tag: Context.Service<I, S>, build: Effect<S, E, R>): Layer<I, E, Exclude<R, Scope>>",
    "Builds a Layer that constructs a service via an Effect.",
    "Allows effectful setup (e.g. connecting to a database, reading config) and scoped resource management when instantiating a service.",
    "export DbLive =\n  Layer.effect(Database, effect {\n    conn <- createConnection()\n    => { query: (sql) => conn.execute(sql) }\n  })",
    ["Layer", "Layer.succeed", "service"],
  ],
  "Layer.scoped": [
    "effect",
    "Layer.effect<I, S, E, R>(tag: Context.Service<I, S>, build: Effect<S, E, R | Scope>): Layer<I, E, R>",
    "Builds a Layer with managed lifecycle and resource cleanup.",
    "Binds the constructed service to a `Scope` so it is automatically torn down when the layer is released. In Effect v4, `Layer.effect` manages `Scope` directly.",
    "export PoolLive =\n  Layer.scoped(ConnectionPool, acquirePool)",
    ["Layer", "Layer.effect", "Effect.scoped"],
  ],
  Context: [
    "effect",
    "type Context<Services>",
    "Type-safe environment container for service tags and instances.",
    "Represents the dependency environment `R` in `Effect<A, E, R>`, populated with `Context.Service` keys via `Context.empty()` and `Context.make`.",
    "context = Context.empty()",
    ["service", "Layer"],
  ],
  Schedule: [
    "effect",
    "type Schedule<Out, In = Unknown, Error = Never, Env = Never>",
    "Recurrence policy defining repetition and retry behavior.",
    "Configures delays, intervals, exponential backoffs, and iteration bounds for `retry` and `repeat`.",
    "policy = Schedule.exponential(Duration.millis(100)) |> Schedule.upTo({ times: 5 })",
    ["Effect.retry", "Effect.repeat", "Duration"],
  ],
  pipe: [
    "effect",
    "pipe(value, f1, f2, ...): Result",
    "Chains values through functions from left to right.",
    "Utility function for data-first function composition. In FunkScript, the `|>` pipeline operator is preferred syntax and compiles down to `pipe` calls.",
    "res = pipe(\n  5,\n  (n) => n * 2,\n  (n) => n + 1\n)",
    ["|>"],
  ],
  "|>": [
    "operator",
    "expression |> function(args...)",
    "Pipeline composition operator.",
    "Passes the value of the left expression into the right expression: `value |> f` means `f(value)`, `value |> f(a)` means `f(a)(value)`, and `_` selects an explicit argument slot (`value |> f(_, b)` means `f(value, b)`). Compiles to `pipe(...)` or direct function invocation. Bare companion operations resolve only when the source proves a companion module. If multiple companions expose the name and the source is unproven, compilation reports the explicit namespaces to choose from.\n\nUntrusted dictionaries and payloads can be safely decoded directly using `payload |> decode(TargetSchema)`.",
    'formatted = (items: Array<Number>) =>\n  items\n  |> Array.filter((x) => x > 0)\n  |> Array.map((x) => x * 2)\n\ntransformed =\n  Effect.succeed(1)\n  |> map((value) => value + 1)\n  |> timeout("1 second")\n\nvoted =\n  rawPayload\n  |> decode(VotePayload)',
    ["pipe", "Effect.map", "Effect.timeout"],
    undefined,
    [
      {
        language: "F#",
        syntax: "value |> function1 |> function2",
        explanation:
          "F# uses `|>` for left-to-right function application. FunkScript shares that data-flow reading and extends the right-hand stage with partial-argument and companion-operation resolution rules.",
        url: "https://learn.microsoft.com/en-us/dotnet/fsharp/language-reference/functions/#pipelines",
      },
      {
        language: "JavaScript / TypeScript",
        syntax: "value.map(...).filter(...)",
        explanation:
          "Method chains commonly express sequential transformations in JavaScript and TypeScript. FunkScript's pipeline applies named functions from left to right and can chain Effect operations as well as pure functions.",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map",
      },
    ],
  ],
  "|>>": [
    "operator",
    "expression |>> thunkFunction",
    "Pass a deferred expression to a function.",
    "Wraps the expression and earlier pipeline stages in a zero-argument function. Use `_` as a direct call argument to choose where that function goes. The receiving function decides when and how often to evaluate it.",
    "readConfig = (path: String) =>\n  readFile(path) |>> try |> orDie\n\nbuildPage = () =>\n  makePage() |>> sync\n\nchoose = (primary: Option<Number>, findBackup: () => Option<Number>) =>\n  findBackup() |>> Option.orElse(primary, _)",
    ["|>", "Effect.sync", "Option.orElse"],
  ],
  "<-": [
    "operator",
    "binding <- effectExpression",
    "Effect bind operator inside effect blocks.",
    "Extracts the success value from an Effect within an `effect` block, short-circuiting on failure. Desugars to `yield*` in `Effect.gen`.",
    "getName = effect {\n  user <- UserRepo.find(id)\n  => user.name\n}",
    ["effect", "Effect"],
  ],
  "=>": [
    "operator",
    "(param: Type) => body",
    "Function, match arm, and explicit return arrow.",
    "Expression-bodied functions return their expression. Function and effect blocks end with an explicit `=> value`. An effect block can also end with `=> result <- operation()` to bind and return the final effect's success value. Match arms use `=>` to introduce their result.",
    "add = (a: Number, b: Number): Number => a + b",
    ["effect"],
  ],
  RegExp: [
    "primitive",
    "/pattern/flags",
    "A JavaScript regular expression.",
    "Use a regex with String.split, String.replace, String.match or a test pipeline. Escape a delimiter with a backslash.",
    String.raw`digits: RegExp = /^[0-9]+$/`,
    ["String", "test"],
  ],
  "tagged-template": [
    "operator",
    "tag`text ${value}`\ntag<Row>`text ${value}`",
    "Pass template segments and interpolated arguments to a callable tag.",
    "Backtick templates can span multiple lines. A tag receives the string segments and raw interpolated values, so the tag's signature determines the accepted arguments and result. Generic tags accept type arguments before the opening backtick. See [tagged templates](../syntax.md#tagged-templates) for a parameterized SQL example.",
    'import { SqlClient } from "effect/sql"\n\nexport findUser = (id: Number) => effect {\n  sql <- SqlClient.SqlClient\n  => rows <- sql<{ id: Number }>`SELECT id FROM users WHERE id = ${id}`\n}',
    ["String", "effect"],
  ],
  test: [
    "operator",
    "text |> test(pattern)",
    "Check a string against a regular expression.",
    "Returns a Boolean. Each test starts at index zero and leaves the original expression unchanged, including with g or y flags.",
    String.raw`isWord = (text: String) => text |> test(/^\w+$/i)`,
    ["RegExp"],
  ],
  "???": [
    "operator",
    "??? [optionalMessage]",
    "Typed hole placeholder for incomplete code.",
    "A hole placeholder that satisfies any type at compile time but raises a diagnostic or throws an uncatchable defect at runtime if reached. Ideal for rapid prototyping.",
    'todoImplementation = (input: String): Result<String, String> => ??? "implement parser"',
    ["Never"],
  ],
};

/** Complete examples checked against the lexer, parser, and compiler in tests/reference-docs.test.ts. */
export const PARSED_DOC_EXAMPLES: readonly (keyof typeof DOC_MAP)[] =
  Object.keys(DOC_MAP);

export const DOC_CATALOG: Record<string, DocItem> = {};

for (const [
  name,
  [
    category,
    signature,
    summary,
    description,
    snippet,
    seeAlso,
    aliases,
    comparisons,
  ],
] of Object.entries(DOC_MAP)) {
  DOC_CATALOG[name] = {
    name,
    category,
    signature,
    summary,
    description,
    snippet,
    ...(seeAlso ? { seeAlso } : {}),
    ...(aliases ? { aliases } : {}),
    ...(comparisons ? { comparisons } : {}),
  };
}

const comparisonLanguageIds: Record<string, string> = {
  "JavaScript / TypeScript": "typescript",
  TypeScript: "typescript",
  Rust: "rust",
  Kotlin: "kotlin",
  "F#": "fsharp",
};

export function formatLanguageComparisonsMarkdown(
  comparisons: LanguageComparison[] | undefined,
): string {
  if (!comparisons?.length) return "";
  return `### Similar constructs in other languages\n\n${comparisons
    .map(
      (item) =>
        `#### [${item.language}](${item.url})\n\n\`\`\`${comparisonLanguageIds[item.language] ?? "text"}\n${item.syntax}\n\`\`\`\n\n${item.explanation}`,
    )
    .join("\n\n")}`;
}

/**
 * Formats a DocItem into a standardized Markdown string for LSP Hover responses.
 */
export function formatDocToMarkdown(item: DocItem): string {
  const parts: string[] = [];
  parts.push("```funkscript\n" + item.signature + "\n```");
  parts.push("***");
  parts.push(`**${item.name}** (\`${item.category}\`) — ${item.summary}`);
  if (item.description) parts.push(item.description);
  if (item.snippet)
    parts.push("### Example\n```funkscript\n" + item.snippet + "\n```");
  const comparisons = formatLanguageComparisonsMarkdown(item.comparisons);
  if (comparisons) parts.push(comparisons);
  if (item.seeAlso && item.seeAlso.length > 0) {
    parts.push(
      `**See also:** ${item.seeAlso.map((s) => "`" + s + "`").join(", ")}`,
    );
  }
  return parts.join("\n\n");
}

const EXACT_MAP = new Map<string, DocItem>();
const LOWER_MAP = new Map<string, DocItem>();

for (const [key, item] of Object.entries(DOC_CATALOG)) {
  EXACT_MAP.set(key, item);
  const lower = key.toLowerCase();
  if (!LOWER_MAP.has(lower) || key === lower) {
    LOWER_MAP.set(lower, item);
  }
  if (item.aliases) {
    for (const alias of item.aliases) {
      EXACT_MAP.set(alias, item);
      const aliasLower = alias.toLowerCase();
      if (!LOWER_MAP.has(aliasLower) || alias === aliasLower) {
        LOWER_MAP.set(aliasLower, item);
      }
    }
  }
}

export function getDocItem(keyword: string): DocItem | null {
  if (!keyword || typeof keyword !== "string") return null;
  const trimmed = keyword.trim();
  if (trimmed.length === 0) return null;

  if (EXACT_MAP.has(trimmed)) return EXACT_MAP.get(trimmed)!;
  const lower = trimmed.toLowerCase();
  if (LOWER_MAP.has(lower)) return LOWER_MAP.get(lower)!;
  if (!trimmed.startsWith("Effect.") && EXACT_MAP.has("Effect." + trimmed)) {
    return EXACT_MAP.get("Effect." + trimmed)!;
  }
  if (!lower.startsWith("effect.") && LOWER_MAP.has("effect." + lower)) {
    return LOWER_MAP.get("effect." + lower)!;
  }
  return null;
}

export function getHoverDocumentation(keyword: string): string | null {
  const item = getDocItem(keyword);
  return item ? formatDocToMarkdown(item) : null;
}

export function getAllDocKeywords(): string[] {
  return Object.keys(DOC_CATALOG);
}
