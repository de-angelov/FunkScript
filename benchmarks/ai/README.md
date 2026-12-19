# FunkScript AI coding benchmark

This is a local, sequential benchmark for single-file FunkScript submissions.
The runner prints prompts and scores source files. It does not start a model,
send data to a provider, or run the repository test suite.

## Run a task

Use a built checkout of the compiler you want to measure. Run `npm run build`
if the checkout has changed. Run these commands from the repository root.

```sh
node benchmarks/ai/run.mjs --list
run=benchmarks/ai/runs/pilot
mkdir -p "$run/1" "$run/2" "$run/3"
node benchmarks/ai/run.mjs "$run" --next
```

1. Give the model the returned prompt. Save its source in the returned input path.
2. Review it before execution. The judge executes the submission with your local
   Node permissions. Use a disposable isolated environment for untrusted code.
3. Score it and get the next instruction.

```sh
node benchmarks/ai/run.mjs "$run" trim
node benchmarks/ai/run.mjs "$run" --next
```

Use the task ID without the extension. An unsuccessful score exits with
status 1. `--next` offers the first pending attempt and includes diagnostic
feedback after a failure. The action is `write` for missing source or
`score` for an existing file. Pass the original prompt, prior source and
feedback back to the same model for a repair. Keep each attempt in its
numbered folder. After a pass or three attempts the loop moves on. No output
from `--next` means the queue is exhausted. Check the report for failures.

For a batch, place all first answers in `1/` and omit the task ID when scoring.
The runner saves `results.json` after each attempt. Resume with the same command.
Run only one writer per directory. Previous answers are checked by hash.
A runner error retries the same attempt. Keep separate directories for
compiler builds, model versions and guidance conditions.

## Compare runs

Use the same prompts, model settings and repair allowance. For an independent
comparison, give a fresh session only the prompt for each task. In a separate
run also give it the contents of `.agents/skills/funkscript/SKILL.md`. Keep
`tasks.mjs`, other submissions and reference answers outside the model's
context. A pilot written by the test author measures the harness and cannot
establish how a model performs on unseen tasks.

Optionally create `run.json` in the run directory before scoring. Supply actual
total input plus output tokens for each attempt, in order, if available.

```json
{
  "model": "record the model version here",
  "condition": "skill",
  "tokens": { "trim": [510, 157] }
}
```

- `compiled` counts first attempts that produced TypeScript. `checked` counts
  those accepted by the FunkScript checker.
- `firstPass` and `finalPass` require type checking and all runtime assertions.
  Compare against `submitted` and report missing tasks separately. Check
  `runnerErrors` before interpreting a score.
- `repairs` counts additional submissions. `rawTs` counts first attempts
  with detected TypeScript escapes. Missing escape data is `null` per attempt.
- `ms` measures local check and execution time. Generation time is excluded.
  Total tokens remain `null` when any usage measurement is missing.

Cases check returned values, input mutation, Effect execution and JSX output.
Review implementation requirements such as service injection and pipeline
style separately. The tasks use local data and simulate HTTP routing. They
do not start an HTTP server or database.

See the [first pilot](pilot.md) for scores and failure analysis.
