---
name: funkscript-refactor
description: Simplify existing FunkScript functions, Option and Result handling, Effect workflows, and record transformations while preserving behavior. Use for boilerplate removal or functional code review.
---

# Simplify a function without changing its contract

Pick a call site and identify its observable behavior. Compare the inferred success, error and required service types before and after the edit. For exported functions, use the installed `funkscript query <file> --symbol <name> --json` when available.

## Separate decisions from execution

Keep decisions such as whether an owner may edit a record in pure functions with explicit inputs. Let a handler load the data, apply the decision, and perform authorized writes. In UI updates, compute the next model and commands from the previous model and message. Run I/O in command handlers.

## Remove work that adds no meaning

| Pattern                                                | Candidate change                                                                                                                                 | Keep the original when                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| A binding is returned immediately                      | Return the expression directly                                                                                                                   | The name explains a policy, carries a useful annotation or prevents repeated evaluation                           |
| An Effect block binds and returns one operation        | Return the operation itself                                                                                                                      | Constructing it eagerly would move work, exceptions or resource acquisition                                       |
| A match lifts a found value or fails on absence        | Use `Effect.fromOption` with a lazy error constructor                                                                                            | Cases have different authorization, recovery or logging behavior                                                  |
| A match forwards an existing typed success or failure  | Use `Effect.fromResult`                                                                                                                          | The branches translate errors or retain context                                                                   |
| `Effect.match({ onSuccess, onFailure })`               | Use `\|> result` + native `match` (`Success({ success })` / `Failure({ failure })`), or tagged `\|> catch`                                       | Only when interoperating with an API that requires a matcher combinator                                           |
| JS `.pipe(...)` or redundant `Effect`/`Option` imports | Use `\|>` with bare stages (`\|> map`, `\|> getOrElse`, `\|> isSome`, `\|> flatten`, `\|> length`) and drop imports only used for built-in types | The receiver is `Unknown`/ambiguous and `funkscript check` asks for a qualified stage                             |
| Repeated auth/param/client wrappers across handlers    | Extract a small typed helper (e.g. `requireViewer`, `slugParam`, or `callApi<A, E, Ok, Fail>` returning `Effect<Ok \| Fail>`)                    | Only one caller uses the pattern or callers have different failure semantics                                      |
| A record copies every field unchanged                  | Reuse the value                                                                                                                                  | The copy filters private fields, creates a snapshot, changes identity intentionally or enforces a public contract |

```funkscript
import { Effect, Option } from "effect"

export error MissingArticle = {
  slug: String
}

export requireTitle = (slug: String, title: Option<String>) =>
  Effect.fromOption(title, () => MissingArticle({ slug }))
```

An empty title inside `Some` remains present. Validate blank text separately if the business rule requires it.

## Choose a readable composition

Use `map` for a pure transformation and `flatMap` when the callback returns the same kind of container. Prefer bare pipeline stages when the receiver proves the companion. Use named bindings in `effect { ... }` when later steps need several earlier results. Keep branches explicit when they express policy. Avoid a generic helper until two callers share the same rule and failure semantics.

Check a success, an expected failure and whether later effects were skipped. If the change removes a wrapper, verify when work starts and how many times it runs. Keep the existing runtime boundary and cleanup behavior.
