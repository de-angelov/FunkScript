import { describe, expect, it } from "vitest";
import { findErrorChannelCodeActions } from "../src/lsp/error-channel.js";
import { findHover } from "../src/lsp/hover.js";
import { findRemoveUnusedImportsCodeActions } from "../src/lsp/imports.js";
import { findInlayHints } from "../src/lsp/inlay-hints.js";
import { findFillMatchArmsCodeActions } from "../src/lsp/match-arms.js";
import { formatSelection } from "../src/lsp/range-format.js";
import { FunkScriptLspServer } from "../src/lsp/server.js";
import { findSignatureHelp } from "../src/lsp/signature-help.js";
import {
  createTextDocument,
  fullDocumentRange,
  lineLengthAt,
  lineRangeAt,
  lineTextAt,
  strictOffsetAt,
} from "../src/lsp/text-document.js";
import { findThunkPipelineCodeActions } from "../src/lsp/thunk-pipeline.js";

describe("LSP TextDocument helpers", () => {
  it("computes full document ranges for empty, LF, trailing newline, and CRLF documents", () => {
    expect(fullDocumentRange("")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    });
    expect(fullDocumentRange("a = 1")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: 5 },
    });
    expect(fullDocumentRange("a = 1\n")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 1, character: 0 },
    });
    expect(fullDocumentRange("a = 1\r\nb = 2\r\n")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 2, character: 0 },
    });
    expect(fullDocumentRange("a = 1\r\nb = 2")).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 1, character: 5 },
    });
  });

  it("reads line text, ranges, lengths, and strict offsets accurately on CRLF documents", () => {
    const doc = createTextDocument("first\r\nsecond\r\n");
    expect(lineTextAt(doc, 0)).toBe("first");
    expect(lineTextAt(doc, 1)).toBe("second");
    expect(lineTextAt(doc, 2)).toBe("");
    expect(lineTextAt(doc, -1)).toBeUndefined();
    expect(lineTextAt(doc, 3)).toBeUndefined();

    expect(lineLengthAt(doc, 0)).toBe(5);
    expect(lineLengthAt(doc, 1)).toBe(6);
    expect(lineRangeAt(doc, 1)).toEqual({
      start: { line: 1, character: 0 },
      end: { line: 1, character: 6 },
    });

    expect(strictOffsetAt(doc, { line: 0, character: 5 })).toBe(5);
    expect(strictOffsetAt(doc, { line: 1, character: 0 })).toBe(7);
    expect(strictOffsetAt(doc, { line: 1, character: 6 })).toBe(13);
    expect(strictOffsetAt(doc, { line: 0, character: 6 })).toBeNull();
    expect(strictOffsetAt(doc, { line: 3, character: 0 })).toBeNull();
    expect(strictOffsetAt(doc, { line: -1, character: 0 })).toBeNull();
    expect(strictOffsetAt(doc, { line: 0.5, character: 0 })).toBeNull();
  });

  it("handles CRLF documents across LSP providers", () => {
    const uri = "file:///project/crlf.fun";

    const sigSource = "greet = (name: String) => name\r\nx = greet(";
    const sigHelp = findSignatureHelp(sigSource, uri, {
      line: 1,
      character: "x = greet(".length,
    });
    expect(sigHelp?.signatures[0]!.label).toContain("name: string");

    const thunkSource = "a = 1\r\nb = Effect.sync(() => a + 1)\r\n";
    const thunkActions = findThunkPipelineCodeActions(thunkSource, uri, {
      start: { line: 1, character: 4 },
      end: { line: 1, character: 20 },
    });
    expect(thunkActions.length).toBeGreaterThan(0);

    const matchSource =
      "schema State = | Ready | Done\r\nhandle = (s: State) => match s\r\n  | Ready => 1\r\n";
    const matchActions = findFillMatchArmsCodeActions(matchSource, uri, {
      start: { line: 1, character: 23 },
      end: { line: 2, character: 5 },
    });
    expect(matchActions[0]?.edit?.changes?.[uri]?.[0]?.range).toEqual({
      start: { line: 2, character: 14 },
      end: { line: 2, character: 14 },
    });

    const errSource =
      "f = (): Effect.Effect<Number, String, never> => Effect.fail(1)\r\n";
    const errActions = findErrorChannelCodeActions(
      errSource,
      uri,
      { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
      [
        {
          message:
            "Effect error channel mismatch: expected String, got number.",
          range: {
            start: { line: 0, character: 0 },
            end: { line: 0, character: 10 },
          },
        },
      ],
    );
    expect(errActions[0]?.edit?.changes?.[uri]?.[0]?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 0, character: errSource.trimEnd().length },
    });

    const importSource =
      'import { a } from "./mod"\r\nimport { b } from "./other"\r\nx = b\r\n';
    const importActions = findRemoveUnusedImportsCodeActions(
      importSource,
      uri,
      { start: { line: 0, character: 0 }, end: { line: 0, character: 6 } },
    );
    expect(importActions[0]?.edit?.changes?.[uri]?.[0]?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 1, character: 0 },
    });

    const hoverSource = "first = 1\r\nsecond = first\r\n";
    expect(
      findHover(hoverSource, uri, { line: 1, character: 10 }),
    ).not.toBeNull();

    const hintsSource = "add = (x: Number, y: Number) => x + y\r\n";
    const hints = findInlayHints(hintsSource, uri);
    expect(hints[0]?.position).toEqual({ line: 0, character: 28 });

    expect(
      formatSelection("a=1\r\nb=2\r\n", "a = 1\nb = 2\n", uri, {
        start: { line: 0, character: 3 },
        end: { line: 0, character: 4 },
      }),
    ).toBeNull();

    const server = new FunkScriptLspServer();
    server.onDidOpenHandler({
      textDocument: {
        uri,
        languageId: "funkscript",
        version: 1,
        text: "first=1\r\nsecond=2\r\n",
      },
    });
    const edits = server.onFormattingHandler({
      textDocument: { uri },
      options: { tabSize: 2, insertSpaces: true },
    });
    expect(edits?.[0]?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 2, character: 0 },
    });
  });
});
