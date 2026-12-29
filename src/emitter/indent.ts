import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";

// Reuse the native parser across the many continuation fragments emitted by a
// compilation. The API unrefs its child and cleans it up when this process exits.
let parser: API | undefined;

/** Parse once per fragment and release the native source before editing text. */
function protectedOffsets(code: string): (offset: number) => boolean {
  const prefix = "function __indent() {\n";
  parser ??= new API();
  const retained = parser.createSourceFile("indent.tsx", `${prefix}${code}\n}`);
  const source = retained.sourceFile;
  const protectedRanges: Array<[number, number]> = [];
  const visit = (node: ts.Node): void => {
    if (
      node.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
      node.kind === ts.SyntaxKind.StringLiteral ||
      node.kind === ts.SyntaxKind.TemplateHead ||
      node.kind === ts.SyntaxKind.TemplateMiddle ||
      node.kind === ts.SyntaxKind.TemplateTail ||
      node.kind === ts.SyntaxKind.JsxText ||
      node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces
    ) {
      protectedRanges.push([
        node.getStart(source) - prefix.length,
        node.end - prefix.length,
      ]);
      return;
    }
    for (const child of node.getChildren(source)) visit(child);
  };
  try {
    visit(source);
    return (offset) =>
      protectedRanges.some(([start, end]) => offset >= start && offset < end);
  } finally {
    retained.dispose();
  }
}

/** Indent continuation lines without changing the contents of template literals. */
export function indentContinuation(code: string, spaces: number): string {
  if (!code.includes("\n")) return code;
  const isProtected = protectedOffsets(code);
  return code.replace(/\n/g, (newline, offset: number) =>
    isProtected(offset) ? newline : newline + " ".repeat(spaces),
  );
}

/** Remove up to `spaces` leading spaces from continuation lines outside literals. */
export function dedentContinuation(code: string, spaces: number): string {
  if (!code.includes("\n")) return code;
  const isProtected = protectedOffsets(code);
  return code.replace(/\n( {1,})/g, (match, indent: string, offset: number) => {
    if (isProtected(offset)) return match;
    return `\n${indent.slice(Math.min(spaces, indent.length))}`;
  });
}
