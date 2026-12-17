# Language and Ecosystem Compatibility Policy

This document defines FunkScript's compatibility policy across three key evolutionary areas:

1. **Effect compatibility aliases** and upstream synchronization.
2. **Breaking language and syntax changes** and deprecation lifecycle.
3. **Type-directed pipeline companion resolution** and ambiguity diagnostics without priority fallback.

FunkScript is pre-1.0 and has no existing users whose compatibility must be preserved. Before 1.0, the project may make breaking changes to correct inconsistencies, remove obsolete constructs, or define a coherent public API. The 1.0 release is intended to support all implemented and exposed features, including features documented as partial within their stated limits. After 1.0, the semver policy below applies to documented language behavior and public APIs.

---

## 1. Core Compatibility Guarantees and Project Status

### Pre-1.0 and 1.x Compatibility Status

FunkScript is currently pre-1.0 (the package version is maintained in `package.json`). Before 1.0:

- The language syntax, typechecker, compiler, and standard library bindings evolve rapidly.
- Breaking changes may be introduced in any pre-1.0 release to correct design defects, improve type safety, and establish the 1.0 contract. Release notes should identify user-visible changes.
- No historical shims, legacy-syntax edition flags, or multi-release transitional wrappers are maintained for obsolete constructs. Active CLI and `funkscript.config.fun` flags (`--no-ts`, `--no-global-this`, `--bare-pipelines`, `--no-deep-destructure`, and `effectOnly`) enforce stricter project dialect restrictions rather than backwards-compatibility modes.

Starting with 1.0:

- Documented language semantics and documented public package APIs follow semver. Breaking changes require a major version; additive features may be released in a minor version.
- Bug fixes may change behavior only when correcting behavior that contradicts the documented contract. Such corrections must be called out in release notes when they may affect users.
- Deprecated public APIs should have a transition period where practical. The project may remove an API without a transition when retaining it is unsafe or technically impractical, and must explain that decision in release notes.
- The supported feature set includes implemented and exposed behavior, including AssemblyScript integration and partial features within their documented boundaries. Planned and unimplemented features are not part of the 1.0 contract.

### The Strict Zero-Alias Invariant

Before 1.0, the Strict Zero-Alias invariant means that:

- **No legacy alias accumulation:** FunkScript does not retain parallel naming schemes or multiple syntactic ways to express the same underlying construct.
- **Immediate upstream alignment:** Public module member names match the installed Effect v4 ecosystem exports directly.
- **Fail-fast compile-time diagnostics:** Deprecated, obsolete, or ambiguous forms produce immediate, actionable compile-time errors citing canonical alternatives.
- **Lean compiler surface:** The compiler, parser, and emitter remain clean and maintainable without technical debt from dead compatibility layers.

---

## 2. Effect Aliases and Upstream Synchronization

### Upstream Effect Ecosystem Alignment

FunkScript is built natively on the Effect ecosystem (targeting Effect v4+). Companion modules (`Array`, `Chunk`, `Duration`, `Effect`, `Layer`, `Option`, `Result`, `Schedule`, `Schema`, `Stream`, `String`, `Struct`) are imported directly from `"effect"`.

### Effect Upstream Changes

Before 1.0, FunkScript may adopt upstream Effect names immediately and remove obsolete aliases. After 1.0, when upstream Effect renames, restructures, or deprecates exports:

1. **Compatibility review:** The project decides whether the upstream change is a bug fix, additive improvement, or breaking change under FunkScript's published contract.
2. **Semver applies:** A change that breaks documented FunkScript behavior requires a major release. A compatibility alias or deprecation period may be used where practical.
3. **Document the decision:** Release notes and the compatibility guide identify the canonical spelling and any transition path.

### Code Examples: Effect Aliases

#### Example: Effect Error Recovery

Effect v4 renamed `catchAll` to `catch`. In FunkScript:

```funkscript
# Obsolete alias (rejected):
export recover = task |> catchAll((err) => Effect.succeed("fallback"))

# Canonical Effect v4 operation:
export recover = task |> catch((err) => Effect.succeed("fallback"))
```

#### Example: Fiber Forking

Effect v4 uses `forkChild` for spawning managed child fibers:

```funkscript
# Obsolete Effect alias (rejected):
export spawned = effect {
  fiber <- task |> fork
  => fiber
}

# Canonical Effect v4 operation:
export spawned = effect {
  fiber <- task |> forkChild
  => fiber
}
```

---

## 3. Breaking Language and Syntax Changes Protocol

### Protocol Principles

When language syntax, grammar, or AST semantics evolve:

1. **Static Rejection:** Deprecated syntax is rejected at parse time or during semantic validation.
2. **Actionable Diagnostics:** Error messages must cite the canonical replacement and highlight the exact source span.
3. **No Silent Semantic Shifts:** The compiler never silently converts legacy syntax into new syntax if runtime semantics could diverge or mask developer intent.
4. **No Automated CLI Codemods (TASK-104 & TASK-166):** Unattended CLI migration commands (such as `funkscript migrate`) have been formally declined to avoid silent semantic corruption. Codebases rely strictly on immediate, actionable compiler diagnostics to guide developers during manual updates.

### Major Implemented Syntax Rules and Protocols

#### Explicit Return Invariant

Multi-statement function blocks and `effect` blocks require an explicit `=> value` return, with one targeted parser exemption in multi-statement function bodies: trailing bare expressions without `=>` are rejected by the parser **unless** the final expression in a multi-statement function block is a `MatchExpression` (`match ...`) or an `EffectBlockExpression` (`effect { ... }` / `effect.unscoped { ... }`). `effect` blocks always require an explicit `=> returnValue` with no trailing-expression exemption:

```funkscript
# Outdated syntax (rejected: ParseError - Function block must end with an explicit '=> returnValue'):
sum = (a: Number, b: Number) => {
  a + b
}

# Canonical syntax:
sum = (a: Number, b: Number) => {
  => a + b
}

# Permitted multi-statement function exemptions (trailing MatchExpression / EffectBlockExpression):
classify = (x: Number) => {
  label = "value"
  match x
    | 0 => "{label}: zero"
    | _ => "{label}: nonzero"
}
```

_Note:_ Single-expression lambda bodies (`(a, b) => a + b`) and single-statement function blocks also do not require `=>`.

#### Numeric-Only Relational Operators

The relational operators `<`, `<=`, `>`, and `>=` are strictly restricted to proven numeric operands. Applying relational operators to strings, records, or domain types is statically rejected:

```funkscript
# Invalid (rejected: Operator '<' cannot be applied to types 'string' and 'string'):
isEarlier = (a: String, b: String) => a < b

# Canonical domain ordering via Effect Order:
import { Order, String } from "effect"
isEarlier = (a: String, b: String) => Order.lessThan(String.Order)(a, b)
```

#### Value Equality vs. Reference Identity

Value equality uses `#=` and `#!` (compiling to `Equal.equals`). Reference identity uses `@=` and is restricted to non-primitive reference types:

```funkscript
# Invalid (rejected: Reference identity '@=' cannot be used with primitive values):
isSame = (a: Number, b: Number) => a @= b

# Canonical structural value equality:
isSame = (a: Number, b: Number) => a #= b
```

---

## 4. Type-Directed Pipeline Companion Resolution and Ambiguity Policy

### How Pipeline Resolution Works

FunkScript pipelines (`value |> stage(...)`) allow bare stage names to resolve to companion module methods based on the inferred type of the receiver expression:

1. **Type Inference Pass:** In `inferPipelineCompanions`, the compiler analyzes the pipeline input expression within the TypeScript compilation context.
2. **Proven Receivers:** If the receiver expression has a proven type corresponding to an Effect or `effect/http` companion module (`Array`, `Option`, `Result`, `Effect`, `Stream`, `Chunk`, `Layer`, `Schedule`, `Schema`, `Record`, `String`, `DateTime`, `Config`, `Cause`, `Exit`, `Redacted`, `Deferred`, `Queue`, `PubSub`, `Fiber`, `HashMap`, `HashSet`, `HttpClient`, `HttpClientRequest`, `HttpClientResponse`, `HttpServerResponse`, `Headers`, `Cookies`, `UrlParams`), bare operations in [`PIPELINE_COMPANION_CATALOG`](../src/compiler/pipelines/catalog.ts) are automatically dispatched to that companion module.
3. **Domain-Scoped `Number`, `Duration`, `Struct`, and `es-toolkit` Resolution:** Non-catalog helpers follow the same strict proven-receiver rule and never fall back unconditionally when the receiver is unproven (`any`, `unknown`, or a mixed union):
   - **`Number` (`lessThan`, `lessThanOrEqualTo`, `greaterThan`, `greaterThanOrEqualTo`, `between`, `isLessThan`, `isLessThanOrEqualTo`, `isGreaterThan`, `isGreaterThanOrEqualTo`, `increment`, `decrement`):** Comparison stages require a proven `Number` or `DateTime` receiver (so `between` and `is*` comparisons never silently default to `Number` or `DateTime` when unproven or given `Number | DateTime`); `increment` and `decrement` require a proven `Number` receiver.
   - **`Duration` (`seconds`, `millis`, `minutes`, `hours`, `days`):** Resolve to `Duration.<unit>` only on a proven `Number` receiver (`2 |> seconds`); unproven or non-numeric receivers require explicit `Duration.<unit>` qualification or a typed receiver.
   - **`Struct` (`pick`, `omit`):** Resolve to `Struct.pick([...])` and `Struct.omit([...])` only on a proven record or `Struct` receiver (record literals, typed object/record parameters, `Record<K, V>`, or struct/schema values). Unproven (`any`/`unknown`) or non-record receivers are rejected and must use a typed receiver or explicit `Struct.pick(...)` / `Struct.omit(...)`.
   - **`es-toolkit` stages:** Bare `es-toolkit` stages resolve only for matching proven receiver types — string helpers (`slug`, `camelCase`, `snakeCase`, `kebabCase`, `pascalCase`, `constantCase`, `capitalize`, `lowerCase`, `upperCase`, `deburr`, `words`) require `String`; math data-last helpers (`clamp`, `round`, `inRange`) require `Number` (while `DateTime.clamp` resolves on `DateTime`, so unproven `clamp` reports ambiguity between `Math.clamp(...)` and `DateTime.clamp(...)`); collection math helpers (`sum`, `mean`, `median`) require `Array`; and timing helpers (`debounce`, `throttle`) require a proven function receiver (while `Stream.debounce` / `Stream.throttle` resolve on `Stream`, so unproven `debounce`/`throttle` report ambiguity with `Stream`). Explicit `String.<op>`, `Math.<op>`, `DateTime.<op>`, `Stream.<op>`, or explicit `import { ... } from "es-toolkit"` remain available as escape hatches.

For example, when the receiver is a proven array:

```funkscript
# Source:
export incremented = [1, 2, 3] |> map((x) => x + 1)

# Emitted TypeScript:
export const incremented = Array.map([1, 2, 3], (x) => (x + 1));
```

### The Zero Priority Fallback Policy

FunkScript strictly rejects priority fallback, default companion weighting, and heuristic guessing:

- The compiler **never** defaults to `Array`, `Effect`, `Number`, `Duration`, `Struct`, or `es-toolkit` simply because they are common companions.
- Every companion module in the catalog participates on equal footing.
- If the receiver type is unproven, untyped (e.g. `any`, `unknown`), or a mixed union where companions diverge, the bare stage name is treated as ambiguous.

### Ambiguity Diagnostics Contract

When a bare stage matches multiple candidate modules in [`PIPELINE_COMPANION_CATALOG`](../src/compiler/pipelines/catalog.ts) and the receiver cannot be proven to a single companion, the compiler throws a `PipelineResolutionError`:

```
<name> is ambiguous for this pipeline; the receiver type does not prove a companion. Type or decode the receiver, or write a qualified stage such as <Module1>.<name>(...), <Module2>.<name>(...), or <Module3>.<name>(...).
```

When the receiver's type is known but still spans multiple possible companions (for
example a nullable `Option` or another union), the diagnostic names the companions
the receiver matches instead, for example:

```
map is ambiguous for this pipeline; the receiver type Option<number> | undefined matches Option. Write Option.map(...) explicitly or narrow the receiver (or lift nullable JS values with fromNullishOr(...) first).
```

### Code Examples: Pipeline Ambiguity

#### Ambiguous Bare Stage (Compile Error)

In the function below, `data` has an unannotated/unproven parameter type:

```funkscript
# Ambiguous bare call without a proven receiver type:
export process = (data) => data |> map((x) => x + 1)
```

**Compiler Diagnostic:**

```
PipelineResolutionError: map is ambiguous for this pipeline; the receiver type does not prove a companion. Type or decode the receiver, or write a qualified stage such as Array.map(...), Effect.map(...), or Option.map(...).
```

#### Disambiguation Approaches

Developers resolve ambiguity by providing explicit companion qualification or type annotations:

**Approach A: Explicit Companion Call (Recommended)**

```funkscript
export processArray = (data) => data |> Array.map((x) => x + 1)
export processOption = (data) => data |> Option.map((x) => x + 1)
```

**Approach B: Proven Receiver Type via Type Annotation or Local Binding**

```funkscript
export processArray = (data: Array<Number>) => data |> map((x) => x + 1)

export processOption = () => {
  item = Option.some(10)
  => item |> map((x) => x + 1)
}
```

### Tooling and LSP Integration

The Language Server Protocol (LSP) implementation supports developers when encountering ambiguous stages:

- **Hover Help:** Hovering over an ambiguous bare stage displays documentation listing all candidate companion modules and their explicit calling syntax.
- **Completions:** Autocompletion actively suggests explicit qualified alternatives (e.g., `Array.map`, `Option.map`, `Effect.map`) when typing pipeline stages.

---

## 5. Policy Summary Matrix

| Domain                   | Policy                 | Compiler / Tooling Behavior                                                                                                                                                 | Developer Action                                                                      |
| ------------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Effect Aliases**       | Semver after 1.0       | Pre-1.0 aliases may be removed immediately; after 1.0, breaking changes follow the published semver policy.                                                                 | Use documented canonical Effect v4 operation names.                                   |
| **Breaking Syntax**      | Static Rejection       | Parse/compile error citing canonical syntax; zero codemod rewrite risk.                                                                                                     | Update syntax manually using compiler diagnostic guidance.                            |
| **Pipeline Resolution**  | Type-Directed          | Resolved via receiver type inference using TypeScript compilation context.                                                                                                  | Write idiomatic pipelines with typed inputs or local bindings.                        |
| **Pipeline Ambiguity**   | Zero Priority Fallback | `PipelineResolutionError` listing all candidate companions; no guessing.                                                                                                    | Explicitly qualify bare stages (e.g. `Array.map`) or annotate receiver.               |
| **Relational Operators** | Number-Only            | Statically reject non-numeric comparisons with actionable error.                                                                                                            | Use explicit Effect `Order` instances for string and domain types.                    |
| **Explicit Returns**     | Explicit Invariant     | Parser rejects trailing bare expressions in `effect` blocks and multi-statement function blocks (except trailing `MatchExpression` / `EffectBlockExpression` in functions). | Terminate blocks with `=> returnValue` (or a trailing `match`/`effect` in functions). |

---

## 6. Related Documentation

- [Language Syntax Guide](syntax.md) — Authoritative reference for implemented language syntax and rules.
- [Tooling Guide](tooling.md) — CLI commands, package scripts, and migration decisions.
- [Language Catalogue](reference/language.md) — Generated reference for hover documentation.
- [Design Survey: Compatibility Policy Options](archive/design-compatibility-policy.md) — Historical survey leading to the TASK-102 decision.
