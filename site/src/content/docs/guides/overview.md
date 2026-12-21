---
title: Your first FunkScript app
description: Create a Node.js CLI, change its output, run a test and inspect the generated TypeScript.
---

You’ll build a command-line app that prints three greetings, then add a
fourth and test the function that formats each one.

## Install and run

Use Node.js 20 or later and npm 10 or later. Run these commands in a directory
where you want to create a new project. The `@latest` tag asks npm for the current
release instead of reusing an older cached starter.

```sh
npx --yes funkscript@latest init my-app
cd my-app
npm install
npm start
```

You should see `Hello, World! Hello, FunkScript! Hello, Effect!`.
Run `npx funkscript doctor` inside the app if startup fails. Check
`npx funkscript --version` against the version shown in the site header; if
`npx` reused an older package, pass that exact version instead of `latest`
(for example, `npx --yes funkscript@<version> init my-app`).

## Make your first change

Open `src/main.fun`. Keep the imports and `greet` function. Replace the
`main` binding with this code.

```funkscript
export main =
  ["World", "FunkScript", "Effect", "Ada"]
  |> map(greet)
  |> join(" ")
  |> Console.log
```

Run `npm start` again. The line now ends with `Hello, Ada!`. Each `|>` passes
the previous result to the next function. The first two stages are pure.
The last returns an Effect that prints the message when the CLI runs `main`.

## Test the greeting

In `tests/main.test.fun`, change the existing assertion to
`expect(greet("Ada")).toBe("Hello, Ada!")`. Run the checker and tests.

```sh
npx funkscript check src tests
npm test
```

Try removing the exclamation mark from `greet`. The function still returns a
string, so type checking succeeds. The test catches the changed output.
Restore the exclamation mark and run the test again.

## Inspect the TypeScript

```sh
npx funkscript emit src/main.fun
```

Look for the generated `greet` function and the calls to the Effect library.
FunkScript compiles `.fun` files to TypeScript and `.funx` files to TSX.

Next, [learn pattern matching](../syntax/#control-flow-with-match),
[build a web app](../applications/) or [set up an AI coding agent](../agents/).
