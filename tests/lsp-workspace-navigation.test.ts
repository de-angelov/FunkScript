import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FunkScriptLspServer } from "../src/lsp/server.js";

describe("workspace navigation", () => {
  it("includes closed files and prefers unsaved open documents for workspace symbols", () => {
    const dir = mkdtempSync(join(tmpdir(), "funk-workspace-"));
    const server = new FunkScriptLspServer();
    try {
      const file = join(dir, "model.fun");
      const uri = pathToFileURL(file).href;
      writeFileSync(file, "export closedSymbol = 1\n");
      server.onInitializeHandler({
        processId: null,
        rootUri: pathToFileURL(dir).href,
        capabilities: {},
      });
      expect(
        server
          .onWorkspaceSymbolHandler({ query: "closedSymbol" })
          .map((s) => s.name),
      ).toContain("closedSymbol");
      server.onDidOpenHandler({
        textDocument: {
          uri,
          languageId: "funkscript",
          version: 1,
          text: "export openSymbol = 1\n",
        },
      });
      expect(
        server.onWorkspaceSymbolHandler({ query: "closedSymbol" }),
      ).toEqual([]);
      expect(
        server
          .onWorkspaceSymbolHandler({ query: "openSymbol" })
          .map((s) => s.name),
      ).toContain("openSymbol");
    } finally {
      server.onShutdownHandler();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps navigation working with symlinks while rejecting unsafe workspace rename", () => {
    const dir = mkdtempSync(join(tmpdir(), "funk-workspace-"));
    const external = mkdtempSync(join(tmpdir(), "funk-external-"));
    const server = new FunkScriptLspServer();
    try {
      const file = join(dir, "main.fun");
      const uri = pathToFileURL(file).href;
      const text = "value = 1\nother = value\n";
      writeFileSync(file, text);
      symlinkSync(external, join(dir, "linked"), "dir");
      server.onInitializeHandler({
        processId: null,
        rootUri: pathToFileURL(dir).href,
        capabilities: {},
      });
      server.onDidOpenHandler({
        textDocument: { uri, languageId: "funkscript", version: 1, text },
      });
      const position = { line: 1, character: 9 };
      expect(
        server.onDefinitionHandler({ textDocument: { uri }, position }),
      ).toMatchObject({ uri });
      expect(
        server.onReferencesHandler({
          textDocument: { uri },
          position,
          context: { includeDeclaration: true },
        }).length,
      ).toBeGreaterThan(0);
      expect(
        server.onWorkspaceSymbolHandler({ query: "value" }).map((s) => s.name),
      ).toContain("value");
      expect(
        server.onPrepareRenameHandler({ textDocument: { uri }, position }),
      ).toBeNull();
      expect(
        server.onRenameHandler({
          textDocument: { uri },
          position,
          newName: "renamed",
        }),
      ).toBeNull();
    } finally {
      server.onShutdownHandler();
      rmSync(dir, { recursive: true, force: true });
      rmSync(external, { recursive: true, force: true });
    }
  });

  it("resolves and renames imports through in-root file aliases without duplicate edits", () => {
    const dir = mkdtempSync(join(tmpdir(), "funk-workspace-"));
    const server = new FunkScriptLspServer();
    try {
      const model = join(dir, "model.fun");
      const alias = join(dir, "linked.fun");
      const app = join(dir, "app.fun");
      const modelUri = pathToFileURL(model).href;
      const aliasUri = pathToFileURL(alias).href;
      const appUri = pathToFileURL(app).href;
      writeFileSync(model, "export oldValue = 1\n");
      symlinkSync(model, alias);
      symlinkSync(dir, join(dir, "cycle"), "dir");
      const source = 'import { value } from "./linked.js"\nother = value\n';
      writeFileSync(app, source);
      server.onInitializeHandler({
        processId: null,
        rootUri: pathToFileURL(dir).href,
        capabilities: {},
      });
      server.onDidOpenHandler({
        textDocument: {
          uri: appUri,
          languageId: "funkscript",
          version: 1,
          text: source,
        },
      });
      server.onDidOpenHandler({
        textDocument: {
          uri: aliasUri,
          languageId: "funkscript",
          version: 2,
          text: "export value = 2\n",
        },
      });
      const position = { line: 1, character: 9 };
      expect(
        server.onDefinitionHandler({ textDocument: { uri: appUri }, position }),
      ).toMatchObject({ uri: aliasUri });
      const edits = server.onRenameHandler({
        textDocument: { uri: appUri },
        position,
        newName: "amount",
      });
      expect(Object.keys(edits?.changes ?? {}).sort()).toEqual(
        [aliasUri, appUri].sort(),
      );
      expect(edits?.changes?.[aliasUri]).toHaveLength(1);
      expect(edits?.changes?.[modelUri]).toBeUndefined();
      expect(
        server
          .onWorkspaceSymbolHandler({ query: "value" })
          .filter((s) => s.name === "value"),
      ).toHaveLength(1);
      const aliasEdits = server.onRenameHandler({
        textDocument: { uri: aliasUri },
        position: { line: 0, character: 8 },
        newName: "amount",
      });
      expect(Object.keys(aliasEdits?.changes ?? {}).sort()).toEqual(
        [aliasUri, appUri].sort(),
      );
      server.onDidOpenHandler({
        textDocument: {
          uri: modelUri,
          languageId: "funkscript",
          version: 3,
          text: "export value = 3\n",
        },
      });
      expect(
        server.onRenameHandler({
          textDocument: { uri: appUri },
          position,
          newName: "amount",
        }),
      ).toBeNull();
    } finally {
      server.onShutdownHandler();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
