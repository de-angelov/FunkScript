import { describe, expect, it } from "vitest";
import type { Range, SelectionRange } from "vscode-languageserver/node";
import {
  findDocumentHighlights,
  findFoldingRanges,
  findSelectionRanges,
  FunkScriptLspServer,
} from "../src/lsp/index.js";

const uri = "file:///tmp/opencode/funkscript-lsp-longtail/sample.fun";

function flatten(chain: SelectionRange | undefined): Range[] {
  const ranges: Range[] = [];
  for (let current = chain; current; current = current.parent)
    ranges.push(current.range);
  return ranges;
}

function folds(source: string) {
  return findFoldingRanges(source, uri).map((range) => ({
    startLine: range.startLine,
    endLine: range.endLine,
    kind: range.kind,
  }));
}

describe("LSP folding ranges", () => {
  const source = [
    'import { Effect } from "effect"',
    'import { x } from "./x.js"',
    "",
    "export schema User = {",
    "  name: String",
    "  age: Number",
    "}",
    "",
    "export service Greeter = {",
    "  greet: (name: String) => Effect<String>",
    "}",
    "export run = (n: Number) =>",
    "  match n",
    '    | 0 => "zero"',
    "    | other =>",
    "      value = other + 1",
    "      value",
    "",
    "export program = effect {",
    '  msg <- Effect.succeed("hello")',
    "  => msg",
    "}",
  ].join("\n");

  it("folds imports, schemas, services, match arms, blocks, and Effect blocks", () => {
    const ranges = folds(source);
    expect(ranges).toContainEqual({
      startLine: 0,
      endLine: 1,
      kind: "imports",
    });
    expect(ranges).toContainEqual({
      startLine: 3,
      endLine: 6,
      kind: "region",
    });
    expect(ranges).toContainEqual({
      startLine: 8,
      endLine: 10,
      kind: "region",
    });
    expect(ranges).toContainEqual({
      startLine: 12,
      endLine: 16,
      kind: "region",
    });
    expect(ranges).toContainEqual({
      startLine: 14,
      endLine: 16,
      kind: "region",
    });
    expect(ranges).toContainEqual({
      startLine: 15,
      endLine: 16,
      kind: "region",
    });
    expect(ranges).toContainEqual({
      startLine: 18,
      endLine: 20,
      kind: "region",
    });
  });

  it("folds nested function blocks", () => {
    const nested = [
      "export outer = () =>",
      "  inner = () =>",
      "    deep = 1",
      "    => deep",
      "  => inner()",
    ].join("\n");
    expect(folds(nested)).toEqual(
      expect.arrayContaining([
        { startLine: 1, endLine: 4, kind: "region" },
        { startLine: 2, endLine: 3, kind: "region" },
      ]),
    );
  });

  it("returns nothing for an empty or unparsable document", () => {
    expect(findFoldingRanges("", uri)).toEqual([]);
    expect(findFoldingRanges("export broken = {", uri)).toEqual([]);
  });
});

describe("LSP selection ranges", () => {
  const source = [
    "export run = (n: Number) =>",
    "  match n",
    '    | 0 => "zero"',
    "    | other =>",
    "      value = other + 1",
    "      value",
  ].join("\n");

  it("builds identifier -> expression -> declaration -> block chain", () => {
    const ranges = flatten(
      findSelectionRanges(source, uri, [{ line: 4, character: 17 }])[0],
    );
    expect(ranges[0]).toEqual({
      start: { line: 4, character: 14 },
      end: { line: 4, character: 19 },
    });
    expect(ranges).toContainEqual({
      start: { line: 4, character: 14 },
      end: { line: 4, character: 23 },
    });
    expect(ranges).toContainEqual({
      start: { line: 4, character: 6 },
      end: { line: 4, character: 23 },
    });
    expect(ranges).toContainEqual({
      start: { line: 4, character: 6 },
      end: { line: 5, character: 11 },
    });
    expect(ranges).toContainEqual({
      start: { line: 3, character: 4 },
      end: { line: 5, character: 11 },
    });
    for (let index = 1; index < ranges.length; index++) {
      const parent = ranges[index]!;
      const child = ranges[index - 1]!;
      expect(parent.start.line <= child.start.line).toBe(true);
      expect(parent.end.line >= child.end.line).toBe(true);
    }
  });

  it("keeps selection ranges safe on incomplete source", () => {
    const chains = findSelectionRanges("export broken = {\n  field", uri, [
      { line: 0, character: 8 },
    ]);
    expect(chains).toHaveLength(1);
    expect(flatten(chains[0]).length).toBeGreaterThan(0);
  });

  it("returns one chain per position for whitespace, comments, and EOF", () => {
    const source = "\n// note\nexport x = 1\n";
    const documentRange = {
      start: { line: 0, character: 0 },
      end: { line: 3, character: 0 },
    };
    const chains = findSelectionRanges(source, uri, [
      { line: 0, character: 0 },
      { line: 1, character: 4 },
      { line: 2, character: 7 },
      { line: 20, character: 0 },
    ]);
    expect(chains).toHaveLength(4);
    for (const chain of chains) {
      expect(flatten(chain).length).toBeGreaterThan(0);
    }
    // Positions outside the AST fall back to the whole document.
    expect(flatten(chains[0]).at(-1)).toEqual(documentRange);
    expect(flatten(chains[1]).at(-1)).toEqual(documentRange);
    expect(flatten(chains[3]).at(-1)).toEqual(documentRange);
  });
});

describe("LSP document highlights", () => {
  it("does not leak shadowed locals", () => {
    const source = [
      "export outer = () =>",
      "  value = 1",
      "  inner = () =>",
      "    value = 2",
      "    => value",
      "  => value",
    ].join("\n");
    const outer = findDocumentHighlights(source, uri, {
      line: 1,
      character: 2,
    });
    expect(outer.map((highlight) => highlight.range.start.line)).toEqual([
      1, 5,
    ]);
    const inner = findDocumentHighlights(source, uri, {
      line: 3,
      character: 4,
    });
    expect(inner.map((highlight) => highlight.range.start.line)).toEqual([
      3, 4,
    ]);
  });

  it("highlights every occurrence of a top-level symbol", () => {
    const source = [
      "export count = 1",
      "export double = count * 2",
      "export triple = count * 3",
    ].join("\n");
    const highlights = findDocumentHighlights(source, uri, {
      line: 0,
      character: 8,
    });
    expect(highlights.map((highlight) => highlight.range.start.line)).toEqual([
      0, 1, 2,
    ]);
  });
});

describe("LSP long-tail server wiring", () => {
  it("advertises and serves folding, selection, and highlight requests", async () => {
    const server = new FunkScriptLspServer();
    const initialized = server.onInitializeHandler({
      capabilities: {},
      rootUri: "file:///tmp/opencode/funkscript-lsp-longtail",
    } as never);
    expect(initialized.capabilities).toMatchObject({
      foldingRangeProvider: true,
      selectionRangeProvider: true,
      documentHighlightProvider: true,
    });

    const text = [
      "export count = 1",
      "export double = count * 2",
      "export nested = () =>",
      "  value = count",
      "  => value",
    ].join("\n");
    server.onDidOpenHandler({
      textDocument: { uri, languageId: "funkscript", version: 1, text },
    });

    const folding = await server.handleMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "textDocument/foldingRange",
      params: { textDocument: { uri } },
    });
    expect((folding as { result: unknown[] }).result.length).toBeGreaterThan(0);

    const selection = await server.handleMessage({
      jsonrpc: "2.0",
      id: 2,
      method: "textDocument/selectionRange",
      params: { textDocument: { uri }, positions: [{ line: 4, character: 3 }] },
    });
    expect(
      (selection as { result: SelectionRange[] }).result[0]!.range.start.line,
    ).toBe(4);

    const highlights = await server.handleMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "textDocument/documentHighlight",
      params: { textDocument: { uri }, position: { line: 3, character: 3 } },
    });
    expect((highlights as { result: unknown[] }).result).toHaveLength(2);
  });
});
