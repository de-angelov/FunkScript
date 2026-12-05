import {
  DocumentHighlightKind,
  type DocumentHighlight,
} from "vscode-languageserver/node";
import { references } from "./navigation.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

type Doc = { uri: string; text: string };

/**
 * Document highlights are references restricted to the requesting document.
 * Using the same identity resolution as rename/references keeps shadowed
 * locals separate while still including every occurrence of the symbol.
 */
export function findDocumentHighlights(
  source: string,
  uri: string,
  position: { line: number; character: number },
  docs: Doc[] = [],
  cache?: ParsedDocumentCache,
): DocumentHighlight[] {
  return references(source, uri, position, docs, true, cache)
    .filter((location) => location.uri === uri)
    .map((location) => ({
      range: location.range,
      kind: DocumentHighlightKind.Text,
    }));
}
