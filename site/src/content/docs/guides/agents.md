---
title: "Working with AI coding agents"
description: "Use the project skill, CLI diagnostics and inferred types to verify AI-assisted edits."
---

Give the agent one behavior to implement, the project’s FunkScript skill and a
way to verify the result. The same workflow works with Codex, Claude Code or
a chat model that can read pasted source and compiler output.

## Start with the project

`funkscript init` writes [the authoring skill](https://github.com/de-angelov/FunkScript/blob/main/.agents/skills/funkscript/SKILL.md)
to `.agents/skills/funkscript/SKILL.md`. Ask the agent to read it explicitly
if it has not loaded it. For an existing app, open the linked skill or copy
it into the project. Running `init --force` can overwrite project files.

Read `package.json`, `funkscript.config.fun` if present, and a nearby test.
Use the installed compiler. In an npm app, replace `funkscript` below with
`npx --no-install funkscript`. In a built compiler checkout use
`node dist/cli/index.js`. For chat without tools, paste the relevant source,
the compiler version and the first diagnostic. Omit credentials and private data.

## Write app code in FunkScript, not TypeScript

Do not move an app module to `.ts`/`.tsx` just because an Effect library or
framework is TypeScript-first. Effect, Effect UI (`effect/ui`), HTTP routers,
SQL, and browser SPAs are consumed from `.fun`/`.funx`; use the FunkScript Vite
or Bun plugin. Reserve TypeScript for external declarations (`*.d.ts`), shared
wire-contract types, and narrow FFI boundaries. For Effect UI components, use
`step` instead of `$`, put `update` in a named function, and call FunkScript
tagged-union constructors directly (`ClickedSet(value)`). See the authoring
skill for a complete Effect UI counter example.

## Check the three canonical idioms first

Before writing a module, check these conventions so generated code matches the
language style instead of TypeScript habits:

1. **Import local FunkScript modules with source paths** (`./repo.fun`,
   `./page.funx`). The compiler rewrites them to `.js` specifiers in emitted
   TypeScript. Existing `.js` specifiers still work, but `.fun`/`.funx` is the
   canonical source form and makes mixed Funkscript/TypeScript modules clear.
2. **Use service-layer sugar** instead of `Layer.effect(Service, effect { ... })`:

```funkscript
export RepoLive =
  Repo {
    effect {
      database <- Database
      => {
        list: () => database.list()
      }
    }
  }
  |> provide(DatabaseLive)
```

3. **Use bare companion stages in pipelines** when the receiver type is proven
   (`xs |> filter(...) |> map(...)`, `name |> trim |> toLowerCase`,
   `effect |> mapError(f) |> provide(Live)`). Keep constructors/direct calls
   qualified (`Effect.succeed`, `Option.some`, `Array.makeBy`). Qualify a stage
   only when the receiver is unknown/a union or the checker cannot prove the
   companion (for example a raw SQL `Statement` before it is run, or a curried
   generic call).

See [services and layers](https://github.com/de-angelov/FunkScript/blob/main/docs/syntax.md#10-services-and-layers),
[pipelines](https://github.com/de-angelov/FunkScript/blob/main/docs/syntax.md#51-type-directed-pipeline-resolution-auto-namespace), and
[modules](https://github.com/de-angelov/FunkScript/blob/main/docs/syntax.md#11-modules) for full examples.

## Review application code

Trace a request from input to render. Use the [article page walkthrough](../article-page/)
to check each decision against a working example.

- **Inputs.** Decode untrusted values. Use schema refinements for positive
  integers and nonempty titles. Use separate `Schema.brand` types for user,
  article and comment IDs.
- **Optional updates.** When a local service method accepts a schema with
  `title?: JSNullish<String>`, use `match fields.title` in the inline callback.
  Keep a missing key distinct from explicit null. Avoid repeating the field
  annotation in a temporary binding. See [nullish matches](https://github.com/de-angelov/FunkScript/blob/main/docs/syntax.md#matching-javascript-nullish-values).
- **State.** Replace missing-value sentinels with `Option<T>`. Use tagged
  unions for authentication and page loading. Match each case explicitly.
- **SSR handlers.** Call generated service accessors such as `Articles.get(id)`.
  Complete validation and authorization before grouping independent reads
  in `par`. Keep dependent operations sequential.

## Return the result of the final effect

When an effect block ends with `result <- operation()` followed by
`=> result`, you can write `=> result <- operation()` as the final statement.
Check the installed compiler's rules first. The shorthand is enabled by
default. When `rules.allowEffectReturnBind` is `false`, keep the two
statements, including for the final `par` in the article page walkthrough.
Use a single binding name. Keep `=> expression` when returning a transformed
value or a record of several results.

```funkscript
import { Effect } from "effect"

foobar = () => Effect.succeed(42)
export load = effect { => result <- foobar() }
```

The shorthand returns the effect's success value and preserves its typed
failure and service requirements under the block's usual scoping rules.

For simple checks inside an effect block, import `requireSomeOr` and
`requireTrueOr` from `funkscript/effect`. Use `found |> requireSomeOr(missing)`
to extract a value or fail with `missing`, and
`allowed |> requireTrueOr(forbidden)` to check a condition. See [Effect guards](https://github.com/de-angelov/FunkScript/blob/main/docs/public-api.md#effect-guards).

## Resolve rules before generating code

```sh
funkscript config show
funkscript config show --file app/domain/model.fun --json
funkscript config rules --file app/domain/model.fun --json
```

Use the actual target path. A domain module and a test can have different
restrictions in the same project. Check `schemaVersion` (currently `1`).
Read `active[]` for each rule's `id`,
`reason`, `action` and `diagnosticCode`. Use `config` for formatting and
limits. For example, with `rules.maxMatchDepth` set to `1`, use a guard
or a helper instead of nesting a second match.

Keep `suggestions[]` separate from compiler errors. Compare exported contracts
and Effect channels, review new escape hatches, and test a failure or boundary
case. Run `verify` as an argument array from the project root after writing
the file. The report describes project settings, so still run the checker
for language errors. Preserve the project's policies when repairing code.

## Repair by severity

Read `active[].severity` before editing. Fix errors first and compare warnings
with the baseline. For example, `FS_REQUIRE_EXPLICIT_EXPORTS` asks for the
return type of an exported function. Check its callers and annotate the
existing contract. Preserve the error channel and service requirements.

After running `verify`, match `diagnostics[].code` to the rule’s `diagnosticCode` and
inspect its location and `help`. Run the relevant behavior tests
after a repair. Avoid changing policy or discarding a fallback just to clear
a diagnostic. If CI rejects warnings, also run `funkscript check --json
--warnings-as-errors`.

## Review changes against a baseline

For maintenance work, read `comparison[]` from `config rules`. When a base
commit is available, check the whole affected directory after the ordinary
check passes. Use the actual base of the change, for example
`funkscript check src --against origin/main --json`. Run it before editing
too if the working tree already contains changes.

Check `comparison.completed`, inspect each `symbol`, `before` and `after`,
and test the affected callers. A successful exit can still include warnings.
Review changes to the error channel even when the new type is `never`.
Keep the failure observable unless the requested behavior calls for recovery.
Use `--accept-change` only for changes explicitly approved by the reviewer.

## Try this prompt in the default CLI starter

> Read .agents/skills/funkscript/SKILL.md and the existing greeting test.
> Update greet in src/main.fun to trim names. A blank name should produce
> “Hello, guest!” and “ Ada ” should produce “Hello, Ada!”. Preserve the
> public String return type. Add tests for both cases and keep the existing
> test. Check the installed compiler’s syntax before editing. Format the
> changed files, run the project check and tests, then show the diff and
> report any checks you could not run.

This task needs a pure function. Use `trim` and `match` for the two cases.
If the caller needs to distinguish invalid input from a guest, see the
[typed recovery example](https://github.com/de-angelov/FunkScript/blob/main/examples/typed-recovery.fun) below.

## Check one change at a time

Run these commands from the starter directory. Use the actual source and
test paths in other templates.

```sh
funkscript version
funkscript config rules --file src/main.fun --json
funkscript explain match --json
funkscript query src/main.fun --symbol greet --json
funkscript check src/main.fun --json
```

Record any existing errors before editing. Use `funkscript explain --list --json`
if a topic is unfamiliar. After the edit, run the following commands.

```sh
funkscript fmt src/main.fun tests/main.test.fun
funkscript check src/main.fun tests/main.test.fun --json --idiomatic
funkscript query src/main.fun --symbol greet --json
funkscript query src/main.fun --escapes --json
npm run check
npm test
git diff
```

Compare the inferred type before and after the edit. Review new holes
(`???`), catch-all patterns and interop escapes. A successful type check
alone cannot tell you whether the fallback greeting is correct. If the
project is outside Git, inspect the edited files directly.

## Read a failed check

In [the greeter service](https://github.com/de-angelov/FunkScript/blob/main/examples/greeter-service.fun), suppose an agent
removes the binding from `_ <- Console.log(message)` inside the effect block.
The command `funkscript check <file> --json` exits with status 1. Capture
stdout even on failure. Here are selected fields from the report.

```json
{
  "success": false,
  "diagnostics": [
    {
      "code": "FS_SYNTAX",
      "funCode": "FUN_NON_FINAL_EFFECT",
      "repairHints": [
        {
          "kind": "discard-effect-bind",
          "edits": [{ "replacement": "_ <- Console.log(message)" }]
        }
      ]
    }
  ]
}
```

The log must run before the block returns its message. Use `_ <-` to run
the effect and discard its value. Use a named binding if the next step
needs its result.

1. Read the diagnostic’s file, line, column and message. A hint can be absent.
2. Check that the edit targets the current source and preserves the intended behavior. Some hints insert `???` for you to complete.
3. Edit the original `.fun` or `.funx` file. Recheck before using another hint because source positions may have moved.
4. If the same error persists, inspect the receiver type and imports. Report the remaining diagnostic instead of weakening project checks.

## Trace a typed failure

In a built FunkScript checkout, inspect the example and run both paths.

```sh
node dist/cli/index.js query examples/typed-recovery.fun --json
node dist/cli/index.js run examples/typed-recovery.fun
```

Look at `files[].symbols[].effect` in the query output.

| Symbol         | Success  | Error       | Required services |
| -------------- | -------- | ----------- | ----------------- |
| `validateName` | `string` | `EmptyName` | `[]`              |
| `greet`        | `string` | `never`     | `[]`              |

The validator reports a blank name. Only the greeting chooses a fallback.
The program prints `Hello, Ada!` followed by `Hello, guest!`. If the agent
moves recovery into the validator, the output might still look right, but
other callers lose the ability to handle `EmptyName`.

## Choose a small reference

| Task                            | Source to give the agent                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Transform an array              | [Hello](https://github.com/de-angelov/FunkScript/blob/main/examples/hello.fun)                               |
| Handle every variant            | [Shapes](https://github.com/de-angelov/FunkScript/blob/main/examples/shapes.fun)                             |
| Provide a dependency            | [Greeter service](https://github.com/de-angelov/FunkScript/blob/main/examples/greeter-service.fun)           |
| Decode a form and handle errors | [HTTP forms and cookies](https://github.com/de-angelov/FunkScript/blob/main/examples/http-forms-cookies.fun) |
| Call a JavaScript API           | [JS and TypeScript interop](https://github.com/de-angelov/FunkScript/blob/main/examples/js-ts-interop.fun)   |
| Query a database                | [SQL tagged templates](https://github.com/de-angelov/FunkScript/blob/main/examples/sql-tagged-templates.fun) |
| Render typed JSX                | [Reactive widget](https://github.com/de-angelov/FunkScript/blob/main/examples/reactive-widget.funx)          |

When changing validation, use the existing [Zod](../interop-zod/) or [Valibot](../interop-valibot/) adapter. Ask the agent to test the decoded value, an invalid field path and any asynchronous checks.

For a chat model with web access, share the [plain-text resource index](https://denisangelov.xyz/FunkScript/llms.txt).
If the installed version differs from the online examples, check the local CLI before adopting newer syntax.
