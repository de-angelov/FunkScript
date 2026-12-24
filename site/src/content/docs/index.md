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
    - text: Get started
      link: ./docs/#get-started
      icon: right-arrow
    - text: Documentation
      link: ./docs/
      variant: secondary
    - text: Playground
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

export const Email = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)),
  Schema.brand("Email"),
);
export type Email = typeof Email.Type;

export const Audience = Schema.TaggedUnion({
  Team: { id: Schema.String },
  Direct: { emails: Schema.Array(Email) },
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
import { Effect } from "effect"
import { teamEmails, cachedEmails, sendDigest, DirectoryUnavailable } from "./mail.js"

export schema Email = String |> check(isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/))
|> brand("Email")

export schema Audience =
  | Team(id: String)
  | Direct(emails: Array<Email>)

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
  input
  |> decode(Audience)
  |> flatMap(deliverDigest)
```

</div>

- **Validation lives in the type.** One `Email` schema gives the TypeScript type, the validating constructor and the Effect decoder. `Direct(emails: Array<Email>)` rejects an invalid address before `deliverDigest` runs. [Schemas and refinements](./docs/#schemas-and-validation)
- **Exhaustive branches and specific recovery.** Adding an audience variant requires another `match` arm. Within the `Team` arm, only `DirectoryUnavailable` triggers the cache fallback. [Pattern matching](./docs/#pattern-matching)
- **Pipelines resolve from the value.** The inferred types select `map`, `filter`, `dedupe`, `trim` and `flatMap`, so no module prefixes clutter the flow. `Console.log` and constructors stay qualified. [Pipelines and bare resolution](./docs/#pipelines-and-bare-resolution)

## Try it in the Playground

Open the [Playground](./playground/?example=schema-validation) to run a refined
schema, see the validation error and inspect the generated TypeScript. The full
handbook — setup, language, schemas, effects, tooling and reference links — is
in [Documentation](./docs/), and [Get started](./docs/#get-started) takes you
straight to the first project.
