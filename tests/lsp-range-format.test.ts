import { describe, expect, it } from "vitest";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { formatSelection } from "../src/lsp/range-format.js";

describe("LSP range formatting", () => {
  it("formats selected code without changing other lines", () => {
    const server = new FunkScriptLspServer();
    const uri = "file:///project/main.fun";
    const source = "first=1\nsecond=2\nthird=3\n";
    server.onDidOpenHandler({
      textDocument: { uri, text: source, languageId: "funkscript", version: 1 },
    });
    const edits = server.onRangeFormattingHandler({
      textDocument: { uri },
      range: {
        start: { line: 1, character: 0 },
        end: { line: 1, character: 8 },
      },
      options: { tabSize: 2, insertSpaces: true },
    });
    expect(edits).toEqual([
      {
        range: {
          start: { line: 1, character: 0 },
          end: { line: 1, character: 8 },
        },
        newText: "second = 2",
      },
    ]);
  });

  it("refuses whitespace edits that change nesting or comment positions", () => {
    const uri = "file:///project/main.fun";
    const range = {
      start: { line: 0, character: 0 },
      end: { line: 1, character: 8 },
    };
    const source = "value = 1\nnext = 2\n";
    expect(
      formatSelection(source, "value = 1 next = 2\n", uri, range),
    ).toBeNull();
    const withComment = "a=1 // keep\nb=2\n";
    expect(
      formatSelection(withComment, "a=1\n// keep\nb=2\n", uri, {
        start: { line: 0, character: 0 },
        end: { line: 1, character: 3 },
      }),
    ).toBeNull();
  });

  it("formats a selected line inside a block while preserving adjacent comments", () => {
    const server = new FunkScriptLspServer();
    const uri = "file:///project/main.fun";
    const source =
      "schema Person = {\n  // keep this comment\n  name:String\n}\n";
    server.onDidOpenHandler({
      textDocument: { uri, text: source, languageId: "funkscript", version: 1 },
    });
    const range = {
      start: { line: 2, character: 0 },
      end: { line: 2, character: 13 },
    };
    expect(
      server.onRangeFormattingHandler({
        textDocument: { uri },
        range,
        options: { tabSize: 2, insertSpaces: true },
      }),
    ).toEqual([{ range, newText: "  name: String" }]);
  });

  it("does not alter characters outside a partial expression selection", () => {
    const range = {
      start: { line: 0, character: 2 },
      end: { line: 0, character: 4 },
    };
    expect(
      formatSelection(
        "value=1\n",
        "value = 1\n",
        "file:///project/main.fun",
        range,
      ),
    ).toEqual([]);
  });

  it("rejects malformed or out-of-bounds selections", () => {
    const range = {
      start: { line: 5, character: 0 },
      end: { line: 5, character: 1 },
    };
    expect(
      formatSelection("a=1\n", "a = 1\n", "file:///project/main.fun", range),
    ).toBeNull();
  });
});

it("offers the same formatting edit for an untitled buffer", () => {
  const server = new FunkScriptLspServer();
  const uri = "untitled:Untitled-1";
  try {
    server.onDidOpenHandler({
      textDocument: {
        uri,
        languageId: "funkscript",
        version: 1,
        text: "x=1\n",
      },
    });
    const range = {
      start: { line: 0, character: 0 },
      end: { line: 1, character: 0 },
    };
    const actions = server.onCodeActionHandler({
      textDocument: { uri },
      range,
      context: { diagnostics: [] },
    });
    expect(
      actions.find((a) => a.title === "Format document")?.edit?.changes?.[uri],
    ).toEqual([{ range, newText: "x = 1\n" }]);
  } finally {
    server.onShutdownHandler();
  }
});
