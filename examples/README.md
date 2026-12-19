# FunkScript Examples

This directory contains the canonical collection of runnable FunkScript examples, showcases, and full-stack applications. Every runnable example is checked by static type analysis and validated by automated tests (`npm run test:examples`).

The four core canonical showcases (`hello.fun`, `shapes.fun`, `todo-http.fun`, and `greeter-service.fun`) serve as references for standard FunkScript syntax (functions, schemas, effects, services, and matching).

## Choose a starting point

- For a first edit, follow [the coding agent workflow](../docs/agents.md) with [hello.fun](hello.fun).
- For typed failures, run `node dist/cli/index.js run examples/typed-recovery.fun` from the repository root. Compare the inferred error channels of `validateName` and `greet` with `node dist/cli/index.js query examples/typed-recovery.fun --json`.
- For dependency injection, start with [greeter-service.fun](greeter-service.fun) before [todo-service.fun](todo-service.fun).
- For focused language features, use the [tested snippets](../docs/reference/tested-examples.md).

## Explore full applications

These applications live in separate repositories and pin their own compiler versions.
The example suite in this repository does not run them.

### FunkScript User Login

Start with the [setup instructions](https://github.com/de-angelov/FunkScript-user-login#run-it)
and start PostgreSQL. Compare the [Bun entry point](https://github.com/de-angelov/FunkScript-user-login/blob/main/bun/src/main.fun)
with the [Node.js entry point](https://github.com/de-angelov/FunkScript-user-login/blob/main/node/src/main.fun).
Register an account on Bun and visit `/secret` on Node.js using the same host and browser.
Trace the request from [HTTP routes](https://github.com/de-angelov/FunkScript-user-login/blob/main/bun/src/http.fun)
through [authentication](https://github.com/de-angelov/FunkScript-user-login/blob/main/bun/src/auth.fun)
to [database queries](https://github.com/de-angelov/FunkScript-user-login/blob/main/bun/src/database.fun).
Compare the [Effect TypeScript implementation](https://github.com/de-angelov/effect-user-login)
to see how the same application reads in both languages.

### Country Rank 2

Start with the [Vite configuration](https://github.com/de-angelov/country-rank2/blob/main/vite.config.ts).
Follow vote totals from the [server loader](https://github.com/de-angelov/country-rank2/blob/main/app/routes/home/home.server.fun)
to the [React Router home page](https://github.com/de-angelov/country-rank2/blob/main/app/routes/home/home.funx).
Look for the search pipeline and how it filters the displayed countries.

## Try a native Bun server

```sh
npx funkscript init my-server --template bun-server
cd my-server
bun install
bun run test
bun run dev
```

Visit [localhost:3000](http://localhost:3000). Change the response in
`src/index.fun` and refresh the page. The starter preloads `funkscript/bun/preload`
through `bunfig.toml` so Bun can load the source directly.

## Directory Layout

```text
examples/
├── README.md                     # This documentation and usage guide
├── schema-types.d.ts             # Ambient TypeScript type declarations for schema imports
│
├── [Standalone Examples]
│   ├── bank-account.fun          # Tagged unions, pattern matching, immutable updates
│   ├── crypto-password.fun       # Effect Kdf/SecureRandom password hashing and verification
│   ├── fibonacci.fun             # Recursive pipelines and numeric comparison guards
│   ├── github-api-client.fun     # REST client, Promise interop, runtime Schema decoding, tagged errors
│   ├── greeter-service.fun       # Effect services, context tags, and layer composition
│   ├── hello.fun                 # Basic bindings, string interpolation, pipelines, Effect entrypoint
│   ├── http-forms-cookies.fun    # Form decoding, validation, cookies, redirects, HTML error responses
│   ├── js-ts-interop.fun         # TypeScript type escapes, foreign Promise interop, fibers
│   ├── js-nullish.fun            # Match raw JavaScript null and undefined distinctly
│   ├── markdown-task-manager.fun # Mutative draft updates, `when` early returns, file I/O
│   ├── order-fulfillment.fun     # Full e-commerce workflow: concurrency, retry, fibers, ts-pattern
│   ├── pipeline-helpers.fun      # es-toolkit helpers: string slug/casing, math clamp/round, timing
│   ├── raw-strings.fun           # Verbatim backtick strings, `\{`/`\}` brace escapes, interpolation
│   ├── service-shape.fun         # Service key vs shape, helper parameters, nested-callback calls
│   ├── shapes.fun                # Tagged-union `schema`, guards, exhaustive `match`
│   ├── sql-tagged-templates.fun  # Native Effect SQL tagged templates, row decoding, SQLite in memory
│   ├── sqlite-repository.fun     # CRUD repository using Node built-in SQLite (Node.js 22+)
│   ├── todo-http.fun             # HTTP service simulation, effect blocks, retry, layers
│   ├── todo-service.fun          # In-memory todo repository service and layer injection
│   ├── ts-schema-validation.fun  # Foreign TypeScript schema import (`from ts<Type>`), validation
│   ├── typed-recovery.fun        # Typed validation errors and caller-selected fallback
│   └── user-login-domain.fun     # Branded login schemas and credential types
│
├── [JSX & Reactive UI Components (.funx)]
│   ├── reactive-widget.funx      # Native JSX component compiling to TSX, typed props, template literals
│   ├── rest-api-server.fun       # Native Node HTTP server, schema-checked bodies (port 3000)
│   └── todo-dashboard.funx       # Full reactive dashboard app with composed components and state drafts
│
├── solid-demo/                   # Solid.js reactive browser app
│   └── app.funx                  # Solid components, signals, and an immutable todo model
│
└── fixtures/                     # Compiler & formatter test fixtures (separate from runnable examples)
    ├── 01-basic-bindings.fun
    ├── 02-functions-and-pipelines.fun
    ├── 03-schemas-and-unions.fun
    ├── 04-pattern-matching.fun
    ├── 05-mutative-updates.fun
    └── 06-effects-and-services.fun
```

## Example Catalog

| File                        | Features & Demonstrations                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bank-account.fun`          | Tagged union actions (`Deposit`, `Withdraw`, `Freeze`), pattern matching with numeric guards, immutable record updates                                          |
| `fibonacci.fun`             | Recursive functions with pattern matching, numeric comparison helpers, pipeline chaining with `\|>`                                                             |
| `github-api-client.fun`     | REST API client with foreign `js` Promise interop, runtime `Schema.Struct` decoding, Effect tagged error classes, exhaustive pattern matching                   |
| `greeter-service.fun`       | Canonical showcase: Effect service definitions, context tags, service implementation (`Greeter { ... }`), dependency injection                                            |
| `hello.fun`                 | Canonical showcase: Variable bindings, string template interpolation (`"Hello {name}"`), pipeline transformations, Effect entry point                           |
| `js-ts-interop.fun`         | Raw TypeScript type escapes (`ts { ... }`), foreign JS Promise lifting (`js promiseFn`), async Effect fibers                                                    |
| `js-nullish.fun`            | `JSNullish<T>` JavaScript interop and distinct success, null, and undefined patterns                                                                            |
| `markdown-task-manager.fun` | CLI state management using Mutative copy-on-write `draft` blocks, `when` early returns, conditional execution, Effect file I/O                                  |
| `order-fulfillment.fun`     | End-to-end e-commerce showcase combining Effect concurrency (`Effect.all`), retry schedules, fiber forking, ts-pattern matching, and Mutative drafts            |
| `tailrec.fun` | Compute Fibonacci numbers and run one million accumulator steps with constant stack usage. |
| `regex.fun`                 | Validate digits, normalize whitespace, split words and find codes with regular expressions |
| `pipeline-helpers.fun`      | Pipeline data-last helpers powered by `es-toolkit`: string utilities (`slug`, `camelCase`, `snakeCase`), math operations (`clamp`, `round`), and timing helpers |
| `reactive-widget.funx`      | Native `.funx` JSX component emitting `.tsx`, typed props, tagged union view states, template literals in attributes (`className="btn-${variant}"`)             |
| `rest-api-server.fun`       | Effect HTTP routes with schema-checked request bodies and structured errors                                                                                     |
| `shapes.fun`                | Canonical showcase: Tagged-union `schema` definitions (`Circle`, `Rect`), guard conditions, exhaustive `match` expressions                             |
| `sqlite-repository.fun`     | Persistent repository API using Node built-in SQLite, schema decoding, and create/update/delete operations (requires Node.js 22+)                               |
| `solid-demo/`               | Solid.js components and reactive todo interactions written in FunkScript JSX                                                                                 |
| `todo-dashboard.funx`       | Interactive multi-component JSX dashboard featuring stat cards, filter buttons, item rows, and Mutative state draft updates                                     |
| `todo-http.fun`             | Canonical showcase: Service simulation with `effect` blocks, runtime schema parsing, retry policies with backoff, layer provision                               |
| `todo-service.fun`          | Repository service pattern using Effect services, layers, and TypeScript helper escape hatches                                                                  |
| `http-forms-cookies.fun`    | Form decoding, cookies, and typed HTTP error recovery with pipeline `catch`                                                                                     |
| `typed-recovery.fun` | Trim input, fail with `EmptyName`, map success and recover with `catch` |
| `ts-schema-validation.fun`  | Importing external TypeScript type definitions using `from ts<Type>`, Schema decoding, validation error reporting                                               |

## Running and Verifying Examples

### 1. Static Type Checking

Verify syntax and TypeScript types for an example:

```sh
node ./dist/cli/index.js check examples/shapes.fun
node ./dist/cli/index.js check examples/reactive-widget.funx
```

### 2. Formatting

Check or format examples according to canonical style rules:

```sh
# Check formatting
node ./dist/cli/index.js fmt --check examples/shapes.fun

# Format in place
node ./dist/cli/index.js fmt examples/shapes.fun
```

### 3. Execution

Execute any runnable FunkScript program directly via the CLI:

```sh
node ./dist/cli/index.js run examples/fibonacci.fun
node ./dist/cli/index.js run examples/order-fulfillment.fun
node ./dist/cli/index.js run examples/github-api-client.fun
node ./dist/cli/index.js run examples/todo-dashboard.funx
node ./dist/cli/index.js run examples/raw-strings.fun
node ./dist/cli/index.js run examples/crypto-password.fun
node ./dist/cli/index.js run examples/service-shape.fun
node ./dist/cli/index.js run examples/js-nullish.fun
node ./dist/cli/index.js run examples/sql-tagged-templates.fun # requires Node.js 22+
PORT=4317 node ./dist/cli/index.js run examples/rest-api-server.fun  # starts HTTP server on port 4317 (default 3000)
PORT=3101 node ./dist/cli/index.js run examples/http-forms-cookies.fun # starts form-login server on port 3101 (default 3100)
node ./dist/cli/index.js run examples/sqlite-repository.fun # requires Node.js 22+
```

### 4. Compilation & Build

Compile FunkScript files into standalone TypeScript (`.ts`) or React TSX (`.tsx`):

```sh
# Build a single file
node ./dist/cli/index.js build examples/hello.fun --out dist/hello.ts

# Build JSX component to TSX
node ./dist/cli/index.js build examples/reactive-widget.funx --out dist/reactive-widget.tsx

# Build all funx components to an output directory
node ./dist/cli/index.js build examples/reactive-widget.funx examples/todo-dashboard.funx --outDir dist/ui
```

### Runtime prerequisites

`rest-api-server.fun` uses Effect HTTP with `@effect/platform-node`, whose package engine requirement is **Node.js 22.19 or newer**. Its sole direct Node HTTP interop is `createServer` passed to `NodeHttpServer.layer`, the adapter's documented platform boundary; the adapter owns routing, request decoding, responses, and scoped server lifecycle. The example defaults to port **3000** and accepts `PORT` to select another port. It cannot run on Node 20, while the project build and non-HTTP examples continue to support Node 20. `sqlite-repository.fun` uses `node:sqlite` and requires Node.js 22 or newer for runtime CRUD coverage. `sql-tagged-templates.fun` uses `@effect/sql-sqlite-node` and also needs Node.js 22+. `http-forms-cookies.fun` uses `@effect/platform-node` like `rest-api-server.fun` and needs Node.js 22.19+; it defaults to port **3100** and accepts `PORT`. `crypto-password.fun` uses `NodeCrypto.layer` and needs a Node.js build with WebCrypto (Node 22+). The other new examples (`raw-strings.fun`, `service-shape.fun`) run on Node 20+.
