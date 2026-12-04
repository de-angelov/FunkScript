import {
  type CodeAction,
  CodeActionKind,
  type Diagnostic,
  type Range,
} from "vscode-languageserver/node";
import { createTextDocument, lineRangeAt } from "./text-document.js";

export function findErrorChannelCodeActions(
  source: string,
  uri: string,
  range: Range,
  diagnostics: Diagnostic[] = [],
): CodeAction[] {
  const actions: CodeAction[] = [];
  const doc = createTextDocument(source, uri);
  for (const diagnostic of diagnostics) {
    const message =
      typeof diagnostic.message === "string" ? diagnostic.message : "";
    const match = message.match(
      /Effect error channel mismatch: expected (.+), got (.+)\./,
    );
    if (!match) continue;
    const expected = match[1].trim();
    const actual = match[2].trim();
    const diagRange = diagnostic.range ?? range;
    const lineIndex = diagRange.start.line;
    const lineRange = lineRangeAt(doc, lineIndex);
    const line = lineRange ? doc.getText(lineRange) : undefined;
    if (!line || !lineRange) continue;

    const patterns = [
      new RegExp(
        `(Effect(?:\\.Effect)?<[^,]*,\\s*)${escapeRegExp(expected)}(\\s*,[^>]*>)`,
      ),
    ];
    let newLine: string | null = null;
    for (const pattern of patterns) {
      if (pattern.test(line)) {
        newLine = line.replace(pattern, `$1${actual}$2`);
        break;
      }
    }
    if (!newLine || newLine === line) continue;

    actions.push({
      title: `Widen declared error type to ${actual}`,
      kind: CodeActionKind.QuickFix,
      diagnostics: [diagnostic],
      isPreferred: true,
      edit: {
        changes: { [uri]: [{ range: lineRange, newText: newLine }] },
      },
    });
  }
  return actions;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
