import { stripVTControlCharacters } from "node:util";
import type { TypeCheckDiagnostic } from "../check.js";

const LOCATION_SUFFIX_RE = /\s+at line \d+, col \d+$/;

export function stripAnsi(text: string): string {
  return stripVTControlCharacters(text);
}

export function stripLocationSuffix(message: string): string {
  return message.replace(LOCATION_SUFFIX_RE, "");
}

export function splitLines(source?: string): string[] | undefined {
  if (source === undefined) return undefined;
  return source.replace(/\r\n/g, "\n").split("\n");
}

export function getLine(
  lines: string[] | undefined,
  lineNumber: number,
): string | undefined {
  if (!lines || lineNumber < 1 || lineNumber > lines.length) return undefined;
  return lines[lineNumber - 1];
}

/** Visit unquoted code, skipping comments and escaped characters. */
function scanCode(
  text: string,
  start: number,
  visit: (ch: string, index: number) => boolean | void,
): boolean {
  let quote: string | undefined;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === undefined) continue;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = undefined;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (text.startsWith("//", i)) {
      while (
        i + 1 < text.length &&
        text[i + 1] !== "\n" &&
        text[i + 1] !== "\r"
      )
        i++;
    } else if (text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2);
      if (end === -1) return false;
      i = end + 1;
    } else if (visit(ch, i) === false) return false;
  }
  return !quote;
}

export function findBalancedEnd(
  text: string,
  openIndex: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  let end = -1;
  scanCode(text, openIndex, (ch, i) => {
    if (ch === openChar) depth++;
    else if (
      ch === closeChar &&
      !(ch === ">" && text[i - 1] === "=") &&
      --depth === 0
    ) {
      end = i;
      return false;
    }
  });
  return end;
}

const closing = new Map([
  ["(", ")"],
  ["{", "}"],
  ["[", "]"],
]);

export function hasBalancedDelimiters(text: string): boolean {
  const stack: string[] = [];
  const complete = scanCode(text, 0, (ch) => {
    const close = closing.get(ch);
    if (close) stack.push(close);
    else if (")}]".includes(ch) && stack.pop() !== ch) return false;
  });
  return complete && stack.length === 0;
}

export function splitTopLevel(text: string, delimiter: string): string[] {
  const parts: string[] = [];
  const stack: string[] = [];
  let start = 0;
  scanCode(text, 0, (ch, i) => {
    const close = ch === "<" ? ">" : closing.get(ch);
    if (close) stack.push(close);
    else if (ch === stack.at(-1) && !(ch === ">" && text[i - 1] === "="))
      stack.pop();
    else if (ch === delimiter && stack.length === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  });
  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function diagnosticFields(diagnostic: TypeCheckDiagnostic) {
  return {
    file: diagnostic.file,
    line: diagnostic.line,
    column: diagnostic.column,
    endLine: diagnostic.endLine,
    endColumn: diagnostic.endColumn,
    severity: diagnostic.category,
    code: diagnostic.diagnosticCode ?? diagnostic.code,
    message: stripLocationSuffix(diagnostic.message),
    explanation: diagnostic.explanation,
    help: diagnostic.suggestedAction,
  };
}
