import type {
  Position,
  Range,
  TextDocumentItem,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";

export { TextDocument } from "vscode-languageserver-textdocument";

/** Create a TextDocument wrapper for line, offset, and range calculations. */
export function createTextDocument(
  text: string,
  uri = "inmemory://document",
  languageId = "funkscript",
  version = 0,
): TextDocument {
  return TextDocument.create(uri, languageId, version, text);
}

/** Wrap an LSP TextDocumentItem in a TextDocument helper. */
export function toTextDocument(doc: TextDocumentItem): TextDocument {
  return TextDocument.create(doc.uri, doc.languageId, doc.version, doc.text);
}

/** Return the LSP Range covering the entire document. */
export function fullDocumentRange(docOrText: TextDocument | string): Range {
  const doc =
    typeof docOrText === "string" ? createTextDocument(docOrText) : docOrText;
  return {
    start: { line: 0, character: 0 },
    end: doc.positionAt(doc.getText().length),
  };
}

/** Return the Range of a 0-based line without trailing newline characters, or undefined if out of bounds. */
export function lineRangeAt(
  doc: TextDocument,
  line: number,
): Range | undefined {
  if (!Number.isInteger(line) || line < 0 || line >= doc.lineCount) {
    return undefined;
  }
  return doc.getLineRange(line);
}

/** Return the text of a 0-based line without trailing newline characters, or undefined if out of bounds. */
export function lineTextAt(
  doc: TextDocument,
  line: number,
): string | undefined {
  const range = lineRangeAt(doc, line);
  return range ? doc.getText(range) : undefined;
}

/** Return the character length of a 0-based line (excluding line endings), or undefined if out of bounds. */
export function lineLengthAt(
  doc: TextDocument,
  line: number,
): number | undefined {
  return lineRangeAt(doc, line)?.end.character;
}

/** Convert an integer in-bounds Position to a 0-based offset, returning null if out of bounds. */
export function strictOffsetAt(
  doc: TextDocument,
  position: Position,
): number | null {
  if (
    !Number.isInteger(position.line) ||
    !Number.isInteger(position.character) ||
    position.character < 0
  ) {
    return null;
  }
  const lineLength = lineLengthAt(doc, position.line);
  if (lineLength === undefined || position.character > lineLength) {
    return null;
  }
  return doc.offsetAt(position);
}
