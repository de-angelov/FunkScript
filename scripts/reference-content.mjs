// Reviewed alongside the package export map. Each snippet is independent.
const entryPoints = {
  ".": [
    "Embed the compiler in a Node tool. Run the returned Effect to get TypeScript.",
    'import { compileString } from "funkscript";\nconst program = compileString("export answer = 42");',
  ],
  "./prettier": [
    "Register the formatter in prettier.config.mjs.",
    'import plugin from "funkscript/prettier";\nexport default { plugins: [plugin] };',
  ],
  "./record": [
    "Remove an internal field without changing the source record.",
    'import { omit } from "funkscript/record";\nconst profile = omit({ name: "Ada", internal: true }, ["internal"]);',
  ],
  "./schema": [
    "Convert validators with `fromZod`, `toZod`, `fromValibot` and `toValibot`. In FunkScript, you can also import `fromTs` here for `User = fromTs(UserType)`. The compiler erases that import.",
    'import { z } from "zod";\nimport { fromZod, toValibot } from "funkscript/schema";\nconst Name = fromZod(z.string().trim());\nconst FormName = toValibot(Name);',
  ],
  "./zod": [
    "Decode an existing Zod validator in Effect.",
    'import { z } from "zod";\nimport { fromZod } from "funkscript/zod";\nconst Name = fromZod(z.string().trim().min(1));',
  ],
  "./valibot": [
    "Expose an Effect decoder to a Valibot form.",
    'import { Schema } from "effect";\nimport { toValibot } from "funkscript/valibot";\nconst Quantity = toValibot(Schema.FiniteFromString);',
  ],
  "./vite": [
    "Add the compiler to vite.config.ts for development and production builds.",
    'import { funkscriptPlugin } from "funkscript/vite";\nexport default { plugins: [funkscriptPlugin()] };',
  ],
  "./bun": [
    "Pass the plugin to Bun.build when bundling an application.",
    'import { funkscriptBunPlugin } from "funkscript/bun";\nconst plugins = [funkscriptBunPlugin()];',
  ],
  "./bun/preload": [
    "Register the loader before importing FunkScript modules in a Bun preload file. Run bun --preload funkscript/bun/preload src/index.fun to register it from the CLI instead.",
    'import "funkscript/bun/preload";',
  ],
  "./esbuild": [
    "Pass the plugin to esbuild.build in a Node build script.",
    'import { funkscriptEsbuildPlugin } from "funkscript/esbuild";\nconst plugins = [funkscriptEsbuildPlugin()];',
  ],
  "./test": [
    "Write a test inside the Vitest or Bun runner.",
    'import { test, expect } from "funkscript/test";\ntest("trims input", () => expect(" Ada ".trim()).toBe("Ada"));',
  ],
  "./callback": [
    "Check the argument tuple and return value of a foreign callback.",
    'import { Schema } from "effect";\nimport { checkedSync } from "funkscript/callback";\nconst abs = checkedSync(Math.abs, Schema.Tuple([Schema.Number]), Schema.Number);\nabs(-3); // 3',
  ],
  "./js": [
    "Wrap a JavaScript call in an Effect. Pass true when a missing value should become an Option.",
    'import { jsInterop } from "funkscript/js";\nconst readName = jsInterop(() => new URLSearchParams("name=Ada").get("name"), true);',
  ],
  "./runtime": [
    "Compiler-managed helpers. Generated code can apply a default to an undefined prop. In application code, declare the default on the field.",
    'import { withDefault } from "funkscript/runtime";\nconst count = withDefault(undefined, 0); // 0',
  ],
  "./effect": [
    "Turn an Option, Result, boolean, predicate, or empty-array check into a typed Effect guard. See the [Effect guard guide](../public-api.md#effect-guards).",
    'import { Option } from "effect";\nimport { requireSomeOr } from "funkscript/effect";\nconst readName = requireSomeOr(Option.some("Ada"), { _tag: "MissingName" });',
  ],
};

const examples = {
  "assemblyscript-numeric.fun": [
    "WebAssembly",
    "Call numeric kernels",
    "AssemblyScript",
    "module",
  ],
  "assemblyscript-primes.fun": [
    "WebAssembly",
    "Compute primes",
    "AssemblyScript",
    "module",
  ],
  "bank-account.fun": ["State", "Model bank transactions"],
  "crypto-password.fun": [
    "Services",
    "Hash and verify a password",
    "Node platform",
  ],
  "fibonacci.fun": ["Language", "Compute Fibonacci numbers"],
  "github-api-client.fun": [
    "HTTP",
    "Decode simulated GitHub responses",
    "Local fixtures",
  ],
  "greeter-service.fun": ["Services", "Inject a greeting layer"],
  "hello.fun": ["CLI", "Transform names in a pipeline"],
  "http-forms-cookies.fun": [
    "HTTP",
    "Handle forms and cookies",
    "Node 22.19+ server",
  ],
  "js-nullish.fun": ["Interop", "Handle nullish JavaScript values"],
  "js-ts-interop.fun": [
    "Interop",
    "Call a local JavaScript module",
    "js-interop-native.js",
  ],
  "markdown-task-manager.fun": [
    "CLI",
    "Save tasks to Markdown",
    "Writes local files",
  ],
  "order-fulfillment.fun": ["State", "Process an order"],
  "pipeline-helpers.fun": [
    "Language",
    "Normalize strings and numbers",
    "es-toolkit",
  ],
  "raw-strings.fun": ["Language", "Preserve raw text"],
  "reactive-widget.funx": ["JSX", "Render widget states", "Node JSX factory"],
  "regex.fun": ["Language", "Match and replace text with regex"],
  "rest-api-server.fun": ["HTTP", "Serve REST routes", "Node 22.19+ server"],
  "schema-derivation.fun": [
    "Schemas",
    "Derive a public profile and partial update",
  ],
  "service-shape.fun": ["Services", "Type a service dependency"],
  "shapes.fun": ["Language", "Match every union variant"],
  "solid-demo/app.funx": [
    "JSX",
    "Filter todos in a browser",
    "Solid and Vite",
    "vite",
  ],
  "sql-tagged-templates.fun": [
    "SQL",
    "Parameterize a SQLite query",
    "Node 22.16+ SQLite",
  ],
  "sqlite-repository.fun": [
    "SQL",
    "Decode repository rows",
    "Node 22.16+ SQLite",
  ],
  "tailrec.fun": ["Language", "Loop through a million tail calls"],
  "todo-dashboard.funx": [
    "JSX",
    "Render immutable updates",
    "Node JSX factory",
  ],
  "todo-http.fun": ["HTTP", "Retry a remote request", "Network access"],
  "todo-service.fun": ["Services", "Provide a todo service"],
  "ts-schema-validation.fun": [
    "Interop",
    "Validate an imported type",
    "schema-types.d.ts",
  ],
  "typed-recovery.fun": ["Errors", "Recover from a typed failure"],
  "user-login-domain.fun": [
    "State",
    "Model login data",
    "Domain definitions",
    "module",
  ],
};

export function describeExample(path) {
  const name = path.slice("examples/".length);
  if (!Object.hasOwn(examples, name))
    throw new Error("Describe " + path + " in scripts/reference-content.mjs");
  const [topic, task, needs = "Node", mode = "run"] = examples[name];
  const action =
    mode === "module" ? "Check only" : mode === "vite" ? "Vite" : "Run";
  return `| ${topic} | [${task}](../../${path}) | ${needs} | ${action} | \`${name}\` |`;
}

export function renderEntryPoints(pkg) {
  return Object.keys(pkg.exports)
    .map((key) => {
      if (!Object.hasOwn(entryPoints, key))
        throw new Error(
          "Missing usage for " + key + " in scripts/reference-content.mjs",
        );
      const [purpose, code] = entryPoints[key];
      return `### \`${pkg.name}${key.slice(1)}\`\n\n${purpose}\n\n\`\`\`ts\n${code}\n\`\`\``;
    })
    .join("\n\n");
}

export const troubleshooting = `## Fix a missing match arm

Save this intentionally incomplete example as \`area.fun\` in a FunkScript project.

\`\`\`funkscript
schema Shape =
  | Circle(radius: Number)
  | Rect(width: Number, height: Number)

export area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
\`\`\`

Run \`npx funkscript check area.fun --json\`. The first diagnostic has code
\`FS_NON_EXHAUSTIVE_MATCH\` and names the missing variant \`Rect\`. Use
\`npx funkscript explain FS_NON_EXHAUSTIVE_MATCH\` to see why it matters.

Keep the schema. Replace the function with one that computes both areas.

\`\`\`funkscript
export area = (s: Shape) => match s
  | Circle(r) => 3.14 * r * r
  | Rect(width, height) => width * height
\`\`\`

Run the same check again. Expect \`success: true\` and zero errors. Test a
rectangle of width 3 and height 4. A wildcard returning zero would silence
the diagnostic but give the wrong answer instead of 12.

## Investigate a project rule

If a file passes in one folder and fails in another, run
\`npx funkscript config rules --file src/main.fun --json\` with each actual
path. Compare the active rules before changing project settings. Run
\`npx funkscript check src --json\` after the edit to include callers.`;

export const exampleIntro = `Start from a repository checkout with Node.js and npm. Run these commands
from the repository root. Install dependencies and build once.

\`\`\`sh
npm ci
npm run build
node dist/cli/index.js run examples/hello.fun
\`\`\`

Expect \`Hello, Ada!, Hello, Grace!, Hello, Alan!\`. To try another **Run**
entry, replace \`hello.fun\` with its file name. If the names run together,
inspect the separator passed to \`join\`.

- **Check only** marks a module without a standalone program. Use
  \`node dist/cli/index.js check examples/user-login-domain.fun\`.
- **Vite** runs in a browser. Use \`cd examples/solid-demo\` and \`npx vite\`.
  Add a task, mark it complete and switch filters to check the update.
- **Run** includes servers and programs with external dependencies. Check
  the environment column before starting one. Stop a server with Ctrl+C.

The catalog is generated from the repository. CI checks selected programs, including the greeting above.\n\n## Find an example`;
