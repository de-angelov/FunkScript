import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { hoverSymbolTypeScript7 } from "../src/lsp/hover-ts7.js";

it("keeps imported types and documentation in native hover results", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-hover-"));
  try {
    writeFileSync(
      join(directory, "library.ts"),
      "/** Retrieve a number. */\nexport function load(id: string): number { return id.length; }",
    );
    const result = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const result = load("a");',
      "load",
      { line: 1, character: 22 },
    );
    expect(result?.type).toContain("id: string");
    expect(result?.type).toContain("number");
    expect(result?.docs).toContain("Retrieve a number.");

    writeFileSync(
      join(directory, "library.ts"),
      "/** Retrieve text. */\nexport function load(id: string): string { return id; }",
    );
    const edited = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const result = load("a");',
      "load",
      { line: 1, character: 22 },
    );
    expect(edited?.type).toBe("(id: string) => string");
    expect(edited?.docs).toContain("Retrieve text.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("distinguishes shadowed symbols using the generated cursor position", () => {
  const source =
    'const value = "text";\nfunction f() { const value = 42; return value; }';
  const result = hoverSymbolTypeScript7(
    join(process.cwd(), "hover-position.ts"),
    source,
    "value",
    { line: 1, character: 40 },
  );
  expect(result?.type).toBe("42");
});

it("deduplicates repeated JSDoc tags", () => {
  const directory = mkdtempSync(join(tmpdir(), "funkscript-ts7-tags-"));
  try {
    writeFileSync(
      join(directory, "library.ts"),
      "/** Load.\n * @param id identifier\n * @param id identifier\n * @param id other\n * @param id other\n */\nexport function load(id: string): number { return id.length; }",
    );
    const result = hoverSymbolTypeScript7(
      join(directory, "main.ts"),
      'import { load } from "./library.js";\nexport const x = load("a");',
      "load",
      { line: 1, character: 20 },
    );
    expect(result?.tags).toBe("@param id identifier\n@param id other");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("marks failed imported type resolution instead of presenting it as any", () => {
  const source =
    'import { missing } from "./__no_such_file__.js";\nexport const result = missing;';
  const result = hoverSymbolTypeScript7(
    join(process.cwd(), "hover-missing.ts"),
    source,
    "missing",
    { line: 1, character: 22 },
  );
  expect(result?.unresolved).toBe(true);
});
