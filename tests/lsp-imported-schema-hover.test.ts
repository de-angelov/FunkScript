import { describe, expect, it } from "vitest";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

describe("imported schema hover", () => {
  it("resolves imported errors from unopened workspace files", async () => {
    const root = mkdtempSync(join(tmpdir(), "funkscript-errors-"));
    try {
      writeFileSync(
        join(root, "errors.fun"),
        "export error DatabaseError = { message: String }\n",
      );
      const source =
        'import { DatabaseError } from "./errors.fun"\nmake = () => DatabaseError({ message: "oops" })\n';
      const uri = pathToFileURL(join(root, "database.fun")).href;
      const server = new FunkScriptLspServer();
      server.onInitializeHandler({
        processId: null,
        rootUri: pathToFileURL(root).href,
        capabilities: {},
      });
      server.onDidOpenHandler({
        textDocument: {
          uri,
          text: source,
          version: 1,
          languageId: "funkscript",
        },
      });
      const hover = await server.onHoverHandler({
        textDocument: { uri },
        position: { line: 0, character: 12 },
      });
      expect(
        (hover?.contents as { value: string } | undefined)?.value,
      ).toContain("error DatabaseError = { message: String }");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("shows imported error declarations rather than any on imports and uses", async () => {
    const server = new FunkScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funkscript" },
      });
    open(
      "file:///project/errors.fun",
      "export error DatabaseError = { message: String }\nexport error UsernameTaken = { message: String }\n",
    );
    const uri = "file:///project/database.fun";
    open(
      uri,
      'import { DatabaseError, UsernameTaken } from "./errors.fun"\nmake = () => DatabaseError({ message: "oops" })\n',
    );
    for (const [line, character, name] of [
      [0, 10, "DatabaseError"],
      [0, 26, "UsernameTaken"],
      [1, 15, "DatabaseError"],
    ] as const) {
      const hover = await server.onHoverHandler({
        textDocument: { uri },
        position: { line, character },
      });
      const value =
        (hover?.contents as { value: string } | undefined)?.value ?? "";
      expect(value, name).toContain(name);
      expect(value, name).toContain("message: String");
      expect(value, name).not.toMatch(/\bany\b/);
    }
  });
  it("resolves renamed errors through re-exports without overriding shadowed names", async () => {
    const server = new FunkScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funkscript" },
      });
    open(
      "file:///project/errors.fun",
      "export error DatabaseError = { message: String }\n",
    );
    open(
      "file:///project/barrel.fun",
      'export { DatabaseError } from "./errors.fun"\n',
    );
    const uri = "file:///project/client.fun";
    const text =
      'import { DatabaseError as StorageError } from "./barrel.js"\nmake = () => StorageError({ message: "oops" })\nshadow = (StorageError: String) => 0\n';
    open(uri, text);
    for (const [line, character] of [
      [0, 27],
      [1, 17],
    ] as const) {
      const hover = await server.onHoverHandler({
        textDocument: { uri },
        position: { line, character },
      });
      expect(
        (hover?.contents as { value: string } | undefined)?.value,
      ).toContain("error DatabaseError = { message: String }");
      expect(hover?.range?.start.line).toBe(line);
    }
    const shadow = await server.onHoverHandler({
      textDocument: { uri },
      position: { line: 2, character: 12 },
    });
    expect(JSON.stringify(shadow)).not.toContain("error DatabaseError");
  });
  it("resolves imports and uses through re-exports with the origin range", async () => {
    const server = new FunkScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funkscript" },
      });
    open(
      "file:///project/errors.fun",
      "export error Bad = { message: String }\nexport error Worse = { message: String }\nexport schema AppError = Bad | Worse\n",
    );
    open(
      "file:///project/barrel.fun",
      'export { AppError } from "./errors.js"\n',
    );
    const uri = "file:///project/app.fun";
    open(
      uri,
      'import { AppError } from "./barrel.js"\nexport use = (err: AppError) => err\n',
    );
    for (const position of [
      { line: 0, character: 10 },
      { line: 1, character: 20 },
    ]) {
      const hover = await server.onHoverHandler({
        textDocument: { uri },
        position,
      });
      expect((hover?.contents as { value: string }).value).toContain(
        "Bad | Worse",
      );
      expect((hover?.contents as { value: string }).value).not.toContain("any");
      expect(hover?.range?.start.line).toBe(position.line);
    }
  });
  it("does not substitute an imported schema for a shadowing parameter", async () => {
    const server = new FunkScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funkscript" },
      });
    open(
      "file:///project/model.fun",
      "export schema Page = { value: String }\n",
    );
    const uri = "file:///project/app.fun";
    open(
      uri,
      'import { Page } from "./model.js"\nexport read = (Page: String) => Page\n',
    );
    const hover = await server.onHoverHandler({
      textDocument: { uri },
      position: { line: 1, character: 16 },
    });
    expect(JSON.stringify(hover)).not.toContain("Data schema");
  });
});
