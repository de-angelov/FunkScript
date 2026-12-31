import {
  FoldingRangeKind,
  type FoldingRange,
} from "vscode-languageserver/node";
import { walkAst } from "../ast/walk.js";
import type { ImportDeclaration, NodeBase, Span } from "../ast/types.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";

function hasSpan(node: unknown): node is NodeBase {
  const span = (node as { span?: Partial<Span> } | null)?.span;
  return Boolean(span?.start && span.end);
}

/**
 * Convert a 1-indexed AST span into an LSP folding range. A span that ends at
 * the start of a line (common for indentation-based declarations) belongs to
 * the previous line, so keep the fold from swallowing the following blank line.
 */
function toFoldingRange(
  span: Span,
  source: string,
  kind?: FoldingRange["kind"],
  trimIndentedEnd = false,
) {
  const startLine = Math.max(0, span.start.line - 1);
  let endLine = Math.max(
    startLine,
    span.end.line - 1 - (span.end.column === 1 ? 1 : 0),
  );
  const lines = source.split(/\r?\n/);
  const indent = (line: string) => line.match(/^[ \t]*/)?.[0].length ?? 0;
  const startIndent = indent(lines[startLine] ?? "");
  while (endLine > startLine) {
    const line = lines[endLine] ?? "";
    if (line.trim() === "") {
      endLine--;
      continue;
    }
    // Indentation blocks have no closing delimiter. Parser spans can end on
    // the first token after the dedent; do not fold that outer statement in.
    if (trimIndentedEnd && indent(line) < startIndent) {
      endLine--;
      continue;
    }
    break;
  }
  if (endLine <= startLine) return undefined;
  return kind ? { startLine, endLine, kind } : { startLine, endLine };
}

function importGroups(body: readonly unknown[]): ImportDeclaration[][] {
  const groups: ImportDeclaration[][] = [];
  let current: ImportDeclaration[] = [];
  for (const item of body) {
    if ((item as { kind?: string })?.kind !== "ImportDeclaration") {
      if (current.length) groups.push(current);
      current = [];
      continue;
    }
    current.push(item as ImportDeclaration);
  }
  if (current.length) groups.push(current);
  return groups;
}

export function findFoldingRanges(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): FoldingRange[] {
  const parsed = getParsedDocument(source, uri, cache);
  const ast = parsed.ast;
  if (!ast) return [];

  const ranges: FoldingRange[] = [];
  const seen = new Set<string>();
  const add = (range: FoldingRange | undefined) => {
    if (!range) return;
    const key = `${range.startLine}:${range.endLine}:${range.kind ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    ranges.push(range);
  };

  // A run of adjacent imports is more useful folded as one block than as a
  // collection of single-line declarations. Multi-line imports fold too.
  for (const group of importGroups(ast.body)) {
    const first = group[0];
    const last = group[group.length - 1];
    if (group.length > 1 && first && last) {
      add(
        toFoldingRange(
          { start: first.span.start, end: last.span.end },
          source,
          FoldingRangeKind.Imports,
        ),
      );
    }
    for (const declaration of group) {
      add(toFoldingRange(declaration.span, source, FoldingRangeKind.Imports));
    }
  }

  walkAst(ast, (node) => {
    if (!hasSpan(node)) return;
    switch (node.kind) {
      case "BlockStatement":
        add(toFoldingRange(node.span, source, FoldingRangeKind.Region, true));
        break;
      case "MatchArm":
      case "SchemaDeclaration":
      case "ErrorDeclaration":
      case "ServiceDeclaration":
      case "EffectBlockExpression":
      case "ParBlockExpression":
      case "SchemaExpression":
        add(toFoldingRange(node.span, source, FoldingRangeKind.Region));
        break;
      default:
        break;
    }
  });

  return ranges.sort(
    (a, b) => a.startLine - b.startLine || b.endLine - a.endLine,
  );
}
