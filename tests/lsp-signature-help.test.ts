import { describe, expect, it } from "vitest";
import { findSignatureHelp } from "../src/lsp/signature-help.js";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const uri = `file://${process.cwd()}/signature-test.fun`;
function atCursor(input: string) {
  const index = input.indexOf("<cursor>");
  const prefix = input.slice(0, index);
  const lines = prefix.split("\n");
  return {
    source: input.replace("<cursor>", ""),
    position: { line: lines.length - 1, character: lines.at(-1)!.length },
  };
}

describe("signature help", () => {
  it("shows local parameters as a user starts an incomplete call", () => {
    const { source, position } = atCursor(
      "greet = (name: String, count: Number) => name\nvalue = greet(<cursor>",
    );
    const help = findSignatureHelp(source, uri, position);
    expect(help?.signatures[0]!.label).toContain("name: string");
    expect(help?.signatures[0]!.label).toContain("count: number");
    expect(help?.activeParameter).toBe(0);
  });

  it("tracks the active argument without counting nested commas", () => {
    const { source, position } = atCursor(
      "f = (a: Number, b: String) => b\ng = (a: Number, b: Number) => a\nvalue = f(g(1, 2), <cursor>)",
    );
    const help = findSignatureHelp(source, uri, position);
    expect(help?.activeParameter).toBe(1);
    expect(help?.signatures[0]!.parameters?.map((p) => p.label)).toEqual([
      "a",
      "b",
    ]);
  });

  it("returns TypeScript overloads and their documentation", () => {
    const { source, position } = atCursor(
      "ts { /** Select by text. */ declare function choose(value: string): string; declare function choose(value: number): number; }\nvalue = choose(<cursor>)",
    );
    const help = findSignatureHelp(source, uri, position);
    expect(help?.signatures).toHaveLength(2);
    expect(help?.signatures[0]!.label).toContain("value: string");
    expect(help?.signatures[1]!.label).toContain("value: number");
  });

  it("shows signatures for imported TypeScript functions", () => {
    const directory = mkdtempSync(join(tmpdir(), "funk-signature-"));
    try {
      writeFileSync(
        join(directory, "library.ts"),
        "export function greet(name: string, count: number): string { return name.repeat(count); }\n",
      );
      const { source, position } = atCursor(
        'import { greet } from "./library.ts"\nvalue = greet("hello", <cursor>)',
      );
      const help = findSignatureHelp(
        source,
        pathToFileURL(join(directory, "main.fun")).href,
        position,
      );
      expect(help?.signatures[0]!.label).toContain("name: string");
      expect(help?.signatures[0]!.label).toContain("count: number");
      expect(help?.activeParameter).toBe(1);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("shows signatures for Effect APIs", () => {
    const { source, position } = atCursor(
      'import { Console } from "effect"\nvalue = Console.log(<cursor>)',
    );
    expect(
      findSignatureHelp(source, uri, position)?.signatures.length,
    ).toBeGreaterThan(0);
  });

  it("uses unsaved FunkScript imports for signatures", () => {
    const directory = mkdtempSync(join(tmpdir(), "funk-signature-"));
    try {
      const library = join(directory, "library.fun");
      writeFileSync(library, "export greet = (old: String) => old\n");
      const main = pathToFileURL(join(directory, "main.fun")).href;
      const { source, position } = atCursor(
        'import { greet } from "./library.fun"\nvalue = greet(<cursor>)',
      );
      const help = findSignatureHelp(source, main, position, [
        {
          uri: pathToFileURL(library).href,
          text: "export greet = (name: String, count: Number) => name\n",
        },
      ]);
      expect(help?.signatures[0]!.label).toContain("count: number");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("resolves signatures through transitive FunkScript re-exports", () => {
    const directory = mkdtempSync(join(tmpdir(), "funk-signature-"));
    try {
      writeFileSync(
        join(directory, "greeter.fun"),
        "export greet = (name: String, count: Number) => name\n",
      );
      writeFileSync(
        join(directory, "barrel.fun"),
        'export { greet } from "./greeter.fun"\n',
      );
      const { source, position } = atCursor(
        'import { greet } from "./barrel.fun"\nvalue = greet(<cursor>)',
      );
      const help = findSignatureHelp(
        source,
        pathToFileURL(join(directory, "main.fun")).href,
        position,
      );
      expect(help?.signatures[0]!.label).toContain("name: string");
      expect(help?.signatures[0]!.label).toContain("count: number");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("keeps help visible when the cursor is inside a string argument", () => {
    const { source, position } = atCursor(
      'greet = (name: String) => name\nvalue = greet("hel<cursor>lo")',
    );
    expect(
      findSignatureHelp(source, uri, position)?.signatures[0]!.label,
    ).toContain("name: string");
  });

  it("shows help while typing an unfinished string argument", () => {
    const { source, position } = atCursor(
      'greet = (name: String) => name\nvalue = greet("hello<cursor>',
    );
    expect(
      findSignatureHelp(source, uri, position)?.signatures[0]!.label,
    ).toContain("name: string");
  });

  it("advertises and handles the language-server request", async () => {
    const server = new FunkScriptLspServer();
    const capabilities = server.onInitializeHandler({
      processId: null,
      rootUri: null,
      capabilities: {},
    }).capabilities;
    expect(capabilities.signatureHelpProvider?.triggerCharacters).toEqual([
      "(",
      ",",
    ]);
    const { source, position } = atCursor(
      "greet = (name: String) => name\nvalue = greet(<cursor>)",
    );
    server.onDidOpenHandler({
      textDocument: { uri, languageId: "funkscript", version: 1, text: source },
    });
    expect(
      server.onSignatureHelpHandler({ textDocument: { uri }, position })
        ?.signatures[0]!.label,
    ).toContain("name: string");
    server.dispose();
  });
});
