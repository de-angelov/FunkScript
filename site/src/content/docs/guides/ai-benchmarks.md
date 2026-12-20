---
title: Evaluating coding agents
description: How to interpret the FunkScript coding pilot and test an agent on your own tasks.
---

## What the pilot measured

One Codex session wrote both the tests and solutions for 30 tasks with
93 runtime cases using FunkScript 0.2.29. The agent could read the examples
and project skill. Each task allowed two repair attempts after the first answer.

| Outcome                                         |    Tasks |
| ----------------------------------------------- | -------: |
| Passed type checking on the first attempt       | 28 of 30 |
| Passed all behavior checks on the first attempt | 28 of 30 |
| Passed after up to two repairs                  | 29 of 30 |

The [pilot report](https://github.com/de-angelov/FunkScript/blob/main/benchmarks/ai/pilot.md)
describes the two failures, including a regex that the compiler did not yet
support. A later successful regex run is excluded from the score.

These figures describe one session with visible tests. They cannot establish
how well a model handles unseen problems or how much the skill improves results.

## Try your own evaluation

1. Choose a real change and write the acceptance tests before giving the agent the task.
2. Keep at least one boundary case hidden. Record the model and compiler versions.
3. Save the first answer. Run `funkscript check --json` and the behavior tests separately.
4. Record how many repairs were needed and inspect any changes to exported types and failures.

For a repeatable comparison, use the [benchmark runner](https://github.com/de-angelov/FunkScript/blob/main/benchmarks/ai/README.md).
For day-to-day work, follow the [agent guide](../agents/).

## Try a validation task

Give the agent a TypeScript type with an `email: string` field and an existing
Zod validator that trims the address and checks its format. Ask it to decode
a request in FunkScript, preserving the existing rules. Tell it which compiler
version and project instructions apply.

Keep the following cases for the evaluator. Check that the decoded address
loses its surrounding spaces, a malformed address fails at `email` and the
original validator remains the only definition of the format rule. Record the
first attempt before allowing repairs. Compare the solution with the
[schema guide](../schemas/). This exercise is separate from the pilot scores.
