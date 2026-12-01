import { diffChars } from "diff";
import type { Range, TextEdit } from "vscode-languageserver/node";
import { extractComments } from "../formatter/comments.js";
import { validateSyntax } from "./validation.js";

/** Limit full-document formatter changes to the selection, rejecting semantic changes. */
export function formatSelection(
  source: string,
  formatted: string,
  uri: string,
  range: Range,
): TextEdit[] | null {
  const lines = source.split("\n");
  const offset = (position: Range["start"]): number | null => {
    if (
      !Number.isInteger(position.line) ||
      !Number.isInteger(position.character) ||
      position.line < 0 ||
      position.line >= lines.length ||
      position.character < 0 ||
      position.character > lines[position.line].length
    )
      return null;
    let result = position.character;
    for (let i = 0; i < position.line; i++) result += lines[i].length + 1;
    return result;
  };
  if (!range?.start || !range?.end) return null;
  const start = offset(range.start);
  const end = offset(range.end);
  if (start === null || end === null || start > end) return null;
  if (start === end) return [];

  const edits: Array<{ start: number; end: number; text: string }> = [];
  let originalOffset = 0;
  let pending: { start: number; end: number; text: string } | undefined;
  const flush = (): void => {
    if (pending) edits.push(pending);
    pending = undefined;
  };
  const changes = diffChars(source, formatted, { timeout: 150 });
  if (!changes) return null;
  for (const change of changes) {
    if (!change.added && !change.removed) {
      flush();
      originalOffset += change.value.length;
      continue;
    }
    pending ??= { start: originalOffset, end: originalOffset, text: "" };
    if (change.removed) {
      originalOffset += change.value.length;
      pending.end = originalOffset;
    } else {
      pending.text += change.value;
    }
  }
  flush();
  const selected = edits.filter(
    (edit) => edit.start >= start && edit.end <= end && edit.start < end,
  );
  if (!selected.length) return [];
  if (
    selected.some(
      (edit) =>
        /\S/.test(source.slice(edit.start, edit.end)) || /\S/.test(edit.text),
    )
  )
    return null;
  let replacement = "";
  let cursor = start;
  for (const edit of selected) {
    replacement += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  replacement += source.slice(cursor, end);
  const candidate = source.slice(0, start) + replacement + source.slice(end);
  const before = validateSyntax(source, uri);
  const after = validateSyntax(candidate, uri);
  if (
    before.diagnostics.length ||
    after.diagnostics.length ||
    !before.ast ||
    !after.ast
  )
    return null;
  const comments = (text: string) =>
    extractComments(text).map(({ text, line, isTrailing }) => ({
      text,
      line,
      isTrailing,
    }));
  if (JSON.stringify(comments(source)) !== JSON.stringify(comments(candidate)))
    return null;
  const withoutSpans = (_key: string, value: unknown): unknown =>
    _key === "span" ? undefined : value;
  if (
    JSON.stringify(before.ast, withoutSpans) !==
    JSON.stringify(after.ast, withoutSpans)
  )
    return null;
  return [{ range, newText: replacement }];
}
