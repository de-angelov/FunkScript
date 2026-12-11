import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { FunkScriptLspServer } from "../src/lsp/server.js";

it("maps CRLF and UTF-16 offsets when renaming TypeScript imports", () => {
  const root = mkdtempSync(join(tmpdir(), "funkscript-ts7-position-"));
  const server = new FunkScriptLspServer();
  try {
    const uri = (name: string) => pathToFileURL(join(root, name)).href;
    const fun = "export value = 1\n";
    const line = 'const icon = "😀"; console.log(value);';
    writeFileSync(join(root, "lib.fun"), fun);
    writeFileSync(
      join(root, "app.ts"),
      `import { value } from "./lib.js";\r\n${line}\r\n`,
    );
    server.onInitializeHandler({
      processId: null,
      rootUri: pathToFileURL(root).href,
      capabilities: {},
    });
    server.onDidOpenHandler({
      textDocument: {
        uri: uri("lib.fun"),
        languageId: "funkscript",
        version: 1,
        text: fun,
      },
    });
    const result = server.onRenameHandler({
      textDocument: { uri: uri("lib.fun") },
      position: { line: 0, character: 8 },
      newName: "amount",
    });
    expect(result?.changes?.[uri("app.ts")]).toContainEqual({
      range: {
        start: { line: 1, character: line.indexOf("value") },
        end: { line: 1, character: line.indexOf("value") + 5 },
      },
      newText: "amount",
    });
  } finally {
    server.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});

it("rejects collisions spelled with Unicode escapes", () => {
  const root = mkdtempSync(join(tmpdir(), "funkscript-ts7-collision-"));
  const server = new FunkScriptLspServer();
  try {
    const fun = "export value = 1\n";
    const uri = pathToFileURL(join(root, "lib.fun")).href;
    writeFileSync(join(root, "lib.fun"), fun);
    writeFileSync(
      join(root, "app.ts"),
      'import { value } from "./lib.js";\nconst \\u0061mount = 5;\nconsole.log(value, \\u0061mount);\n',
    );
    server.onInitializeHandler({
      processId: null,
      rootUri: pathToFileURL(root).href,
      capabilities: {},
    });
    server.onDidOpenHandler({
      textDocument: { uri, languageId: "funkscript", version: 1, text: fun },
    });
    expect(
      server.onRenameHandler({
        textDocument: { uri },
        position: { line: 0, character: 8 },
        newName: "amount",
      }),
    ).toBeNull();
  } finally {
    server.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});
