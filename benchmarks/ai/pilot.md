# December 19, 2026 pilot

A single Codex session wrote both the tests and solutions using the project
skill and visible examples. This checks the benchmark workflow. It cannot
measure generalization to unseen tasks or the effect of using the skill.

The run used FunkScript 0.2.29, commit `43aafa1`, with 30 tasks and 93
runtime cases. Each task had one initial submission and up to two repairs.

| Measure                                           | Result      |
| ------------------------------------------------- | ----------- |
| First attempts with emitted TypeScript            | 28/30       |
| First attempts passing type checks                | 28/30       |
| First attempts passing all behavioral checks      | 28/30       |
| Tasks passing after repairs                       | 29/30       |
| Additional submissions                            | 3           |
| Raw TypeScript escapes in compiled first attempts | 0/28        |
| Token usage                                       | Unavailable |

- **Positive numbers.** The checker treated the unannotated filter callback
  parameter as `any` at `n > 0`. Adding `n: Number` passed on attempt two.
- **Digit parsing.** The lexer rejected `^` in a regex literal both in the
  match guard and in a separate binding. Native `.split()` failed the style
  check on attempt three. A separate follow-up using `String.split`,
  `Array.every`, `String.includes` and `Number.parse` passed all six cases.
  After adding regex support, a separate rerun with
  `input |> test(/^[0-9]+$/)` and `Number.parse` passed all six cases on
  the first attempt. See the [syntax guide](../../docs/syntax.md#17-regular-expressions).
  Both follow-ups are excluded from scoring.
- **JSX.** A successful check did not populate the compiler cache. The runner
  now falls back to explicit compilation. The original source passed unchanged
  and received one scored attempt.
