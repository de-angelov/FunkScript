import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-languageserver/node";

const repo = fileURLToPath(new URL("..", import.meta.url));
const root = await mkdtemp(join(tmpdir(), "funkscript-mapper-"));
const uri = (name) => pathToFileURL(join(root, name)).href;
const greet = 'export greet = (name: String): String => "Hello, {name}!"\n';
const badge = "export Badge = (label: String) => <span>{label}</span>\n";
const consumer = [
  'import { greet } from "./greet.fun";',
  'import { Badge } from "./badge.funx";',
  'export const message = greet("Ada");',
  'export const badge = Badge("Status");',
].join("\n");
const jsConsumer = [
  'import { greet } from "./greet.js";',
  'import { Badge } from "./badge.js";',
  'export const message = greet("Ada");',
  'export const badge = Badge("Status");',
].join("\n");
const schema = [
  'import { fromTs } from "funkscript/schema"',
  'import type { User as UserType } from "./schema-types.js"',
  "",
  "export User = fromTs(UserType)",
  "",
].join("\n");
const typeConsumer = [
  'import type { User } from "./schema.fun";',
  'export const valid: User = { id: "1", name: "Ada" };',
  'export const invalid: User = { id: "1" };',
].join("\n");

try {
  await mkdir(join(root, "node_modules"));
  await symlink(repo, join(root, "node_modules", "funkscript"), "junction");
  await symlink(
    join(repo, "node_modules", "effect"),
    join(root, "node_modules", "effect"),
    "junction",
  );
  await mkdir(join(root, ".funkscript/types"), { recursive: true });
  const files = {
    "tsconfig.json": JSON.stringify({
      contentMappers: [
        { package: "funkscript", extensions: [".fun", ".funx"] },
      ],
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: "esnext",
        moduleResolution: "bundler",
        jsx: "preserve",
        types: [],
        rootDirs: [".", ".funkscript/types"],
      },
      include: ["*.ts", "*.fun", "*.funx"],
    }),
    ".funkscript/types/greet.ts": 'export * from "../../greet.fun";\n',
    ".funkscript/types/badge.tsx": 'export * from "../../badge.funx";\n',
    "greet.fun": greet,
    "badge.funx": badge,
    "without-shim.fun": greet,
    "consumer.ts": consumer,
    "js-consumer.ts": jsConsumer,
    "schema-types.ts": "export interface User { id: string; name: string }\n",
    "schema.fun": schema,
    "type-consumer.ts": typeConsumer,
    "missing-shim.ts": 'export { greet } from "./without-shim.js";\n',
    "jsx.d.ts":
      "declare namespace JSX { interface IntrinsicElements { span: { children?: unknown } } }",
  };
  await Promise.all(
    Object.entries(files).map(([name, text]) =>
      writeFile(join(root, name), text),
    ),
  );

  const tsc =
    process.env.FUNKSCRIPT_MAPPER_TSC ??
    join(repo, "node_modules/typescript71/bin/tsc");
  const server = spawn(process.execPath, [tsc, "--lsp", "--stdio"], {
    cwd: root,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const exited = once(server, "close");
  let stderr = "";
  server.stderr.setEncoding("utf8").on("data", (chunk) => {
    stderr += chunk;
  });
  const connection = createMessageConnection(
    new StreamMessageReader(server.stdout),
    new StreamMessageWriter(server.stdin),
  );
  connection.listen();
  const timeout = setTimeout(() => server.kill(), 30_000);
  const diagnostic = (name) =>
    connection.sendRequest("textDocument/diagnostic", {
      textDocument: { uri: uri(name) },
    });
  const codes = async (name) =>
    (await diagnostic(name)).items.map(({ code }) => Number(code));
  const edit = (name, version, text) =>
    connection.sendNotification("textDocument/didChange", {
      textDocument: { uri: uri(name), version },
      contentChanges: [{ text }],
    });

  try {
    await connection.sendRequest("initialize", {
      processId: process.pid,
      rootUri: uri("."),
      initializationOptions: { runExternalCode: true },
      capabilities: { textDocument: { diagnostic: {} } },
    });
    await connection.sendNotification("initialized", {});
    for (const [name, text, languageId] of [
      ["consumer.ts", consumer, "typescript"],
      ["js-consumer.ts", jsConsumer, "typescript"],
      ["type-consumer.ts", typeConsumer, "typescript"],
      ["missing-shim.ts", files["missing-shim.ts"], "typescript"],
      ["greet.fun", greet, "funkscript"],
      ["badge.funx", badge, "funkscriptx"],
    ]) {
      await connection.sendNotification("textDocument/didOpen", {
        textDocument: { uri: uri(name), version: 1, languageId, text },
      });
    }
    assert.deepEqual(await codes("consumer.ts"), []);
    assert.deepEqual(await codes("js-consumer.ts"), []);
    assert.deepEqual(await codes("type-consumer.ts"), [2741]);
    assert.deepEqual(await codes("missing-shim.ts"), [2307]);
    await edit("greet.fun", 2, greet.replace("name: String", "name: Number"));
    assert.deepEqual(await codes("consumer.ts"), [2345]);
    assert.deepEqual(await codes("js-consumer.ts"), [2345]);
    await edit(
      "badge.funx",
      2,
      badge.replace("label: String", "label: Number"),
    );
    assert.deepEqual(await codes("consumer.ts"), [2345, 2345]);
    assert.deepEqual(await codes("js-consumer.ts"), [2345, 2345]);
    await edit("greet.fun", 3, greet);
    await edit("badge.funx", 3, badge);
    assert.deepEqual(await codes("consumer.ts"), []);
    assert.deepEqual(await codes("js-consumer.ts"), []);
    const invalid = "export greet = (name: String): String => missingName\n";
    await edit("greet.fun", 4, invalid);
    const report = await diagnostic("greet.fun");
    const error = report.items.find(({ code }) => Number(code) === 2304);
    assert.deepEqual(
      error?.range,
      {
        start: { line: 0, character: invalid.indexOf("missingName") },
        end: {
          line: 0,
          character: invalid.indexOf("missingName") + "missingName".length,
        },
      },
      JSON.stringify(report),
    );
    const invalidBadge = badge.replace("{label}", '{"🙂"}{unknownLabel}');
    await edit("badge.funx", 4, invalidBadge);
    const jsxReport = await diagnostic("badge.funx");
    const jsxError = jsxReport.items.find(({ code }) => Number(code) === 2304);
    assert.deepEqual(
      jsxError?.range,
      {
        start: { line: 0, character: invalidBadge.indexOf("unknownLabel") },
        end: {
          line: 0,
          character:
            invalidBadge.indexOf("unknownLabel") + "unknownLabel".length,
        },
      },
      JSON.stringify(jsxReport),
    );
    await edit("greet.fun", 5, greet);
    await edit("badge.funx", 5, badge);
    for (const [name, line, symbol, target, declaration] of [
      ["consumer.ts", 0, "greet", "greet.fun", greet],
      ["js-consumer.ts", 0, "greet", "greet.fun", greet],
      ["consumer.ts", 1, "Badge", "badge.funx", badge],
      ["js-consumer.ts", 1, "Badge", "badge.funx", badge],
      ["consumer.ts", 2, "greet", "greet.fun", greet],
    ]) {
      const character = files[name].split("\n")[line].indexOf(symbol);
      const definitions = await connection.sendRequest(
        "textDocument/definition",
        {
          textDocument: { uri: uri(name) },
          position: { line, character },
        },
      );
      const originalStart = declaration.indexOf(symbol);
      assert.deepEqual(
        definitions,
        [
          {
            uri: uri(target),
            range: {
              start: { line: 0, character: originalStart },
              end: { line: 0, character: originalStart + symbol.length },
            },
          },
        ],
        `definition for ${symbol} in ${name}`,
      );
    }
    assert.equal(await readFile(join(root, "greet.fun"), "utf8"), greet);
    assert.equal(await readFile(join(root, "badge.funx"), "utf8"), badge);
    await edit("greet.fun", 6, "");
    assert.deepEqual(await codes("greet.fun"), []);
    await edit("greet.fun", 7, "export greet =");
    const parseReport = await diagnostic("greet.fun");
    assert.ok(
      parseReport.items.some(
        ({ source, code }) => source === "funkscript" && Number(code) === 1,
      ),
      JSON.stringify(parseReport),
    );
    await connection.sendRequest("shutdown");
    await connection.sendNotification("exit");
    const [exitCode, signal] = await exited;
    // Both tested native versions can report context cancellation after LSP exit.
    assert.equal(signal, null, stderr);
    assert.ok(
      exitCode === 0 ||
        (exitCode === 1 && stderr.trim() === "context canceled"),
      stderr,
    );
    console.log("TypeScript LSP mapper checks passed.");
  } catch (error) {
    throw new Error(stderr.trim() || "TypeScript LSP mapper check failed", {
      cause: error,
    });
  } finally {
    clearTimeout(timeout);
    connection.dispose();
    server.kill();
    await exited;
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
