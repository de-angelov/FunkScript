import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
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
