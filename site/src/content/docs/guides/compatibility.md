---
title: Compatibility
description: FunkScript's pre-1.0 and 1.x compatibility policy, breaking syntax rules, pipeline ambiguity diagnostics, and how to migrate.
---

FunkScript is pre-1.0 and has no existing users whose compatibility must be preserved. Before 1.0, breaking changes may be made to correct inconsistencies, remove obsolete constructs, or define the public API. The 1.0 release is intended to support all implemented and exposed features, including partial features within their documented limits. After 1.0, documented language behavior and public APIs follow semver.

## Policy at a glance

| Area                 | Policy                 | What the compiler does                                        | What you do                                              |
| -------------------- | ---------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| Effect aliases       | Semver after 1.0       | Pre-1.0 aliases may be removed; post-1.0 breaks follow semver | Use documented canonical Effect v4 names                 |
| Breaking syntax      | Static rejection       | Parse/compile error citing canonical syntax                   | Update code manually using the diagnostic                |
| Pipeline resolution  | Type-directed          | Resolves bare stages from the receiver's inferred type        | Type your pipeline inputs or bind them locally           |
| Pipeline ambiguity   | Zero priority fallback | `PipelineResolutionError` listing every candidate companion   | Qualify the stage (`Array.map`) or annotate the receiver |
| Relational operators | Number-only            | Rejects non-numeric comparisons                               | Use Effect `Order` for strings and domain types          |
| Explicit returns     | Explicit invariant     | Rejects trailing bare expressions in blocks                   | End multi-statement blocks with `=> value`               |

## Pre-1.0 and 1.x compatibility

- Language syntax, the typechecker, the compiler, and standard library bindings evolve rapidly.
- Before 1.0, breaking changes may land in any release to fix design defects, improve type safety, and establish the 1.0 contract. Release notes should identify user-visible changes.
- No transitional wrappers, compatibility flags, or multi-release shims are maintained for obsolete constructs.
- From 1.0, breaking changes to documented behavior or public APIs require a major version. Additions may ship in minor versions; deprecations should provide a transition period where practical.
- Implemented and exposed features, including AssemblyScript integration and partial features within documented limits, are in 1.0 scope. Planned and unimplemented features are not.

## Effect aliases

Companion modules (`Array`, `Chunk`, `Duration`, `Effect`, `Layer`, `Option`, `Result`, `Schedule`, `Schema`, `Stream`, `String`, `Struct`) are imported directly from `"effect"`. Before 1.0, FunkScript may adopt upstream names immediately. After 1.0, changes to documented FunkScript behavior follow the semver policy, even when they originate upstream.

```funkscript
# Obsolete (rejected)
export recover = task |> catchAll((err) => Effect.succeed("fallback"))

# Canonical Effect v4
export recover = task |> catch((err) => Effect.succeed("fallback"))
```

The same applies to fiber forking: use `forkChild`, not `fork`.

## Breaking syntax rules

### Explicit returns

Multi-statement function blocks and `effect` blocks must end with an explicit `=> value`. A trailing bare expression is a parse error.

```funkscript
# Rejected: braced regular function bodies are no longer supported
sum = (a: Number, b: Number) => {
  => a + b
}

# Canonical
sum = (a: Number, b: Number) => a + b
```

Single-expression lambdas such as `(a, b) => a + b` are unaffected.

### Numeric-only relational operators

`<`, `<=`, `>`, and `>=` only accept proven numeric operands. Comparing strings, records, or domain types is rejected; use Effect `Order` instead.

```funkscript
# Rejected: Operator '<' cannot be applied to types 'string' and 'string'
isEarlier = (a: String, b: String) => a < b

# Canonical
import { Order, String } from "effect"
isEarlier = (a: String, b: String) => Order.lessThan(String.Order)(a, b)
```

### Value equality vs. reference identity

Use `#=` and `#!` for structural value equality (compiled to `Equal.equals`). Use `@=` for reference identity, and only on non-primitive reference types.

```funkscript
# Rejected: Reference identity '@=' cannot be used with primitive values
isSame = (a: Number, b: Number) => a @= b

# Canonical
isSame = (a: Number, b: Number) => a #= b
```

## Pipeline resolution and ambiguity

Bare pipeline stages resolve to companion module methods based on the inferred type of the receiver. The compiler never defaults to `Array` or `Effect` just because they are common: every catalog entry competes on equal footing.

```funkscript
# Source: receiver is a proven array
export incremented = [1, 2, 3] |> map((x) => x + 1)

# Emitted TypeScript
export const incremented = Array.map([1, 2, 3], (x) => (x + 1));
```

When the receiver is unproven (`any`, `unknown`, or a diverging union), the bare stage is ambiguous and the compiler raises a `PipelineResolutionError`:

```
map is ambiguous for this pipeline; write Array.map(...) or Option.map(...) or Result.map(...) or ...
```

Resolve it in one of two ways:

```funkscript
# A. Explicit companion qualification (recommended)
export processArray = (data) => data |> Array.map((x) => x + 1)

# B. Prove the receiver type
export processArray = (data: Array<Number>) => data |> map((x) => x + 1)

export processOption = () =>
  item = Option.some(10)
  => item |> map((x) => x + 1)
```

The LSP helps here: hover over an ambiguous stage lists the candidate companions, and completions suggest explicit qualified forms.

## Migration guidance

There is no automated migration command. Unattended CLI codemods were declined because they risk silent semantic corruption. Migrate by hand, letting the compiler diagnostics drive each change:

1. Run `funkscript check` and read each diagnostic; it cites the canonical replacement.
2. Replace obsolete Effect aliases with their Effect v4 names (`catchAll` → `catch`, `fork` → `forkChild`).
3. Add `=> value` to the end of multi-statement function and `effect` blocks.
4. Rewrite string or domain comparisons with the matching Effect `Order` instance.
5. Switch primitive comparisons from `@=` to `#=`.
6. Qualify ambiguous pipeline stages (for example `Array.map`) or annotate receiver types.
7. Re-run `funkscript check` and `funkscript fmt --check` until clean.

## Related documentation

- [Syntax](../../guides/syntax/) — canonical authoring reference.
- [Tooling](../../guides/tooling/) — CLI commands and workflow.
- `docs/compatibility.md` in the repository — full policy text and rationale.
