import { collectMatchScopes } from "./match-scope.js";
import { missingVariants } from "./match-coverage.js";
import {
  type CodeAction,
  CodeActionKind,
  type Range,
} from "vscode-languageserver/node";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";
import {
  createTextDocument,
  lineLengthAt,
  lineTextAt,
} from "./text-document.js";

export function findFillMatchArmsCodeActions(
  source: string,
  uri: string,
  range: Range,
  cache?: ParsedDocumentCache,
): CodeAction[] {
  if (!source || !source.includes("match")) return [];

  const program = getParsedDocument(source, uri, cache).ast;
  if (!program) return [];

  const scopes = collectMatchScopes(program);
  const doc = createTextDocument(source, uri);
  const actions: CodeAction[] = [];

  for (const matchExpr of scopes.matchExprs) {
    const mStartLine = matchExpr.span.start.line - 1;
    const mEndLine = matchExpr.span.end.line - 1;

    // Check if requested range overlaps with this match expression
    if (range.start.line > mEndLine || range.end.line < mStartLine) {
      continue;
    }

    const missing = missingVariants(matchExpr, scopes);
    if (!missing.length) continue;

    // Calculate arm indentation
    const matchLine = lineTextAt(doc, mStartLine) ?? "";
    const matchIndent = matchLine.match(/^\s*/)?.[0] || "";
    let armIndent = matchIndent + "  ";

    const firstArm = matchExpr.arms[0];
    if (firstArm) {
      const firstArmLine = lineTextAt(doc, firstArm.span.start.line - 1) ?? "";
      const existingArmIndent = firstArmLine.match(/^\s*/)?.[0];
      if (existingArmIndent) armIndent = existingArmIndent;
    }

    const newArmsText = missing
      .map((v) => {
        const fieldsStr = v.fields.length > 0 ? `(${v.fields.join(", ")})` : "";
        return `${armIndent}| ${v.name}${fieldsStr} => ???`;
      })
      .join("\n");

    const lastArm = matchExpr.arms[matchExpr.arms.length - 1];
    const endLine =
      (lastArm ? lastArm.span.end.line : matchExpr.span.start.line) - 1;
    const endCol = lineLengthAt(doc, endLine) ?? 0;
    actions.push({
      title: `Fill missing match arms (${missing.map((v) => v.name).join(", ")})`,
      kind: CodeActionKind.QuickFix,
      isPreferred: true,
      edit: {
        changes: {
          [uri]: [
            {
              range: {
                start: { line: endLine, character: endCol },
                end: { line: endLine, character: endCol },
              },
              newText: "\n" + newArmsText,
            },
          ],
        },
      },
    });
  }

  return actions;
}
