---
title: Project configuration
description: Configure formatter options, compiler rules, folder policies and Git comparisons.
---

Create `funkscript.config.fun` in your project root. Export a single literal
record. Omit settings to keep their defaults. For example, this project
enforces stricter rules in its domain modules.

```funkscript
export config = {
  format: { pipelineStyle: "bare", lineWidth: 100 }
  rules: {
    maxMatchDepth: 2
    barePipelines: ["app/domain"]
    maxDestructureDepth: { limit: 2, paths: ["app/domain"] }
    allowEarlyReturns: false
    allowHoles: ["drafts"]
  }
  boundaries: {
    noTs: ["app/domain", "app/services"]
    noGlobalThis: true
    effectOnly: ["app/domain"]
  }
  compiler: { modularEffectImports: false }
}
```

Run these commands from the project root. `show` includes defaults and
directory lists. Add `--file` to resolve those lists for a specific file,
even before creating it. `rules` gives an agent the active restrictions,
diagnostic codes, fixes and a verification command. The separate `suggestions`
list contains optional review steps.

```sh
funkscript config show
funkscript config show --file app/domain/model.fun --json
funkscript config rules --file app/domain/model.fun --json
```

The default `rules.maxMatchDepth` is `2`. An outer match counts as one.
Entering an arm body adds one level, and each function starts over.
Set `1` for the previous strict limit or `0` for unlimited depth.
A `catch` arm adds a level, but the `catch` itself is exempt.
The same limits apply to `tailrec` functions.

Set `rules.maxDestructureDepth` to an integer from 1 to 10 for a project-wide limit.
Use `{ limit: 2, paths: ["app/domain"] }` to restrict only the listed directories.
Omit the setting for unlimited depth. Replace `noDeepDestructure: true` with
`rules: { maxDestructureDepth: 2 }`. For an old directory list, use the scoped
record above and retain any custom limit. Replace `--no-deep-destructure` with
`--max-destructure-depth 2`. The numeric flag overrides the project limit for all files
in that invocation.

Use only `entry`, `format`, `rules`, `boundaries` and `compiler` at the top level.
Move flat settings into their groups. For example, put `noTs` under `boundaries`,
`maxMatchDepth` under `rules`, and `modularEffectImports` under `compiler`.
In the report, `entry: null` indicates automatic entry detection
and `maxDestructureDepth: null` indicates no configured depth limit.

Use `funkscript check app/ --no-ts` in CI to reject TypeScript and AssemblyScript escapes
inside audited directories. Project-wide rules such as `noTs`, `noGlobalThis`,
`barePipelines`, `maxDestructureDepth`, and `effectOnly` are configured in
`funkscript.config.fun` and applied by `check`, `build`, `run`, the LSP, and the plugins.

### Architectural boundaries

Use `boundaries` and `rules` in `funkscript.config.fun` to enforce team conventions across folders (`true` for the whole project, or an array of directory prefixes):

| Setting | Group | Purpose |
| --- | --- | --- |
| `noTs` | `boundaries` | Disallow `ts { }`, `as { }`, and `js` interop escapes |
| `noGlobalThis` | `boundaries` | Disallow `globalThis` access in FunkScript modules |
| `effectOnly` | `boundaries` | Require explicit `effect` / `Effect` boundaries in listed folders |
| `barePipelines` | `rules` | Enforce bare pipeline stages instead of redundant qualifiers |
| `allowEarlyReturns` | `rules` | Allow or disallow early `return` statements |
| `allowHoles` | `rules` | Restrict typed holes (`???`) to draft folders |
| `maxMatchDepth` / `maxDestructureDepth` | `rules` | Cap nesting depth for `match` and destructuring |

### Formatting

Set formatter options under `format`:

```funkscript
export config = {
  format: { indentSize: 2, lineWidth: 100, pipelineStyle: "bare" }
}
```

`indentSize` is an integer from 1 to 8 (default 2), `lineWidth` from 40 to 240
(default 100), and `pipelineStyle` is `"bare"` (the default) or `"qualified"`.
The CLI, language server, and Prettier plugin use the nearest config above the
file. Project indentation takes precedence over editor and Prettier preferences. See the
[formatter guide](../../guides/tooling/#formatter) for examples.

### Optional authoring rules

Add `strict: true` inside `rules` to enable the opt-in project-wide warnings.
Each rule accepts `"off"`, `"warning"` or `"error"`. Explicit settings win.
You can also enable individual rules with `strict` omitted. Separately,
`requireCheckedCallbacks` defaults to `"warning"` and can be escalated to
`"error"` to reject callback contracts that have no generated checked decoder.

```funkscript
export config = {
  rules: {
    strict: true
    requireExplicitExports: "error"
    noWildcardMatch: "off"
    maxParameters: 4
    maxPipelineLength: { limit: 6, severity: "error" }
  }
}
```

| Rule                     | What the checker reports                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noOrDie`                | Direct `Effect.orDie` calls and pipeline stages that convert failures into defects.                                                                                                                |
| `noSwallowedErrors`      | `Effect.ignore` and broad `catch`, `catchAll` or `catchCause` callbacks that directly return `Effect.succeed` or `Effect.void` without referencing the failure. Tagged recovery stays allowed.     |
| `noUnusedBindings`       | Unused private and local binding declarations. Prefix intentional discards with `_`.                                                                                                               |
| `requireExplicitExports` | Exported function expressions without a return annotation or binding type.                                                                                                                         |
| `noWildcardMatch`        | Top-level wildcard arms in value matches. Guards in subjectless matches and `catch` defaults are allowed.                                                                                          |
| `requireTailrec`         | Direct self-calls in named functions missing `tailrec`. The compiler always validates annotated functions.                                                                                         |
| `noConsole`              | Direct references to global `console` or `globalThis.console` in FunkScript. Raw escapes are opaque.                                                                                               |
| `preferOption`           | Explicit `JSNullish` types, including interop signatures. Keep this off if the project needs those signatures.                                                                    |
| `requireTypedErrors`     | String or number literals passed to `Effect.fail` and explicit broad `Unknown`, `String`, `Number` or `Boolean` error types, including union members. Aliases and inferred types are not expanded. |
| `noBrandWidening` | Effect-branded primitives stored in explicitly typed primitive bindings, returned through primitive annotations or assigned to contextually typed record fields. |
| `noSentinelValue` | A two-arm Option match returns an ID in `Some` and zero or empty text in `None`. |
| `noDuplicateSchema` | Same-module record schemas with identical fields and types in any order. Skips single-field records, generic parameters, defaults and inline refinements. |
| `noInvalidState` | Related Boolean flags for a request or session, such as `isLoading` and `isLoaded`, that may describe exclusive states. |
| `noLossyFallback` | A `Schema.decodeUnknownOption` result defaults to zero, empty text, an empty collection or an empty record through `getOrElse` or a `None` branch. |
| `requireCheckedCallbacks` | Callback-bearing contracts for which no checked decoder was generated, with the specific unsupported reason. Defaults to `"warning"`; set to `"error"` to treat unchecked callback boundaries as unsafe. |
| `maxFunctionLength`      | More than 50 source lines from function start through end.                                                                                                                                         |
| `maxParameters`          | More than 5 function parameters.                                                                                                                                                                   |
| `maxPipelineLength`      | More than 8 stages after the initial value.                                                                                                                                                        |

For the last three rules a positive integer sets a warning limit. Use a
record with `limit` and `severity` to set both. A severity alone uses the
built-in limit. Existing depth settings are independent of `strict`.

The opt-in checks default to off. `requireCheckedCallbacks` defaults to a
warning independently of `strict`. With no opt-in,
literal failures keep the existing `FS_UNTYPED_ERROR` warning. Setting
`requireTypedErrors` explicitly or enabling `strict` gives this rule control of
that warning too.

For a focused domain review, start with `noBrandWidening: "error"` and
`noLossyFallback: "warning"` in `rules`. The brand check uses the inferred
Effect brand. It leaves arithmetic and ordinary primitive function arguments
alone. The other four checks use local syntax. The fallback check follows one
local decoder binding and skips arbitrary helpers. Review the intent before
changing code. For example, an unavailable optional tag list might reasonably
default to `[]`, while a malformed feed should surface an error. Identical
schemas can also represent independent contracts that will evolve separately.

Run `funkscript check --json` for diagnostics. Warnings allow a successful
check unless you pass `--warnings-as-errors`. These checks run during type
checking. Emit-only transforms and commands that skip checks cannot enforce
them.

### Compare a change with Git

```sh
funkscript check src --against origin/main --json
```

`--against` compares a locally available commit with the working tree,
including uncommitted changes. It never checks out the ref. Pass a directory
to catch deleted files and untracked additions there. With no paths the
command checks `src` if present on either side, otherwise the project root.
The current sources must pass type checking first. In JSON, check
`comparison.completed` before relying on the comparison.

These three rules run only with `--against`. They default to `"warning"`
regardless of `strict`. Set individual entries under `rules` to `"error"`
for CI or `"off"` to skip them. `--warnings-as-errors` also applies.

| Rule                    | What changes trigger a diagnostic                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `preservePublicApi`     | An exported name disappears from a file, or its kind or displayed type changes. New exports are allowed.                                                     |
| `preserveErrorChannels` | An existing export gains, loses or changes its top-level Effect error channel, including a function returning an Effect.                                     |
| `noNewEscapes`          | Added or edited raw TypeScript or `js` interop, including duplicate occurrences. Moving an unchanged escape within the same declaration and file is allowed. |

The checker compares type strings from the query engine. A parameter rename
can trigger review, and changes behind an unchanged alias can be missed.
Both snapshots use the installed dependencies and current TypeScript settings.
File renames count as removals and additions. Escape comparisons use the
full source span, so edits inside an escape can trigger review even when
behavior stays the same.

Each JSON finding includes `symbol`, `before`, `after` and `changeId`.
After reviewing an intentional change, pass its exact ID with
`--accept-change <id>`. Use a comma-separated list for multiple findings.
The CLI rejects unmatched IDs and lists accepted IDs in `comparison.accepted`.
An acknowledgement applies only to that invocation.
