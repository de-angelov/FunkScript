import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { resolveModuleDoc } from "../src/lsp/module-document.js";
import { workspaceSnapshot } from "../src/lsp/workspace.js";
import { collectImportedSymbols } from "../src/lsp/completion-text.js";
import {
  findImportedDeclaration,
  tryParseProgram,
} from "../src/lsp/hover-resolve.js";

it("resolves directory imports for hover and completion, preferring unsaved text", () => {
  const root = mkdtempSync(join(tmpdir(), "funkscript-module-"));
  try {
    mkdirSync(join(root, "pkg"));
    const index = join(root, "pkg", "index.fun");
    const uri = pathToFileURL(join(root, "main.fun")).href;
    const source = 'import { x } from "./pkg"';
    const ast = tryParseProgram(source, uri)!;
    const disk = { uri: pathToFileURL(index).href, text: "export x = 1" };
    const open = { ...disk, text: "export x = 2" };
    writeFileSync(index, disk.text);
    for (const documents of [[], [open]]) {
      const expected = documents[0] ?? disk;
      expect(
        collectImportedSymbols(source, uri, documents).get("x")?.doc,
      ).toEqual(expected);
      expect(findImportedDeclaration(ast, uri, "x", documents)?.doc).toEqual(
        expected,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("indexes .fun and .funx without resolving retired .funs files", () => {
  const root = mkdtempSync(join(tmpdir(), "funkscript-extensions-"));
  try {
    mkdirSync(join(root, "pkg"));
    const uri = (name: string) => pathToFileURL(join(root, name)).href;
    for (const file of [
      "main.fun",
      "view.funx",
      "legacy.funs",
      "pkg/index.funs",
      "js.ts",
    ])
      writeFileSync(join(root, file), "export x = 1");
    const open = {
      uri: uri("legacy.funs"),
      text: "export x = 2",
      languageId: "funkscript",
      version: 1,
    };
    const snapshot = workspaceSnapshot([root], [open], []);
    expect(snapshot?.fun.map((doc) => doc.uri).sort()).toEqual([
      uri("main.fun"),
      uri("view.funx"),
    ]);
    expect(snapshot?.interop.map((doc) => doc.uri)).toEqual([uri("js.ts")]);
    for (const name of ["./legacy", "./legacy.funs", "./pkg"])
      expect(resolveModuleDoc(uri("main.fun"), name, [open])).toBeNull();
    expect(resolveModuleDoc(uri("main.fun"), "./view")?.uri).toBe(
      uri("view.funx"),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
