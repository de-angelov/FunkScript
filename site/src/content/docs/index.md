---
title: FunkScript
description: Compile FunkScript to TypeScript. Build Effect programs with runtime schemas, pattern matching, and pipelines.
template: splash
hero:
  title: FunkScript
  tagline: Compile FunkScript to TypeScript. Build Effect programs with runtime schemas, pattern matching, and pipelines.
  image:
    file: ../../assets/mascotv2.svg
    alt: FunkScript's purple chameleon
  actions:
    - text: Run your first program
      link: ./guides/overview/
      icon: right-arrow
    - text: Try the playground
      link: ./playground/
      variant: secondary
---

## Validate and send a digest

Take an audience from JSON, resolve its email addresses, and send a digest.
An audience can be a team or a list of addresses. Both versions use the same
Effect functions to look up team members, read the cache, and send the digest.

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
import { Array, Effect, Match, Schema, pipe } from "effect";
import { teamEmails, cachedEmails, sendDigest } from "./mail.js";

export const Audience = Schema.TaggedUnion({
  Team: { id: Schema.String },
  Direct: { emails: Schema.Array(Schema.String) },
});
export type Audience = typeof Audience.Type;

export const deliverDigest = (audience: Audience) =>
  Effect.gen(function* () {
    const raw = yield* Match.value(audience).pipe(
      Match.tags({
        Team: ({ id }) =>
          teamEmails(id).pipe(
            Effect.catchTag("DirectoryUnavailable", () => cachedEmails(id)),
          ),
        Direct: ({ emails }) => Effect.succeed(emails),
      }),
      Match.exhaustive,
    );

    const emails = pipe(
      raw,
      Array.map((email) => email.trim()),
      Array.filter((email) => email !== ""),
      Array.dedupe,
    );

    return yield* sendDigest(emails);
  });

// Validate the request before sending.
export const deliverFromUnknown = (input: unknown) =>
  Schema.decodeUnknownEffect(Audience)(input).pipe(
    Effect.flatMap(deliverDigest),
  );
```

```funkscript title="FunkScript"
import { Effect, Schema } from "effect"
import { teamEmails, cachedEmails, sendDigest } from "./mail.js"

export schema Audience =
  | Team(id: String)
  | Direct(emails: Array<String>)

export deliverDigest = (audience: Audience) =>
  effect {
    raw <- match audience
      | Team(id) =>
          teamEmails(id)
          |> catch | DirectoryUnavailable => cachedEmails(id)
      | Direct(emails) => Effect.succeed(emails)

    emails =
      raw
      |> map((email) => email |> trim)
      |> filter((email) => email #! "")
      |> dedupe

    => delivery <- sendDigest(emails)
  }

// Validate the request before sending.
export deliverFromUnknown = (input: Unknown) =>
  Schema.decodeUnknownEffect(Audience)(input)
  |> flatMap(deliverDigest)
```

</div>

- **One schema, three uses.** `Audience` defines the TypeScript type, the `Team(id)` and `Direct(emails)` constructors, and the Effect schema that checks incoming JSON. A number in `emails` fails validation before anything is sent. [Schemas and validation](./guides/schemas/)
- **Exhaustive branches and specific recovery.** Adding an audience variant requires another `match` arm. Within the `Team` arm, only `DirectoryUnavailable` triggers the cache fallback. [Pattern matching](./guides/syntax/) and [typed recovery](./guides/pipelines/)
- **A pipeline that reads top to bottom.** After `<-` binds the resolved addresses, FunkScript infers the array operations for `map`, `filter`, and `dedupe`. [Pipelines](./guides/pipelines/)

## Run an example

- [Clean up labels](./playground/?example=pipelines) with a pipeline that trims, filters, and removes duplicates.
- [Validate an order](./playground/?example=schema-validation) with an Effect schema. Try changing the quantity to a string.
- [Recover from an empty name](./playground/?example=typed-recovery) with a handler for one typed error.
- [Price an order](./playground/?example=service-layer) by supplying a service implementation through a layer.
- [Sum 100,000 numbers](./playground/?example=tail-recursion) with recursion the compiler turns into a loop.

## Choose a path

Browse [all documentation](./docs/) or start with a task.

- **Run locally.** Follow [Your first FunkScript app](./guides/overview/) to install, run, edit, check, and test a project.
- **Try it in the browser.** Open the [Playground](./playground/) to run a program, see console output and inspect the generated TypeScript.
- **Learn the language.** Take the [syntax tour](./guides/syntax/), check the [language rules](./reference/language-rules/), or explore [tested snippets](./reference/tested-examples/).
- **Validate input.** [Choose a schema](./guides/schemas/) or connect [Zod](./guides/interop-zod/) or [Valibot](./guides/interop-valibot/) to Effect.
- **Build an app.** Start a [Bun server or Vite app](./guides/applications/) and explore authentication and database examples.
- **Work with an agent.** Share [llms.txt](./llms.txt) and use the [agent workflow](./guides/agents/) to check its changes.
- **Upgrade a project.** Read the [release notes](./project/changelog/) and [compatibility policy](./guides/compatibility/).

FunkScript is pre-1.0. Check the [feature map](./reference/features/) for supported behavior and limits.
