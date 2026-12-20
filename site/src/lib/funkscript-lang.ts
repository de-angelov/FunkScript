import { StreamLanguage } from "@codemirror/language";

const KEYWORDS = new Set([
  "import",
  "export",
  "from",
  "as",
  "schema",
  "error",
  "service",
  "effect",
  "par",
  "match",
  "when",
  "if",
  "else",
  "for",
  "in",
  "do",
  "try",
  "catch",
  "finally",
  "return",
  "throw",
  "type",
  "ts",
  "and",
  "or",
  "not",
  "is",
  "with",
]);

const ATOMS = new Set([
  "true",
  "false",
  "null",
  "undefined",
  "none",
  "some",
  "ok",
  "fail",
]);

interface FunkState {
  inBlockComment: boolean;
  inString: string | null;
}

export const funkscriptLanguage = StreamLanguage.define<FunkState>({
  name: "funkscript",
  startState: () => ({
    inBlockComment: false,
    inString: null,
  }),
  token(stream, state) {
    if (state.inBlockComment) {
      while (!stream.eol()) {
        if (stream.match("*/")) {
          state.inBlockComment = false;
          return "comment";
        }
        stream.next();
      }
      return "comment";
    }

    if (state.inString) {
      const quote = state.inString;
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === "\\") {
          stream.next();
        } else if (ch === quote) {
          state.inString = null;
          return "string";
        }
      }
      return "string";
    }

    if (stream.eatSpace()) return null;

    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }

    if (stream.match("/*")) {
      state.inBlockComment = true;
      return "comment";
    }

    // Raw strings r"..." or r'...'
    if (stream.match(/^r(["'])/)) {
      const quote = stream.current().slice(-1);
      while (!stream.eol()) {
        if (stream.next() === quote) {
          return "string";
        }
      }
      return "string";
    }

    const ch = stream.peek();
    if (ch === '"' || ch === "'" || ch === "`") {
      stream.next();
      state.inString = ch;
      while (!stream.eol()) {
        const c = stream.next();
        if (c === "\\") {
          stream.next();
        } else if (c === ch) {
          state.inString = null;
          return "string";
        }
      }
      return "string";
    }

    // Numbers
    if (
      stream.match(
        /^(?:0x[\da-fA-F_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)/,
      )
    ) {
      return "number";
    }

    // Operators
    if (
      stream.match(
        /^(?:\|>|=>|<-|#=|::|\.\.\.|\?\?|<=|>=|==|!=|&&|\|\||[+\-*/%=<>!&|^~?:])/,
      )
    ) {
      return "operator";
    }

    // Identifiers, keywords, types
    if (stream.match(/^[a-zA-Z_$][\w$]*/)) {
      const word = stream.current();
      if (KEYWORDS.has(word)) return "keyword";
      if (ATOMS.has(word)) return "atom";
      if (/^[A-Z]/.test(word)) return "typeName";
      return "variableName";
    }

    stream.next();
    return null;
  },
});
