import type {
  Position,
  Range,
  SelectionRange,
} from "vscode-languageserver/node";
import { walkAst } from "../ast/walk.js";
import type { Span } from "../ast/types.js";
import { isPositionInSpan, spanToRange } from "./definition.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";

type Candidate = {
  range: Range;
  start: number;
  end: number;
};

function toCandidate(node: unknown): Candidate | undefined {
  const span = (node as { span?: Partial<Span> } | null)?.span;
  if (!span?.start || !span.end) return undefined;
  const start = span.start.offset;
  const end = span.end.offset;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return undefined;
  return { range: spanToRange(span as Span), start, end };
}

function rangeContains(outer: Range, inner: Range): boolean {
  if (inner.start.line < outer.start.line) return false;
  if (
    inner.start.line === outer.start.line &&
    inner.start.character < outer.start.character
  )
    return false;
  if (inner.end.line > outer.end.line) return false;
  if (
    inner.end.line === outer.end.line &&
    inner.end.character > outer.end.character
  )
    return false;
  return true;
}

function buildChain(candidates: Candidate[]): SelectionRange | undefined {
  const ordered = [...candidates].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) || a.start - b.start || b.end - a.end,
  );
  let chain: SelectionRange | undefined;
  for (const candidate of ordered) {
    if (chain && !rangeContains(chain.range, candidate.range)) continue;
    chain = { range: candidate.range, ...(chain ? { parent: chain } : {}) };
  }
  return chain;
}

type PositionedCursor = { index: number; line: number; character: number };

function compareCursor(
  cursor: PositionedCursor,
  line: number,
  character: number,
): number {
  return cursor.line - line || cursor.character - character;
}

function firstCursorAtOrAfter(
  cursors: PositionedCursor[],
  line: number,
  character: number,
): number {
  let low = 0;
  let high = cursors.length;
  while (low < high) {
    const middle = low + ((high - low) >>> 1);
    const midCursor = cursors[middle];
    if (midCursor && compareCursor(midCursor, line, character) < 0)
      low = middle + 1;
    else high = middle;
  }
  return low;
}

function candidatesForPositions(
  ast: NonNullable<ReturnType<typeof getParsedDocument>["ast"]>,
  positions: readonly Position[],
): Candidate[][] {
  const cursors = positions
    .map((position, index) => ({
      index,
      line: position.line + 1,
      character: position.character + 1,
    }))
    .sort(
      (left, right) =>
        compareCursor(left, right.line, right.character) ||
        left.index - right.index,
    );
  const candidates = positions.map(() => [] as Candidate[]);
  walkAst(ast, (node) => {
    const span = (node as { span?: Span }).span;
    if (!span) return;
    const first = firstCursorAtOrAfter(
      cursors,
      span.start.line,
      span.start.column,
    );
    const afterLast = firstCursorAtOrAfter(
      cursors,
      span.end.line,
      span.end.column + 1,
    );
    if (first === afterLast) return false;
    const candidate = toCandidate(node);
    if (candidate)
      for (let cursor = first; cursor < afterLast; cursor++) {
        const entry = cursors[cursor];
        if (entry) candidates[entry.index]?.push(candidate);
      }
  });
  return candidates;
}

const layoutTokenTypes = new Set(["INDENT", "DEDENT", "NEWLINE", "EOF"]);

/**
 * Always return a chain so callers can respond with one selection range per
 * requested position, even when the cursor sits in whitespace or past EOF.
 */
function fallbackSelection(
  position: Position,
  tokens: ReturnType<typeof getParsedDocument>["tokens"],
  lines: string[],
  documentRange: Range,
): SelectionRange {
  const token = tokens?.find(
    (item) =>
      !layoutTokenTypes.has(item.type) &&
      isPositionInSpan(position.line + 1, position.character + 1, item.span),
  );
  const lineLength = lines[position.line]?.length ?? 0;
  const lineRange: Range = {
    start: { line: position.line, character: 0 },
    end: { line: position.line, character: lineLength },
  };
  let chain: SelectionRange = { range: documentRange };
  if (lineRange.start.character !== lineRange.end.character)
    chain = { range: lineRange, parent: chain };
  if (token)
    chain = {
      range: spanToRange(token.span),
      parent: chain,
    };
  return chain;
}

export function findSelectionRanges(
  source: string,
  uri: string,
  positions: readonly Position[],
  cache?: ParsedDocumentCache,
): SelectionRange[] {
  const parsed = getParsedDocument(source, uri, cache);
  const results: SelectionRange[] = [];
  // Compute line data once per request instead of once per position.
  const lines = source.split(/\r?\n/);
  const documentRange: Range = {
    start: { line: 0, character: 0 },
    end: {
      line: Math.max(0, lines.length - 1),
      character: lines.at(-1)?.length ?? 0,
    },
  };
  const candidatesByPosition = parsed.ast
    ? positions.length > 1
      ? candidatesForPositions(parsed.ast, positions)
      : positions.map((position) => {
          const candidates: Candidate[] = [];
          walkAst(parsed.ast, (node) => {
            const span = (node as { span?: Span }).span;
            if (
              span &&
              !isPositionInSpan(position.line + 1, position.character + 1, span)
            )
              return false;
            const candidate = toCandidate(node);
            if (candidate) candidates.push(candidate);
          });
          return candidates;
        })
    : positions.map(() => [] as Candidate[]);
  for (let index = 0; index < positions.length; index++) {
    const position = positions[index];
    if (!position) continue;
    if (!parsed.ast) {
      results.push(
        fallbackSelection(position, parsed.tokens, lines, documentRange),
      );
      continue;
    }
    const candidates = candidatesByPosition[index] ?? [];
    // Nested nodes can share a span (for example a wrapper and its child).
    // Deduplicate before building the ancestor chain.
    const unique = new Map<string, Candidate>();
    for (const candidate of candidates) {
      const key = `${candidate.start}:${candidate.end}`;
      if (!unique.has(key)) unique.set(key, candidate);
    }
    const chain = buildChain([...unique.values()]);
    // Keep the response aligned with `positions`; a cursor outside the AST
    // (whitespace, comments, EOF) still gets a line/document chain.
    results.push(
      chain ?? fallbackSelection(position, parsed.tokens, lines, documentRange),
    );
  }
  return results;
}
