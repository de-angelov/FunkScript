import type {
  Location,
  LocationLink,
  Position,
  Range,
} from "vscode-languageserver/node";
import type { Span } from "../ast/types.js";
import { DefinitionFinder } from "./definition-visitor.js";
export {
  DefinitionFinder,
  type DefinitionMatch,
  isPositionInSpan,
} from "./definition-visitor.js";
export { Scope, type SymbolDefinition } from "./definition-scope.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";

export function spanToRange(span: Span): Range {
  return {
    start: {
      line: Math.max(0, span.start.line - 1),
      character: Math.max(0, span.start.column - 1),
    },
    end: {
      line: Math.max(0, span.end.line - 1),
      character: Math.max(0, span.end.column - 1),
    },
  };
}

export function findDefinition(
  source: string,
  uri: string,
  position: Position,
  linkSupport: boolean = false,
  cache?: ParsedDocumentCache,
): Location | LocationLink[] | null {
  if (source.trim().length === 0) {
    return null;
  }

  const program = getParsedDocument(source, uri, cache).ast;
  if (!program) return null;

  const posLine = position.line + 1;
  const posCol = position.character + 1;

  const finder = new DefinitionFinder(posLine, posCol);
  const match = finder.find(program);

  if (!match) {
    return null;
  }

  const targetRange = spanToRange(match.declarationNode.span);
  const targetSelectionRange = spanToRange(match.targetIdentifierNode.span);
  const originSelectionRange = spanToRange(match.originNode.span);

  if (linkSupport) {
    const link: LocationLink = {
      originSelectionRange,
      targetUri: uri,
      targetRange,
      targetSelectionRange,
    };
    return [link];
  }

  const location: Location = {
    uri,
    range: targetRange,
  };
  return location;
}
