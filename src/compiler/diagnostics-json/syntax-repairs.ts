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

type BannedSyntaxRule = {
  matchesMessage: (msg: string) => boolean;
  buildEdit: (
    diagnostic: DiagnosticInput,
    lineText: string,
    startIdx: number,
    rest: string,
  ) => SuggestedEdit | undefined;
};

function lineEdit(
  diagnostic: DiagnosticInput,
  startColumn: number,
  length: number,
  replacement: string,
  description: string,
): SuggestedEdit {
  return {
    file: diagnostic.file,
    startLine: diagnostic.line,
    startColumn,
    endLine: diagnostic.line,
    endColumn: startColumn + length,
    replacement,
    description,
  };
}

function prefixRule(
  matchesMessage: (msg: string) => boolean,
  prefix: string,
  replacement: string,
  description: string,
): BannedSyntaxRule {
  return {
    matchesMessage,
    buildEdit: (diagnostic, _lineText, _startIdx, rest) =>
      rest.startsWith(prefix)
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            prefix.length,
            replacement,
            description,
          )
        : undefined,
  };
}

function operatorSearchRule(
  messagePrefix: string,
  op: string,
  replacement: string,
  description: string,
): BannedSyntaxRule {
  return {
    matchesMessage: (msg) => msg.startsWith(messagePrefix),
    buildEdit: (diagnostic, lineText, startIdx) => {
      const fromCursor = lineText.indexOf(op, startIdx);
      const opIdx = fromCursor !== -1 ? fromCursor : lineText.indexOf(op);
      return opIdx !== -1
        ? lineEdit(diagnostic, opIdx + 1, op.length, replacement, description)
        : undefined;
    },
  };
}

const BANNED_SYNTAX_RULES: readonly BannedSyntaxRule[] = [
  {
    matchesMessage: (msg) =>
      msg === BANNED_KEYWORDS.let || msg === BANNED_KEYWORDS.const,
    buildEdit: (diagnostic, _lineText, _startIdx, rest) => {
      const m = /^(let|const)\s+/.exec(rest);
      return m
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            m[0].length,
            "",
            `Remove '${m[1]}' (FunkScript bindings are immutable by default)`,
          )
        : undefined;
    },
  },
  {
    matchesMessage: (msg) => msg === BANNED_KEYWORDS.var,
    buildEdit: (diagnostic, _lineText, _startIdx, rest) =>
      /^var\b/.test(rest)
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            3,
            "mut",
            "Replace 'var' with 'mut'",
          )
        : undefined,
  },
  {
    matchesMessage: (msg) => msg === BANNED_KEYWORDS.return,
    buildEdit: (diagnostic, _lineText, _startIdx, rest) =>
      /^return\b/.test(rest)
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            6,
            "=>",
            "Replace 'return' with '=>'",
          )
        : undefined,
  },
  {
    matchesMessage: (msg) => msg === BANNED_KEYWORDS.type,
    buildEdit: (diagnostic, _lineText, _startIdx, rest) =>
      /^type\b/.test(rest)
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            4,
            "schema",
            "Replace 'type' with 'schema'",
          )
        : undefined,
  },
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["&&"],
    "&&",
    "and",
    "Replace '&&' with 'and'",
  ),
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["||"],
    "||",
    "or",
    "Replace '||' with 'or'",
  ),
  {
    matchesMessage: (msg) => msg === BANNED_SYMBOLS["!"],
    buildEdit: (diagnostic, _lineText, _startIdx, rest) =>
      rest.startsWith("!") && !rest.startsWith("!=")
        ? lineEdit(
            diagnostic,
            diagnostic.column,
            1,
            rest.startsWith("! ") ? "not" : "not ",
            "Replace '!' with 'not'",
          )
        : undefined,
  },
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["==="],
    "===",
    "@=",
    "Replace '===' with '@='",
  ),
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["!=="],
    "!==",
    "@!",
    "Replace '!==' with '@!'",
  ),
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["=="],
    "==",
    "#=",
    "Replace '==' with '#=' (value equality)",
  ),
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS["!="],
    "!=",
    "#!",
    "Replace '!=' with '#!' (value inequality)",
  ),
  prefixRule(
    (msg) => msg === BANNED_SYMBOLS[";"],
    ";",
    "",
    "Remove semicolon (FunkScript uses newlines)",
  ),
  prefixRule(
    (msg) => msg.startsWith("Tabs are not allowed"),
    "\t",
    "  ",
    "Replace tab with 2 spaces",
  ),
  operatorSearchRule(
    "Reference identity operator '@='",
    "@=",
    "#=",
    "Replace '@=' with '#=' for value equality",
  ),
  operatorSearchRule(
    "Reference identity operator '@!'",
    "@!",
    "#!",
    "Replace '@!' with '#!' for value inequality",
  ),
];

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
    const rule = BANNED_SYNTAX_RULES.find((entry) =>
      entry.matchesMessage(coreMsg),
    );
    const edit = rule?.buildEdit(diagnostic, lineText, startIdx, rest);
    if (edit) edits.push(edit);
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
