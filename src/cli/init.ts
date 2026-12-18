import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { toErrorMessage } from "../errors.js";
import { FUNKSCRIPT_VERSION } from "../version.js";
import { FUNKSCRIPT_SKILL_MD } from "./init-skill.js";

export type TemplateType =
  "effect-cli" | "bun-server" | "vite-react" | "vite-solid";

const SUPPORTED_TEMPLATES: Record<string, TemplateType> = {
  default: "effect-cli",
  "effect-cli": "effect-cli",
  effect: "effect-cli",
  cli: "effect-cli",
  "bun-server": "bun-server",
  bun: "bun-server",
  server: "bun-server",
  "vite-react": "vite-react",
  react: "vite-react",
  "vite-solid": "vite-solid",
  solid: "vite-solid",
};

export interface InitOptions {
  cwd?: string;
  template?: string;
  force?: boolean;
}

export function resolveTemplate(
  rawTemplate?: string,
): TemplateType | undefined {
  if (!rawTemplate) return "effect-cli";
  return SUPPORTED_TEMPLATES[rawTemplate.toLowerCase().trim()];
}

interface TemplateFiles {
  [filePath: string]: string;
}

function getTemplateFiles(
  projectName: string,
  template: TemplateType,
): TemplateFiles {
  const gitignore = `node_modules/
dist/
.funkscript-cache/
.funkscript/
.DS_Store
`;

  switch (template) {
    case "bun-server":
      return {
        "package.json": JSON.stringify(
          {
            name: projectName,
            version: "0.1.0",
            type: "module",
            scripts: {
              dev: "bun --watch src/index.fun",
              start: "funkscript run --fast src/index.fun",
              test: "funkscript test --engine bun",
              build: "funkscript build --target bun src/index.fun",
              fmt: "funkscript fmt src tests",
              check: "funkscript check",
            },
            dependencies: {
              effect: "^4.2.1",
              funkscript: `^${FUNKSCRIPT_VERSION}`,
            },
            devDependencies: {
              "@types/bun": "^1.4.4",
            },
          },
          null,
          2,
        ),
        "bunfig.toml": `preload = ["funkscript/bun/preload"]\n`,
        "tsconfig.json": JSON.stringify(
          {
            compilerOptions: {
              target: "ESNext",
              module: "ESNext",
              moduleResolution: "bundler",
              types: ["bun-types"],
              strict: true,
              skipLibCheck: true,
            },
            include: ["src", "tests", ".funkscript/types"],
          },
          null,
          2,
        ),
        ".gitignore": gitignore,
        "src/index.fun": `ts { const startServer = (handler: (req: Request) => Response) => Bun.serve({ port: 3000, fetch: handler }); }

export handleRequest = (_req: Request): Response => Response("Hello from FunkScript on Bun!")

export main = () => startServer(handleRequest)
`,
        "tests/server.test.fun": `import { describe, it, expect } from "funkscript/test"
import { handleRequest } from "../src/index.fun"

suite = describe("HTTP Server", () =>
  it("returns 200 OK greeting", () =>
    req = Request("http://localhost:3000/")
    res = handleRequest(req)
    => expect(res.status).toBe(200)
  )
)
`,
        "README.md": `# ${projectName}

FunkScript application running on the Bun runtime with native \`bunfig.toml\` preload.

## Getting Started
\`\`\`bash
bun install
bun run dev      # run live in watch mode with Bun
bun run test     # run tests with native bun test
bun run build    # bundle an executable for Bun
\`\`\`
`,
      };

    case "vite-react":
      return {
        "package.json": JSON.stringify(
          {
            name: projectName,
            version: "0.1.0",
            type: "module",
            scripts: {
              dev: "vite",
              build: "vite build && tsc --noEmit",
              test: "funkscript test",
              fmt: "funkscript fmt src",
            },
            dependencies: {
              effect: "^4.2.1",
              funkscript: `^${FUNKSCRIPT_VERSION}`,
              react: "^19.0.0",
              "react-dom": "^19.0.0",
            },
            devDependencies: {
              "@types/react": "^19.0.0",
              "@types/react-dom": "^19.0.0",
              "@vitejs/plugin-react": "^4.3.4",
              typescript: "^5.6.3",
              vite: "^5.4.11",
              vitest: "^2.1.8",
            },
          },
          null,
          2,
        ),
        "vite.config.ts": `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin({ types: { include: ["src"] } }), react()],
});
`,
        "index.html": `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
        "tsconfig.json": JSON.stringify(
          {
            compilerOptions: {
              target: "ESNext",
              module: "ESNext",
              moduleResolution: "bundler",
              jsx: "react-jsx",
              allowArbitraryExtensions: true,
              rootDirs: [".", "./.funkscript/types"],
              strict: true,
              skipLibCheck: true,
            },
            include: ["src", ".funkscript/types"],
          },
          null,
          2,
        ),
        ".gitignore": gitignore,
        "src/App.funx": `import React, { useState } from "react"

export App = () =>
  [count, setCount] = useState(0)

  => <div style={{ padding: "2rem", fontFamily: "sans-serif" }}>
    <h1>FunkScript + React</h1>
    <p>Indentation-based functional notation in JSX.</p>
    <button onClick={() => setCount(count + 1)}>
      Count: {count}
    </button>
  </div>
`,
        "src/main.tsx": `import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App.funx";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
        "tests/app.test.ts": `import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { App } from "../src/App.funx";

describe("App", () => {
  it("renders the initial page", () => {
    const html = renderToStaticMarkup(React.createElement(App));
    expect(html).toContain("FunkScript + React");
    expect(html).toContain("Count: 0");
  });
});
`,
        "README.md": `# ${projectName}

React + Vite web application built with FunkScript JSX (\`.funx\`).

## Getting Started
\`\`\`bash
npm install
npm run dev     # start Vite development server
npm run build   # build production bundle
\`\`\`
`,
      };

    case "vite-solid":
      return {
        "package.json": JSON.stringify(
          {
            name: projectName,
            version: "0.1.0",
            type: "module",
            scripts: {
              dev: "vite",
              build: "vite build && tsc --noEmit",
              test: "funkscript test",
              fmt: "funkscript fmt src",
            },
            dependencies: {
              effect: "^4.2.1",
              funkscript: `^${FUNKSCRIPT_VERSION}`,
              "solid-js": "^1.9.3",
            },
            devDependencies: {
              typescript: "^5.6.3",
              vite: "^5.4.11",
              "vite-plugin-solid": "^2.11.0",
              vitest: "^2.1.8",
            },
          },
          null,
          2,
        ),
        "vite.config.ts": `import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin({ types: { include: ["src"] } }), solid({ extensions: [[".funx", { typescript: true }]] })],
});
`,
        "vitest.config.ts": `import { defineConfig } from "vitest/config";
import solid from "vite-plugin-solid";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin(), solid({ ssr: true, extensions: [[".funx", { typescript: true }]] })],
  test: { environment: "node" },
});
`,
        "index.html": `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
        "tsconfig.json": JSON.stringify(
          {
            compilerOptions: {
              target: "ESNext",
              module: "ESNext",
              moduleResolution: "bundler",
              jsx: "preserve",
              jsxImportSource: "solid-js",
              allowArbitraryExtensions: true,
              rootDirs: [".", "./.funkscript/types"],
              strict: true,
              skipLibCheck: true,
            },
            include: ["src", ".funkscript/types"],
          },
          null,
          2,
        ),
        ".gitignore": gitignore,
        "src/App.funx": `import { createSignal } from "solid-js"

export App = () =>
  [count, setCount] = createSignal(0)

  => <div style="padding: 2rem; font-family: sans-serif">
    <h1>FunkScript + Solid</h1>
    <p>Fine-grained reactive UI built with FunkScript JSX.</p>
    <button onClick={() => setCount(count() + 1)}>
      Count: {count()}
    </button>
  </div>
`,
        "src/main.tsx": `import { render } from "solid-js/web";
import { App } from "./App.funx";

render(() => <App />, document.getElementById("root")!);
`,
        "tests/app.test.ts": `import { describe, it, expect } from "vitest";
import { renderToString } from "solid-js/web";
import { App } from "../src/App.funx";

describe("App", () => {
  it("renders the initial page", () => {
    const html = renderToString(() => App());
    expect(html).toContain("FunkScript + Solid");
    expect(html).toContain("Count:");
  });
});
`,
        "README.md": `# ${projectName}

Solid.js + Vite application built with FunkScript JSX (\`.funx\`).

## Getting Started
\`\`\`bash
npm install
npm run dev     # start Vite development server
npm run build   # build production bundle
\`\`\`
`,
      };

    case "effect-cli":
    default:
      return {
        "package.json": JSON.stringify(
          {
            name: projectName,
            version: "0.1.0",
            type: "module",
            scripts: {
              start: "funkscript run src/main.fun",
              run: "funkscript run src/main.fun",
              test: "funkscript test",
              build: "funkscript build",
              fmt: "funkscript fmt src tests",
              check: "funkscript check",
            },
            dependencies: {
              effect: "^4.2.1",
              funkscript: `^${FUNKSCRIPT_VERSION}`,
            },
            devDependencies: {
              typescript: "^5.6.3",
              vitest: "^2.1.8",
            },
          },
          null,
          2,
        ),
        "tsconfig.json": JSON.stringify(
          {
            compilerOptions: {
              target: "ESNext",
              module: "NodeNext",
              moduleResolution: "NodeNext",
              strict: true,
              esModuleInterop: true,
              skipLibCheck: true,
            },
            include: ["src", "tests", ".funkscript/types"],
          },
          null,
          2,
        ),
        "vitest.config.ts": `import { defineConfig, configDefaults } from "vitest/config";
import { funkscriptPlugin } from "funkscript/vite";

export default defineConfig({
  plugins: [funkscriptPlugin()],
  test: { globals: true, include: [...configDefaults.include, "**/*.{test,spec}.{fun,funx}"] },
});
`,
        ".gitignore": gitignore,
        "src/main.fun": `import { Array, Console } from "effect"

export greet = (name: String) =>
  "Hello, {name}!"

export main =
  ["World", "FunkScript", "Effect"]
  |> map(greet)
  |> join(" ")
  |> Console.log
`,
        "tests/main.test.fun": `import { describe, it, expect } from "funkscript/test"
import { greet } from "../src/main.fun"

suite = describe("main module", () =>
  it("formats greetings correctly", () =>
    expect(greet("Developer")).toBe("Hello, Developer!")
  )
)
`,
        "README.md": `# ${projectName}

Open \`src/main.fun\` and add a name to the list. The pipeline calls
\`greet\` for each name, joins the greetings and prints one line.

## Getting Started
\`\`\`bash
npm install
npm start       # run the entry file with FunkScript
npm test        # run native FunkScript tests
npm run check   # type-check the project
npm run fmt     # format .fun source files
npm run build   # compile to TypeScript
\`\`\`
`,
      };
  }
}

export function initProject(targetDir: string, options: InitOptions = {}) {
  return Effect.gen(function* () {
    const cwd = path.resolve(options.cwd ?? process.cwd());
    const destDir = path.resolve(cwd, targetDir);
    const projectName = path.basename(destDir) || "my-funkscript-app";

    const resolvedTemplate = resolveTemplate(options.template);
    if (!resolvedTemplate) {
      return yield* Effect.fail(
        new Error(
          `Unknown template '${options.template}'. Supported templates: ${Object.keys(
            SUPPORTED_TEMPLATES,
          )
            .filter((t, i, arr) => arr.indexOf(t) === i)
            .join(", ")}`,
        ),
      );
    }

    // Check directory emptiness
    const exists = yield* Effect.tryPromise({
      try: () =>
        fs
          .stat(destDir)
          .then((s) => s.isDirectory())
          .catch(() => false),
      catch: () => false,
    });

    if (exists && !options.force) {
      const entries = yield* Effect.tryPromise({
        try: () => fs.readdir(destDir),
        catch: () => [] as string[],
      });
      const nonIgnored = entries.filter(
        (e) => e !== ".git" && e !== ".DS_Store",
      );
      if (nonIgnored.length > 0) {
        return yield* Effect.fail(
          new Error(
            `Directory is not empty: '${targetDir}'. Use --force to initialize anyway.`,
          ),
        );
      }
    }

    const files = {
      ...getTemplateFiles(projectName, resolvedTemplate),
      ".agents/skills/funkscript/SKILL.md": FUNKSCRIPT_SKILL_MD,
    };

    yield* Effect.tryPromise({
      try: async () => {
        await fs.mkdir(destDir, { recursive: true });
        for (const [relPath, content] of Object.entries(files)) {
          const fullPath = path.join(destDir, relPath);
          await fs.mkdir(path.dirname(fullPath), { recursive: true });
          await fs.writeFile(fullPath, content, "utf8");
        }
      },
      catch: (error: unknown) =>
        new Error(`Failed to initialize project: ${toErrorMessage(error)}`),
    });

    yield* Console.log(
      `✓ Created new FunkScript project '${projectName}' using template '${resolvedTemplate}' in ${destDir}`,
    );
    yield* Console.log(`\nNext steps:`);
    if (destDir !== cwd) {
      yield* Console.log(`  cd ${targetDir}`);
    }
    if (resolvedTemplate === "bun-server") {
      yield* Console.log(`  bun install`);
      yield* Console.log(`  bun run dev`);
    } else {
      yield* Console.log(`  npm install`);
      yield* Console.log(
        resolvedTemplate.startsWith("vite-") ? `  npm run dev` : `  npm start`,
      );
    }
  });
}
