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

Five examples. Hover to pause, or pick one below.

<div class="funk-carousel" aria-label="TypeScript with Effect compared with FunkScript">

<div class="funk-slide">

<p class="funk-slide-title"><strong>Schemas, exhaustive match, and typed recovery.</strong> One <code>schema</code> gives you the type and decoder; <code>match</code> and <code>catch</code> handle every case and failure by name.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export const Email = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/)),
  Schema.brand("Email"),
);
export const Audience = Schema.TaggedUnion({
  Team: { id: Schema.String },
  Direct: { emails: Schema.Array(Email) },
});

export const resolveAudience = (audience: typeof Audience.Type) =>
  Match.value(audience).pipe(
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
export schema Email = String
  |> check(isPattern(/^[^@\s]+@[^@\s]+\.[^@\s]+$/))
  |> brand("Email")

export schema Audience =
  | Team(id: String)
  | Direct(emails: Array<Email>)

export resolveAudience = (audience: Audience) =>
  match audience
    | Team(id) =>
        teamEmails(id)
        |> catch | DirectoryUnavailable => cachedEmails(id)
    | Direct(emails) => Effect.succeed(emails)
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Pipes, deferred pipes, and immutable updates.</strong> <code>|&gt;</code> chains transforms, <code>|&gt;&gt;</code> wraps a thunk for <code>try</code>, and <code>mut</code> edits a draft without spreads.</p>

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

const promote = (state: State): State => ({
  ...state,
  user: {
    ...state.user,
    profile: { ...state.user.profile, role: "admin" },
  },
  visits: state.visits + 1,
});
```

```funkscript title="FunkScript"
emails =
  raw
  |> map((email) => email |> trim)
  |> filter((email) => email #! "")
  |> dedupe

config = readFile(path) |>> try |> orDie

promote = (state: State) =>
  state
  |> mut (d) =>
    d.user.profile.role = "admin"
    d.visits = d.visits + 1
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Services, <code>effect</code>, and bounded concurrency.</strong> Declare a service without class boilerplate, wait with <code>&lt;-</code>, and fan out with <code>par (2)</code>.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
export class Greeter extends Context.Service<Greeter, {
  readonly greet: (name: string) => Effect.Effect<string>;
}>()("app/Greeter") {}

export const GreeterLive = Layer.succeed(Greeter, {
  greet: (name) => Effect.succeed(`Hello, ${name}!`),
});

export const loadPage = (id: string) =>
  pipe(
    Effect.gen(function* () {
      const user = yield* fetchUser(id);
      const page = yield* Effect.all(
        { posts: fetchPosts(user.id), friends: fetchFriends(user.id) },
        { concurrency: 2 },
      );
      const greeting = yield* (yield* Greeter).greet(user.name);
      return { user, greeting, posts: page.posts, friends: page.friends };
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

export loadPage = (id: String) =>
  effect {
    user <- fetchUser(id)
    page <- par (2) {
      posts <- fetchPosts(user.id)
      friends <- fetchFriends(user.id)
    }
    greeting <- Greeter.greet(user.name)
    => { user, greeting, posts: page.posts, friends: page.friends }
  }
  |> provide(GreeterLive)
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Adopt incrementally with Zod &amp; JS.</strong> Reuse a Zod validator with <code>fromZod</code>, call legacy JS with <code>js</code>, and expose a native <code>Promise</code> with <code>export js</code>.</p>

<div class="homepage-comparison">

```ts title="TypeScript + Effect"
const Customer = fromZod(CustomerZod);

export const syncCustomer = (raw: unknown): Promise<string> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const customer = yield* Schema.decodeUnknownEffect(Customer)(raw);
      return yield* Effect.tryPromise({
        try: () => legacyCrmSave(customer.email),
        catch: (cause) => new JsInteropError({ cause }),
      });
    }),
  );
```

```funkscript title="FunkScript"
Customer = fromZod(CustomerZod)

export js syncCustomer = (raw: Unknown) =>
  effect {
    customer <- raw |> decode(Customer)
    id <- js legacyCrmSave(customer.email)
    => id
  }
```

</div>

</div>

<div class="funk-slide">

<p class="funk-slide-title"><strong>Structural equality and safe indexing.</strong> <code>#=</code> compares records and options by value; <code>users[0]</code> returns <code>Option&lt;User&gt;</code> instead of <code>undefined</code>.</p>

<div class="homepage-comparison">

```ts title="TypeScript"
export const sameLead = (prev: User[], next: User[]): boolean => {
  const a = prev[0];
  const b = next[0];
  if (a === undefined || b === undefined) return a === b;
  return isEqual(a, b);
};

export const leadName = (users: User[]): string =>
  users[0] !== undefined ? users[0].name : "Anonymous";
```

```funkscript title="FunkScript"
export sameLead = (prev: Array<User>, next: Array<User>) =>
  prev[0] #= next[0]

export leadName = (users: Array<User>) =>
  match users[0]
    | Some(user) => user.name
    | None => "Anonymous"
```

</div>

</div>

<div class="funk-dots not-content"><button type="button" aria-label="Show example 1"></button><button type="button" aria-label="Show example 2"></button><button type="button" aria-label="Show example 3"></button><button type="button" aria-label="Show example 4"></button><button type="button" aria-label="Show example 5"></button></div>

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
