import type { TypeCheckDiagnostic } from "../check.js";

const ANSI_ESCAPE_RE = new RegExp(
  `${String.fromCharCode(0x1b)}\\[[0-9;]*m`,
  "g",
);
const LOCATION_SUFFIX_RE = /\s+at line \d+, col \d+$/;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, "");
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

export function findBalancedEnd(
  text: string,
  openIndex: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function splitTopLevel(text: string, delimiter: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\" && i + 1 < text.length) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "<") angle++;
    else if (ch === ">" && text[i - 1] !== "=") angle = Math.max(0, angle - 1);
    else if (ch === "{") brace++;
    else if (ch === "}") brace = Math.max(0, brace - 1);
    else if (ch === "(") paren++;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket = Math.max(0, bracket - 1);
    else if (
      ch === delimiter &&
      angle === 0 &&
      brace === 0 &&
      paren === 0 &&
      bracket === 0
    ) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = text.slice(start).trim();
  if (tail.length > 0) parts.push(tail);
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
