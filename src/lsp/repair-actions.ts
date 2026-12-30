import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  CodeActionKind,
  type CodeAction,
  type Diagnostic,
  type TextDocumentItem,
  type TextEdit,
} from "vscode-languageserver/node";
import {
  attachRepairHints,
  type SuggestedEdit,
} from "../compiler/diagnostics-json.js";
import { primitiveTypeSpelling } from "../parser/errors.js";
import { lineLengthAt, toTextDocument } from "./text-document.js";

function sameEdits(value: unknown, edits: SuggestedEdit[]): boolean {
  if (!Array.isArray(value) || value.length !== edits.length) return false;
  return value.every((item: unknown, index: number) => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    const edit = edits[index];
    if (!edit) return false;
    return (
      candidate.file === edit.file &&
      candidate.startLine === edit.startLine &&
      candidate.startColumn === edit.startColumn &&
      candidate.endLine === edit.endLine &&
      candidate.endColumn === edit.endColumn &&
      candidate.replacement === edit.replacement
    );
  });
}

/** Offer deterministic local repairs only for diagnostics from this document version. */
export function findDiagnosticRepairActions(
  doc: TextDocumentItem,
  diagnostics: readonly Diagnostic[],
): CodeAction[] {
  if (!doc.uri.startsWith("file:")) return [];
  let file: string;
  try {
    file = fileURLToPath(doc.uri);
  } catch {
    return [];
  }
  const textDoc = toTextDocument(doc);
  const actions: CodeAction[] = [];
  for (const diagnostic of diagnostics) {
    const data: unknown = diagnostic.data;
    if (!data || typeof data !== "object") continue;
    const metadata = data as {
      documentVersion?: unknown;
      diagnosticCode?: unknown;
      repairHints?: unknown;
    };
    if (
      metadata.documentVersion !== doc.version ||
      !Array.isArray(metadata.repairHints)
    )
      continue;
    const start = diagnostic.range.start;
    const base = {
      file,
      line: start.line + 1,
      column: start.character + 1,
      message:
        typeof diagnostic.message === "string"
          ? diagnostic.message
          : diagnostic.message.value,
      code:
        typeof metadata.diagnosticCode === "string" ||
        typeof metadata.diagnosticCode === "number"
          ? metadata.diagnosticCode
          : diagnostic.code,
      severity: diagnostic.severity === 2 ? "warning" : "error",
    };
    const candidates = attachRepairHints(base, doc.text).repairHints;
    const emittedKinds = new Set<string>();
    for (const hint of candidates) {
      const reported: unknown = (metadata.repairHints as unknown[]).find(
        (item: unknown) =>
          !!item &&
          typeof item === "object" &&
          "kind" in item &&
          item.kind === hint.kind &&
          "edits" in item &&
          sameEdits(item.edits, hint.edits),
      );
      if (
        !reported ||
        emittedKinds.has(hint.kind) ||
        (hint.kind !== "replace-banned-syntax" &&
          hint.kind !== "capitalize-primitive-type") ||
        hint.edits.length !== 1
      )
        continue;
      const edits: TextEdit[] = [];
      let valid = true;
      for (const edit of hint.edits) {
        const startLine = edit.startLine - 1;
        const endLine = edit.endLine - 1;
        const startChar = edit.startColumn - 1;
        const endChar = edit.endColumn - 1;
        const startLineLen = lineLengthAt(textDoc, startLine);
        const endLineLen = lineLengthAt(textDoc, endLine);
        if (
          resolve(edit.file) !== resolve(file) ||
          !Number.isInteger(startLine) ||
          !Number.isInteger(endLine) ||
          !Number.isInteger(startChar) ||
          !Number.isInteger(endChar) ||
          startLine < 0 ||
          endLine < startLine ||
          startLineLen === undefined ||
          endLineLen === undefined ||
          startChar < 0 ||
          endChar < 0 ||
          startChar > startLineLen ||
          endChar > endLineLen ||
          (startLine === endLine && endChar < startChar)
        ) {
          valid = false;
          break;
        }
        const original =
          startLine === endLine
            ? textDoc.getText({
                start: { line: startLine, character: startChar },
                end: { line: endLine, character: endChar },
              })
            : "";
        if (
          !(
            hint.kind === "capitalize-primitive-type" &&
            primitiveTypeSpelling(original)?.replacement === edit.replacement
          ) &&
          !(
            hint.kind === "replace-banned-syntax" &&
            /^(let|const)\s+$/u.test(original) &&
            edit.replacement === ""
          ) &&
          !(
            hint.kind === "replace-banned-syntax" &&
            ((original === "===" && edit.replacement === "@=") ||
              (original === "!==" && edit.replacement === "@!"))
          ) &&
          !(original === "&&" && edit.replacement === "and") &&
          !(original === "||" && edit.replacement === "or") &&
          !(
            original === "!" &&
            (edit.replacement === "not" || edit.replacement === "not ")
          )
        ) {
          valid = false;
          break;
        }
        edits.push({
          range: {
            start: { line: startLine, character: startChar },
            end: { line: endLine, character: endChar },
          },
          newText: edit.replacement,
        });
      }
      if (!valid) continue;
      emittedKinds.add(hint.kind);
      actions.push({
        title:
          hint.edits.length === 1 && hint.edits[0]
            ? hint.edits[0].description
            : hint.description,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        edit: {
          documentChanges: [
            { textDocument: { uri: doc.uri, version: doc.version }, edits },
          ],
        },
      });
    }
  }
  return actions;
}
