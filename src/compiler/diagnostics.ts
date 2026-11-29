import type ts from "typescript";
import { type TraceMap, originalPositionFor } from "@jridgewell/trace-mapping";
import type { DiagnosticLocation, TypeCheckDiagnostic } from "./check.js";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findTokenInLine(
  line: string,
  token: string,
  isIdentifier: boolean,
): { index: number; length: number } | null {
  if (isIdentifier) {
    const regex = new RegExp(`\\b${escapeRegExp(token)}\\b`);
    const match = regex.exec(line);
    if (match) return { index: match.index, length: match[0].length };
    return null;
  }
  const idx = line.indexOf(token);
  if (idx !== -1) return { index: idx, length: token.length };
  return null;
}

export function mapDiagnosticLocation(
  diagnostic: ts.Diagnostic,
  funPath: string,
  funSource: string,
  traceMap: TraceMap,
  tsCode: string,
): DiagnosticLocation {
  if (!diagnostic.file || diagnostic.start === undefined) {
    return { file: funPath, line: 1, column: 1 };
  }

  const { line: tsLine0, character: tsCol0 } =
    diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  const tsLine = tsLine0 + 1;
  const tsCol = tsCol0;

  const orig = originalPositionFor(traceMap, { line: tsLine, column: tsCol });
  const funLines = funSource.split("\n");

  let origLine = orig && orig.line !== null ? orig.line : tsLine;
  let lineText = funLines[origLine - 1] ?? "";

  let origCol =
    orig && orig.column !== null && orig.column > 0 ? orig.column + 1 : 1;
  let spanLen = 1;

  if (diagnostic.length !== undefined && diagnostic.length > 0) {
    const tsSpanText = tsCode
      .slice(diagnostic.start, diagnostic.start + diagnostic.length)
      .trim();
    if (tsSpanText.length > 0) {
      const isExhaustiveError =
        tsSpanText.includes(".exhaustive") ||
        (typeof diagnostic.messageText === "string"
          ? diagnostic.messageText.includes("NonExhaustiveError")
          : diagnostic.messageText
            ? JSON.stringify(diagnostic.messageText).includes(
                "NonExhaustiveError",
              )
            : false);
      spanLen = isExhaustiveError ? 5 : tsSpanText.length;
      const idMatch = tsSpanText.match(/^[A-Za-z0-9_$]+/);
      const isId =
        isExhaustiveError || Boolean(idMatch && idMatch[0] === tsSpanText);
      const searchToken = isExhaustiveError
        ? "match"
        : isId
          ? idMatch![0]
          : tsSpanText;

      // Whole declarations can map to one source position. If an identifier is
      // preserved exactly and occurs equally often on both sides, its occurrence
      // number disambiguates repeated diagnostics within that declaration.
      if (isId && !isExhaustiveError) {
        const pattern = new RegExp(`\\b${escapeRegExp(searchToken)}\\b`, "g");
        const generated = [...tsCode.matchAll(pattern)];
        const original = [...funSource.matchAll(pattern)];
        const ordinal = generated.findIndex(
          (match) => match.index === diagnostic.start,
        );
        if (
          generated.length > 1 &&
          generated.length === original.length &&
          ordinal >= 0
        ) {
          const offset = original[ordinal].index;
          const prefix = funSource.slice(0, offset);
          const line = prefix.split("\n").length;
          const column = offset - prefix.lastIndexOf("\n");
          return {
            file: funPath,
            line,
            column,
            endLine: line,
            endColumn: column + searchToken.length,
          };
        }
      }

      // 1. Try finding on current origLine
      let match = findTokenInLine(lineText, searchToken, isId);

      // 2. If not found on origLine, search lines forward from origLine then backward
      if (!match) {
        for (let i = origLine - 1; i < funLines.length; i++) {
          const m = findTokenInLine(funLines[i], searchToken, isId);
          if (m) {
            origLine = i + 1;
            lineText = funLines[i];
            match = m;
            break;
          }
        }
        if (!match) {
          for (let i = 0; i < origLine - 1; i++) {
            const m = findTokenInLine(funLines[i], searchToken, isId);
            if (m) {
              origLine = i + 1;
              lineText = funLines[i];
              match = m;
              break;
            }
          }
        }
      }

      if (match) {
        origCol = match.index + 1;
        spanLen = match.length;
      }
    }
  }

  if (origCol === 1 && lineText.length > 0) {
    const firstNonSpace = lineText.search(/\S/);
    if (
      firstNonSpace > 0 &&
      (!orig || orig.column === null || orig.column === 0)
    ) {
      origCol = firstNonSpace + 1;
    }
  }

  return {
    file: funPath,
    line: origLine,
    column: origCol,
    endLine: origLine,
    endColumn: origCol + spanLen,
  };
}

export function formatDiagnostics(diagnostics: TypeCheckDiagnostic[]): string {
  if (diagnostics.length === 0) return "";

  const blocks = diagnostics.map((d) => d.formatted);
  const errorCount = diagnostics.filter((d) => d.category === "error").length;
  const warningCount = diagnostics.filter(
    (d) => d.category === "warning",
  ).length;

  const summaryParts: string[] = [];
  if (errorCount > 0) {
    summaryParts.push(`${errorCount} error${errorCount === 1 ? "" : "s"}`);
  }
  if (warningCount > 0) {
    summaryParts.push(
      `${warningCount} warning${warningCount === 1 ? "" : "s"}`,
    );
  }

  const summary =
    summaryParts.length > 0 ? `\nFound ${summaryParts.join(" and ")}.` : "";
  return blocks.join("\n\n") + summary;
}
