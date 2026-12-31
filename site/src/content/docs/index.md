---
title: FunkScript
description: Build full-stack applications with FunkScript, a functional language built on Effect that compiles to readable TypeScript. Explore runtime schemas, typed errors and parallel workflows.
template: splash
hero:
  title: FunkScript
  tagline: |
    <strong class="funk-promise">Functional programming, made practical.</strong>
    Build full-stack apps with Effect. Define your data once, handle failures by name, and run independent tasks in parallel. FunkScript compiles to readable TypeScript.
  image:
    file: ../../assets/mascotv2.svg
    alt: FunkScript's purple chameleon
  actions:
    - text: Get started
      link: ./docs/#get-started
      icon: right-arrow
    - text: Playground
      link: ./playground/
      variant: secondary
    - text: RealWorld demo
      link: ./guides/applications/#realworld-conduit
      variant: secondary
---

## Up to 48% less code

Four slices of the digest example. Hover to pause.

<div class="funk-carousel" aria-label="TypeScript with Effect compared with FunkScript">

<div class="funk-slide">

<p class="funk-slide-title"><strong>Define data once.</strong> One <code>schema</code> gives you the type, the decoder and the brand.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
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
```

```funkscript title="FunkScript"
export schema Email = String
  |> check(isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/))
  |> brand("Email")

export schema Audience =
  | Team(id: String)
  | Direct(emails: Array<Email>)
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Match and recover by name.</strong> A missing variant is a compile error. Only the named failure is caught.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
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
```

```funkscript title="FunkScript"
raw <- match audience
  | Team(id) =>
      teamEmails(id)
      |> catch | DirectoryUnavailable => cachedEmails(id)
  | Direct(emails) => Effect.succeed(emails)
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Pipelines that follow the data.</strong> No module prefixes. The input type picks each operation.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
const emails = pipe(
  raw,
  Array.map((email) => email.trim()),
  Array.filter((email) => email !== ""),
  Array.dedupe,
);
```

```funkscript title="FunkScript"
emails =
  raw
  |> map((email) => email |> trim)
  |> filter((email) => email #! "")
  |> dedupe
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Validate at the boundary.</strong> Decode untrusted input, then continue the pipeline.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export const deliverFromUnknown = (input: unknown) =>
  Schema.decodeUnknownEffect(Audience)(input).pipe(
    Effect.flatMap(deliverDigest),
  );
```

```funkscript title="FunkScript"
export deliverFromUnknown = (input: Unknown) =>
  input
  |> decode(Audience)
  |> flatMap(deliverDigest)
```

</div>

</div>

<div class="funk-dots" aria-hidden="true"><span></span><span></span><span></span><span></span></div>

</div>

## One email digest, 34% less code

Take an audience from JSON, resolve its email addresses, and send a digest.
An audience can be a team or a list of addresses. Both versions use the same
Effect functions to look up team members, read the cache, and send the digest.

<small>In this example, FunkScript uses 626 characters and TypeScript with Effect uses 953, excluding whitespace and comments in both.</small>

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

export schema Email = String
  |> check(isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/))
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

## What FunkScript gives you

<div class="funk-features">

<section>

### [One schema for types and validation](./docs/#schemas-and-validation)

Declare `Email` once. You get a TypeScript type and a decoder that rejects invalid addresses before the digest runs.

</section>

<section>

### [Pipelines that follow the data](./docs/#pipelines-and-bare-resolution)

Write `emails |> map((email) => email |> trim) |> dedupe`. FunkScript uses the input type to resolve each operation.

</section>

<section>

### [Recovery for specific failures](./docs/#pattern-matching)

Use cached addresses when the directory is unavailable. Other failures stay visible. Add a new audience variant and the compiler points out the missing match arm.

</section>

<section>

### [Parallel work with explicit limits](./docs/#parallel-work)

Load an article and its comments together with `par (2)`. Use `<-` when the next operation needs the previous result.

</section>

<section>

### [Immutable updates](./docs/#records-arrays-and-updates)

Return `{ ...user, name }` to rename a user. For nested edits, change a draft with `mut` and keep the original value intact.

</section>

<section>

### [Compiler feedback for coding agents](./docs/#coding-agents)

Leave a typed hole with `???` to ask what belongs there. Agents can inspect the expected type, read JSON diagnostics and check a proposed fix.

</section>

</div>

## Try it in the Playground

Open the [Playground](./playground/?example=schema-validation) to run a refined
schema, see the validation error and inspect the generated TypeScript. The full
handbook — setup, language, schemas, effects, tooling and reference links — is
in [Documentation](./docs/), and [Get started](./docs/#get-started) takes you
straight to the first project.

## Explore a full-stack app

[Run RealWorld Conduit](./guides/applications/#realworld-conduit) to see how
FunkScript fits together across an application. Publish an article on the
server-rendered site, comment on it in the Effect UI app, and trace both
requests through the same backend.
