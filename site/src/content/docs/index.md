---
title: FunkScript
description: FunkScript is a functional language for TypeScript projects. Built on Effect, it compiles to plain TypeScript and works with your npm packages and existing TypeScript code.
template: splash
hero:
  title: FunkScript
  tagline: |
    <strong class="funk-promise">Functional programming for TypeScript.</strong>
    FunkScript is a functional language built on <a href="https://effect.website/">Effect</a>, a TypeScript library for reliable apps. It compiles to plain TypeScript. Import any npm package, call your existing TypeScript code, and ship with Vite, Bun or Node.
  image:
    file: ../../assets/mascotv2.svg
    alt: FunkScript's purple chameleon
  actions:
    - text: Get started
      link: ./guides/overview/
      icon: right-arrow
    - text: Playground
      link: ./playground/
      variant: secondary
    - text: Documentation
      link: ./docs/
      variant: secondary
---

## Up to 50% less code

Seven examples. Hover to pause, or pick one below.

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

<p class="funk-slide-title"><strong>Pipes and deferred pipes.</strong> <code>|&gt;</code> passes a value forward. <code>|&gt;&gt;</code> wraps everything before it in a thunk, so <code>try</code> and <code>sync</code> need no arrow function.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
const emails = pipe(
  raw,
  Array.map((email) => email.trim()),
  Array.filter((email) => email !== ""),
  Array.dedupe,
);

const config = pipe(
  Effect.try(() => readFile(path)),
  Effect.orDie,
);
```

```funkscript title="FunkScript"
emails =
  raw
  |> map((email) => email |> trim)
  |> filter((email) => email #! "")
  |> dedupe

config =
  readFile(path)
  |>> try
  |> orDie
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Services without class boilerplate.</strong> Declare the contract, write the implementation, provide it.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export class Greeter extends Context.Service<Greeter, {
  readonly greet: (name: string) => Effect.Effect<string>;
}>()("app/Greeter") {}

export const GreeterLive = Layer.succeed(Greeter, {
  greet: (name) => Effect.succeed(`Hello, ${name}!`),
});

export const main = pipe(
  Effect.gen(function* () {
    const message = yield* (yield* Greeter).greet("Ada");
    yield* Console.log(message);
    return message;
  }),
  Effect.provide(GreeterLive),
);
```

```funkscript title="FunkScript"
export service Greeter = {
  greet: (name: String) => Effect<String>
}

export GreeterLive = Greeter {
  greet: (name) => Effect.succeed("Hello, {name}!")
}

export main =
  effect {
    message <- Greeter.greet("Ada")
    _ <- Console.log(message)
    => message
  }
  |> provide(GreeterLive)
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Update nested data without spreads.</strong> Edit a draft. The original value stays intact.</p>

<div class="homepage-comparison">

```ts title="TypeScript"
export const promote = (state: State): State => ({
  ...state,
  user: {
    ...state.user,
    profile: { ...state.user.profile, role: "admin" },
  },
  visits: state.visits + 1,
});
```

```funkscript title="FunkScript"
export promote = (state: State) =>
  state
  |> mut (d) =>
    d.user.profile.role = "admin"
    d.visits = d.visits + 1
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Sequential, then parallel.</strong> <code>&lt;-</code> waits for a result. <code>par (2)</code> runs the next reads together, two at a time.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export const loadPage = (id: string) =>
  Effect.gen(function* () {
    const user = yield* fetchUser(id);
    const page = yield* Effect.all(
      { posts: fetchPosts(user.id), friends: fetchFriends(user.id) },
      { concurrency: 2 },
    );
    return { user, posts: page.posts, friends: page.friends };
  });
```

```funkscript title="FunkScript"
export loadPage = (id: String) =>
  effect {
    user <- fetchUser(id)
    page <- par (2) {
      posts <- fetchPosts(user.id)
      friends <- fetchFriends(user.id)
    }
    => { user, posts: page.posts, friends: page.friends }
  }
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Clean JS interop in both directions.</strong> Call raw JS with <code>js</code>, or expose an Effect as a native <code>Promise</code> with <code>export js</code>.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export const fetchGreeting = (name: string) =>
  Effect.tryPromise({
    try: () => legacyGreeting(name),
    catch: (cause) => new JsInteropError({ cause }),
  });

export const getPublicGreeting = (name: string): Promise<string> =>
  Effect.runPromise(fetchGreeting(name));
```

```funkscript title="FunkScript"
export fetchGreeting = (name: String) =>
  effect {
    greeting <- js legacyGreeting(name)
    => greeting
  }

export js getPublicGreeting = (name: String) =>
  fetchGreeting(name)
```

</div>

</div>

<div class="funk-dots not-content"><button type="button" aria-label="Show example 1"></button><button type="button" aria-label="Show example 2"></button><button type="button" aria-label="Show example 3"></button><button type="button" aria-label="Show example 4"></button><button type="button" aria-label="Show example 5"></button><button type="button" aria-label="Show example 6"></button><button type="button" aria-label="Show example 7"></button></div>

</div>

## Beyond the syntax

<div class="funk-features">

<section>

### [Guardrails on by default](./reference/diagnostics/)

No `any` leaking in from untyped values, and `Effect.run*` stays in entry modules. Enforce architectural rules in [funkscript.config.fun](./reference/configuration/) — ban `ts { }`, `globalThis`, early returns, or typed holes across your codebase.

</section>

<section>

### [Compiler feedback for coding agents](./docs/#coding-agents)

Leave a typed hole with `???` to ask what belongs there. Agents can inspect the expected type, read JSON diagnostics and check a proposed fix.

</section>

<section>

### [Zod, Valibot and TypeScript types](./guides/interop-zod/)

Bring existing validators in with `fromZod` and `fromValibot`, import TypeScript types with `fromTs`, or drop to a `ts { }` block at an explicit boundary.

</section>

<section>

### [JSX in `.funx` files](./guides/syntax/)

Write typed components in FunkScript. The compiler emits TSX, with React and Solid starters from `funkscript init`.

</section>

<section>

### [WebAssembly kernels](./guides/tooling/)

Put hot loops in an `as { }` AssemblyScript block. They compile to WebAssembly with typed Effect wrappers.

</section>

<section>

### [Editor and tooling](./guides/tooling/)

Language server with hover and quick fixes, a formatter, a Prettier plugin, a VS Code extension and the in-browser Playground.

</section>

</div>

## Try it in the Playground

Open the [Playground](./playground/?example=schema-validation) to run a refined
schema, see the validation error and inspect the generated TypeScript. The full
handbook — setup, language, schemas, effects, tooling and reference links — is
in [Documentation](./docs/), and [Get started](./guides/overview/) takes you
straight to the first project.

## Explore a full-stack app

[Run RealWorld Conduit](./guides/applications/#realworld-conduit) to see how
FunkScript fits together across an application. Publish an article on the
server-rendered site, comment on it in the Effect UI app, and trace both
requests through the same backend.

See [all application guides](./guides/applications/), or browse the full
[Documentation](./docs/).
