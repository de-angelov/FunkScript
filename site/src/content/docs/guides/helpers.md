---
title: Official Helpers
description: Official runtime, Effect guard, interop, record, schema, and testing helpers in FunkScript and when to use each.
---

FunkScript ships small, focused helper subpaths under `funkscript/*`. Use them at
explicit boundaries — Effect validation guards, nullish JS values, untyped
callbacks, optional record fields, and test files — rather than writing ad-hoc
`try/catch`, `ts { }`, or boilerplate `match` branches.

## When to use which helper

| Need | Import | Use instead of |
| --- | --- | --- |
| Fail fast with a typed error in `effect` or `\|>` | `funkscript/effect` | Repetitive `if` / `match` + `Effect.fail(...)` |
| Convert `null`/`undefined`, apply defaults, wrap sync throws | `funkscript/runtime` | Manual `x ?? y`, `try/catch`, or `null` checks |
| Call throwing JS functions or raw `Promise`s inside `effect` | `funkscript/js` | Unchecked `ts { }` or `Effect.tryPromise` boilerplate |
| Pass schema-validated callbacks to JS/React/framework APIs | `funkscript/callback` | Unchecked external callbacks with `any` arguments |
| Omit keys or build exact optional record properties | `funkscript/record` | Spreading `{ a: undefined }` under `exactOptionalPropertyTypes` |
| Reuse existing Zod or Valibot schemas | `funkscript/schema` | Rewriting third-party schemas by hand |
| Write tests without ambient globals (`noGlobalThis`) | `funkscript/test` | Relying on global `describe` / `expect` |

---

## `funkscript/effect` — Effect validation guards

All helpers in `funkscript/effect` are dual (usable both data-first and data-last
in `|>` pipelines) and preserve TypeScript refinements where applicable.

- `requireSomeOr(option, error)` — unwraps `Option.Some` or fails with `error`.
- `requireNoneOr(option, error)` — succeeds with `void` for `Option.None` or fails with `error`.
- `requireTrueOr(condition, error)` — succeeds with `void` when `condition` is `true`.
- `requireFalseOr(condition, error)` — succeeds with `void` when `condition` is `false`.
- `requireSuccessOr(result, error)` — unwraps `Result.Success` or fails with `error`.
- `requireFailureOr(result, error)` — unwraps `Result.Failure` as the success value or fails with `error`.
- `requireOr(value, predicate, error)` — succeeds with `value` if `predicate(value)` holds (preserving type-guard narrowing), or fails with `error`.
- `requireNonEmptyOr(array, error)` — narrows `ReadonlyArray<A>` to `NonEmptyReadonlyArray<A>` or fails with `error`.

```funkscript
import { requireNonEmptyOr, requireSomeOr, requireTrueOr } from "funkscript/effect"

export error NotFound(id: String)
export error EmptyBatch()
export error Unauthorized()

export loadPrimary = (
  items: Array<String>,
  maybeUser: Option<String>,
  isAdmin: Boolean,
) => effect
  _ <- requireTrueOr(isAdmin, Unauthorized())
  nonEmpty <- items |> requireNonEmptyOr(EmptyBatch())
  user <- maybeUser |> requireSomeOr(NotFound("current"))
  => { user, first: nonEmpty[0] }
```

**When to use:** Inside `effect { ... }` steps or pipelines where failure should
short-circuit into the typed error channel. Prefer `match` when both branches
produce values rather than failing.

---

## `funkscript/runtime` — Nullish, default, and sync helpers

- `fromNullishOr(value)` — converts `T | null | undefined` to `Option<NonNullable<T>>`.
- `fromNullishOrElse(value, fallback)` — returns `NonNullable<T>` or calls/returns `fallback`.
- `optionTry(thunk)` — runs a synchronous thunk, returning `Option.some(result)` when non-nullish and `Option.none()` if it throws or returns `null`/`undefined`.
- `withDefault(value, fallback)` — dual fallback helper for `Option` or nullish values.
- `withDefaults(defaults, patch)` — merges a partial object onto defaults, ignoring `undefined` fields in `patch`.
- `expectSync(value)` — runs a purely synchronous `Effect` (or returns a plain value) and throws if the Effect is async or fails.
- `callableSchema(schema)` — wraps an Effect `Schema` so it can also be called as a decoder function.
- `hostConsole` — minimal console logger (`{ log(...values) }`) used when `Console` is not imported.

**When to use:** Use `fromNullishOr`, `withDefault`, and `withDefaults` at
JavaScript/DOM boundaries where `null` or `undefined` can enter. Use
`optionTry` for best-effort sync parsing (such as `JSON.parse`) when you only care
about presence; if you need the error value, use `Effect.try` or
`funkscript/js`. Reserve `expectSync` for synchronous adapters and tests — use
`Effect.run*` in entry modules for application execution.

---

## `funkscript/js` — Wrapping throwing JS and Promises

- `jsInterop(valueOrFn, ...args)` — runs a synchronous function, wraps a `PromiseLike`, or normalizes a value into an `Effect` whose failure type is `JsInteropError`.
- `JsInteropError` — typed `Error` carrying the underlying `cause` and optional `label`.

**When to use:** Whenever you call an untyped or throwing JavaScript library or
a `Promise`-returning API from inside an `effect { ... }` block and want
failures captured in the Effect error channel instead of escaping as raw
exceptions.

---

## `funkscript/callback` — Schema-checked external callbacks

- `checkedSync(inputSchema, outputSchema, fn)` — wraps a synchronous callback, decoding arguments and encoding/validating its return value with Effect schemas.
- `checkedSyncVoid(inputSchema, fn)` — same for void-returning synchronous callbacks (DOM/event listeners).
- `checkedEffect(inputSchema, outputSchema, fn)` — wraps an Effect-returning callback for external callers.
- `checkedPromise(inputSchema, outputSchema, fn)` — wraps an Effect or async callback as a `Promise`-returning JS callback.
- `decodeCheckedRecord(schema, value)` — decodes an untyped record at a boundary, throwing `CallbackBoundaryError` on failure.
- `CallbackBoundaryError` — structured error raised when boundary decoding/encoding fails.

**When to use:** Pass FunkScript handlers to React, Express, browser APIs, or
third-party TypeScript libraries that invoke callbacks with untrusted runtime
inputs. See [Callback boundaries](https://github.com/de-angelov/FunkScript/blob/main/docs/callback-boundaries.md) for boundary limits.

---

## `funkscript/record` — Exact optional properties and safe omit

- `optionalProperty(key, value)` — returns `{ [key]: value }` when `value !== undefined`, or `{}` when `undefined` (safe with `exactOptionalPropertyTypes`).
- `propertyPresence(record, key)` — checks whether `key` is present with a defined value.
- `omit(record, keys)` — returns a shallow copy without `keys`, typed via `DistributiveOmit<T, K>` so discriminated unions stay intact.

**When to use:** Use `optionalProperty` when constructing options objects from
optional values without writing `undefined` properties. Use `omit` when stripping
internal fields from records or union members.

---

## `funkscript/schema`, `funkscript/zod`, `funkscript/valibot` — Schema adapters

- `fromZod(zodSchema)` / `toZod(effectSchema)` — convert between Zod and Effect `Schema` (`funkscript/zod` or `funkscript/schema`).
- `fromValibot(valibotSchema)` / `toValibot(effectSchema)` — convert between Valibot and Effect `Schema` (`funkscript/valibot` or `funkscript/schema`).

**When to use:** When integrating an existing Zod or Valibot codebase incrementally
without rewriting all schemas. For details and conversion limits, see the
[Zod guide](../interop-zod/) and [Valibot guide](../interop-valibot/).

---

## `funkscript/test` — Runner-agnostic test imports

Re-exports `describe`, `it`, `test`, `expect`, `assert`, `beforeAll`, `beforeEach`,
`afterAll`, `afterEach`, and `vi` from the active test runner (`vitest` or
`bun:test` globals).

**When to use:** In all `.fun` test files so tests remain explicit, type-checked,
and compatible with `noGlobalThis: true` in `funkscript.config.json`.
