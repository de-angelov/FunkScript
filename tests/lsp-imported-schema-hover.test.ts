import { describe, expect, it } from "vitest";
import { FunScriptLspServer } from "../src/lsp/server.js";

describe("imported schema hover", () => {
  it("resolves imports and uses through re-exports with the origin range", async () => {
    const server = new FunScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funscript" },
      });
    open(
      "file:///project/errors.fun",
      "export error Bad(message: String)\nexport error Worse(message: String)\nexport schema AppError = Bad | Worse\n",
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
    const server = new FunScriptLspServer();
    const open = (uri: string, text: string) =>
      server.onDidOpenHandler({
        textDocument: { uri, text, version: 1, languageId: "funscript" },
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
