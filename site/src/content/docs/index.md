---
title: FunkScript
description: Write typed, functional programs for Effect and compile them to readable TypeScript.
template: splash
hero:
  title: FunkScript
  tagline: Write functional TypeScript with pipelines, pattern matching and typed errors. Keep your existing Effect, Node.js, Bun and Vite tools.
  image:
    file: ../../assets/mascotv2.svg
    alt: FunkScript's purple chameleon
  actions:
    - text: Build your first app
      link: ./guides/overview/
      icon: right-arrow
    - text: All documentation
      link: ./docs/
      variant: secondary
    - text: Use a coding agent
      link: ./guides/agents/
      variant: secondary
---

## Run your first program

Use Node.js 20 or later and npm 10 or later.

```sh
npx funkscript init my-app
cd my-app
npm install
npm start
```

Open `src/main.fun`. The starter transforms a list of names into one line of output.

```funkscript
import { Array, Console } from "effect"

export greet = (name: String) =>
  "Hello, {name}!"

export main =
  ["World", "FunkScript", "Effect"]
  |> map(greet)
  |> join(" ")
  |> Console.log
```

```text
Hello, World! Hello, FunkScript! Hello, Effect!
```

## Why use FunkScript?

Follow the data from top to bottom. In the example above, FunkScript infers
the `Array` companion for `map` and `join`. Here is the equivalent TypeScript
using the same Effect functions.

```ts
import { Array, Console, pipe } from "effect";

export const greet = (name: string) => `Hello, ${name}!`;

export const main = pipe(
  ["World", "FunkScript", "Effect"],
  Array.map(greet),
  Array.join(" "),
  Console.log,
);
```

A [schema](./guides/syntax/#schemas-and-errors) can define a TypeScript type
and its runtime validator together. [Typed errors](./guides/pipelines/) let
callers recover from a specific failure. Use `npx funkscript emit src/main.fun`
to inspect the generated TypeScript.

## Choose a path

Browse [all documentation](./docs/) or start with a task.

- **Try it in the browser.** Open the [Playground](./playground/) to run a program, see console output and inspect the generated TypeScript.
- **Learn the language.** Take the [syntax tour](./guides/syntax/) or explore [tested snippets](./reference/tested-examples/).
- **Validate input.** [Choose a schema](./guides/schemas/) or connect [Zod](./guides/interop-zod/) or [Valibot](./guides/interop-valibot/) to Effect.
- **Build an app.** Start a [Bun server or Vite app](./guides/applications/) and explore authentication and database examples.
- **Work with an agent.** Share [llms.txt](./llms.txt) and use the [agent workflow](./guides/agents/) to check its changes.
- **Upgrade a project.** Read the [release notes](./project/changelog/) and [compatibility policy](./guides/compatibility/).

FunkScript is pre-1.0. Check the [feature map](./reference/features/) for supported behavior and limits.
