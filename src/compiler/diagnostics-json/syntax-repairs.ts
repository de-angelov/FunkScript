import { BANNED_KEYWORDS, BANNED_SYMBOLS } from "../../lexer/tokens.js";
import { primitiveTypeSpelling } from "../../parser/errors.js";
import type {
  DiagnosticInput,
  DiagnosticRepairHint,
  SuggestedEdit,
} from "./types.js";
import { getLine } from "./common.js";

const BANNED_KEYWORD_MESSAGES = new Set(Object.values(BANNED_KEYWORDS));
const BANNED_SYMBOL_MESSAGES = new Set(Object.values(BANNED_SYMBOLS));

export function buildPrimitiveTypeHints(
  diagnostic: DiagnosticInput,
  message: string,
  lines: string[] | undefined,
): DiagnosticRepairHint[] {
  const line = getLine(lines, diagnostic.line);
  const name = line
    ?.slice(diagnostic.column - 1)
    .match(/^\p{ID_Continue}+/u)?.[0];
  if (!name) return [];
  const spelling = primitiveTypeSpelling(name);
  if (!spelling || spelling.message !== message) return [];
  const description = `Replace '${name}' with '${spelling.replacement}'`;
  return [
    {
      kind: "capitalize-primitive-type",
      description,
      edits: [
        {
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + name.length,
          replacement: spelling.replacement!,
          description,
        },
      ],
    },
  ];
}

export function buildBannedSyntaxHints(
  diagnostic: DiagnosticInput,
  coreMsg: string,
  lines: string[] | undefined,
): DiagnosticRepairHint[] {
  const lineText = getLine(lines, diagnostic.line);
  const startIdx = Math.max(0, diagnostic.column - 1);
  const rest = lineText ? lineText.slice(startIdx) : "";
  const edits: SuggestedEdit[] = [];

  if (lineText) {
    if (coreMsg === BANNED_KEYWORDS.let || coreMsg === BANNED_KEYWORDS.const) {
      const m = /^(let|const)\s+/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + m[0].length,
          replacement: "",
          description: `Remove '${m[1]}' (FunkScript bindings are immutable by default)`,
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.var) {
      const m = /^var\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 3,
          replacement: "mut",
          description: "Replace 'var' with 'mut'",
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.return) {
      const m = /^return\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 6,
          replacement: "=>",
          description: "Replace 'return' with '=>'",
        });
      }
    } else if (coreMsg === BANNED_KEYWORDS.type) {
      const m = /^type\b/.exec(rest);
      if (m) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: diagnostic.column,
          endLine: diagnostic.line,
          endColumn: diagnostic.column + 4,
          replacement: "schema",
          description: "Replace 'type' with 'schema'",
        });
      }
    } else if (coreMsg === BANNED_SYMBOLS["&&"] && rest.startsWith("&&")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "and",
        description: "Replace '&&' with 'and'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["||"] && rest.startsWith("||")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "or",
        description: "Replace '||' with 'or'",
      });
    } else if (
      coreMsg === BANNED_SYMBOLS["!"] &&
      rest.startsWith("!") &&
      !rest.startsWith("!=")
    ) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: rest.startsWith("! ") ? "not" : "not ",
        description: "Replace '!' with 'not'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["==="] && rest.startsWith("===")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 3,
        replacement: "@=",
        description: "Replace '===' with '@='",
      });
    } else if (coreMsg === BANNED_SYMBOLS["!=="] && rest.startsWith("!==")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 3,
        replacement: "@!",
        description: "Replace '!==' with '@!'",
      });
    } else if (coreMsg === BANNED_SYMBOLS["=="] && rest.startsWith("==")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "#=",
        description: "Replace '==' with '#=' (value equality)",
      });
    } else if (coreMsg === BANNED_SYMBOLS["!="] && rest.startsWith("!=")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 2,
        replacement: "#!",
        description: "Replace '!=' with '#!' (value inequality)",
      });
    } else if (coreMsg === BANNED_SYMBOLS[";"] && rest.startsWith(";")) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: "",
        description: "Remove semicolon (FunkScript uses newlines)",
      });
    } else if (
      coreMsg.startsWith("Tabs are not allowed") &&
      rest.startsWith("\t")
    ) {
      edits.push({
        file: diagnostic.file,
        startLine: diagnostic.line,
        startColumn: diagnostic.column,
        endLine: diagnostic.line,
        endColumn: diagnostic.column + 1,
        replacement: "  ",
        description: "Replace tab with 2 spaces",
      });
    } else if (coreMsg.startsWith("Reference identity operator '@='")) {
      const opIdx =
        lineText.indexOf("@=", startIdx) !== -1
          ? lineText.indexOf("@=", startIdx)
          : lineText.indexOf("@=");
      if (opIdx !== -1) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: opIdx + 1,
          endLine: diagnostic.line,
          endColumn: opIdx + 3,
          replacement: "#=",
          description: "Replace '@=' with '#=' for value equality",
        });
      }
    } else if (coreMsg.startsWith("Reference identity operator '@!'")) {
      const opIdx =
        lineText.indexOf("@!", startIdx) !== -1
          ? lineText.indexOf("@!", startIdx)
          : lineText.indexOf("@!");
      if (opIdx !== -1) {
        edits.push({
          file: diagnostic.file,
          startLine: diagnostic.line,
          startColumn: opIdx + 1,
          endLine: diagnostic.line,
          endColumn: opIdx + 3,
          replacement: "#!",
          description: "Replace '@!' with '#!' for value inequality",
        });
      }
    }
  }

  return [
    {
      kind: "replace-banned-syntax",
      description: coreMsg,
      edits,
    },
  ];
}

export function isBannedSyntaxMessage(coreMsg: string): boolean {
  return (
    BANNED_KEYWORD_MESSAGES.has(coreMsg) ||
    BANNED_SYMBOL_MESSAGES.has(coreMsg) ||
    coreMsg.startsWith("Tabs are not allowed for indentation") ||
    coreMsg.startsWith("Reference identity operator '") ||
    coreMsg.includes("is only available for numbers; this operand has type") ||
    coreMsg.startsWith("Early return 'when (...) =>' is rejected") ||
    coreMsg.startsWith(
      "Early returns ('when (...) =>') are disabled by default",
    )
  );
}
