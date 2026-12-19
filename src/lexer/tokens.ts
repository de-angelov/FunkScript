import { type Position, type Span } from "../ast/types.js";

export enum TokenType {
  // Layout
  INDENT = "INDENT",
  DEDENT = "DEDENT",
  NEWLINE = "NEWLINE",
  EOF = "EOF",

  // Literals
  REGEX = "REGEX",
  NUMBER = "NUMBER",
  STRING = "STRING",
  TS_CODE = "TS_CODE",
  AS_CODE = "AS_CODE",
  STRING_PART = "STRING_PART",
  TEMPLATE_STRING = "TEMPLATE_STRING",
  TEMPLATE_PART = "TEMPLATE_PART",
  INTERPOLATION_START = "INTERPOLATION_START",
  INTERPOLATION_END = "INTERPOLATION_END",

  // Identifiers
  IDENTIFIER = "IDENTIFIER",
  UPPER_IDENTIFIER = "UPPER_IDENTIFIER",

  // Keywords
  AND = "and",
  AS = "as",
  DEFAULT = "default",
  EFFECT = "effect",
  ERROR = "error",
  EXPORT = "export",
  FALSE = "false",
  FROM = "from",
  IMPORT = "import",
  JS = "js",
  MATCH = "match",
  CATCH = "catch",
  MUT = "mut",
  TAILREC = "tailrec",
  NOT = "not",
  OR = "or",
  PAR = "par",
  SCHEMA = "schema",
  SERVICE = "service",
  TRUE = "true",
  TS = "ts",
  WHEN = "when",

  // Operators & Delimiters
  ARROW = "=>",
  LARROW = "<-",
  PIPE = "|>",
  THUNK_PIPE = "|>>",
  BAR = "|",
  AMP = "&",
  UNDERSCORE = "_",
  TYPED_HOLE = "???",
  QUESTION = "?",
  EQ = "=",
  VALUE_EQ = "#=",
  VALUE_NEQ = "#!",
  REF_EQ = "@=",
  REF_NEQ = "@!",
  PLUS = "+",
  MINUS = "-",
  STAR = "*",
  SLASH = "/",
  PERCENT = "%",
  STARSTAR = "**",
  COLON = ":",
  COMMA = ",",
  DOT = ".",
  DOTDOTDOT = "...",
  LPAREN = "(",
  RPAREN = ")",
  LBRACE = "{",
  RBRACE = "}",
  LBRACKET = "[",
  RBRACKET = "]",
  LT = "<",
  GT = ">",
  LTE = "<=",
  GTE = ">=",

  // JSX Tokens
  JSX_TAG_OPEN = "JSX_TAG_OPEN",
  JSX_TAG_CLOSE = "JSX_TAG_CLOSE",
  JSX_SLASH_CLOSE = "JSX_SLASH_CLOSE",
  JSX_CLOSING_TAG_OPEN = "JSX_CLOSING_TAG_OPEN",
  JSX_ATTRIBUTE_NAME = "JSX_ATTRIBUTE_NAME",
  JSX_TEXT = "JSX_TEXT",
}

export interface Token {
  type: TokenType;
  value: string;
  span: Span;
  /** Start of the trimmed payload inside a verbatim block. */
  contentStart?: Position;
}

export const KEYWORDS: Record<string, TokenType> = {
  and: TokenType.AND,
  default: TokenType.DEFAULT,
  effect: TokenType.EFFECT,
  error: TokenType.ERROR,
  export: TokenType.EXPORT,
  false: TokenType.FALSE,
  from: TokenType.FROM,
  import: TokenType.IMPORT,
  js: TokenType.JS,
  match: TokenType.MATCH,
  catch: TokenType.CATCH,
  mut: TokenType.MUT,
  tailrec: TokenType.TAILREC,
  not: TokenType.NOT,
  or: TokenType.OR,
  par: TokenType.PAR,
  schema: TokenType.SCHEMA,
  service: TokenType.SERVICE,
  true: TokenType.TRUE,
  ts: TokenType.TS,
  when: TokenType.WHEN,
};

export const BANNED_KEYWORDS: Record<string, string> = {
  fn: "FunkScript functions use the arrow syntax: 'name = (args) => body'.",
  extern:
    "FunkScript has retired 'extern service'. Declare interfaces using 'service Name = { ... }' and implement them in a Layer using 'js' for foreign calls.",
  let: "FunkScript has no 'let'; use 'name = value' for immutable bindings, or 'mut name = value' for local mutable drafts.",
  var: "FunkScript has no 'var'; use 'name = value' for immutable bindings, or 'mut name = value' for local mutable drafts.",
  const: "FunkScript bindings are const by default; write 'name = value'.",
  function: "FunkScript functions use the arrow syntax: '(args) => body'.",
  class:
    "FunkScript has no classes; use 'schema' for data, 'error' for errors, and 'service' for services.",
  return:
    "FunkScript uses '=> value' for explicit returns in function and effect blocks; replace 'return x' with '=> x'. See docs/syntax.md#311-explicit-returns-and-conditional-execution.",
  throw:
    "FunkScript has no 'throw'; recoverable failures use Effect typed errors, and defects use 'Effect.die' or '|> orDie'.",
  try: "FunkScript has no 'try/catch'; use typed errors in the E channel or 'Effect.tryPromise'.",
  finally:
    "Use 'Effect.ensuring' or 'Effect.acquireRelease' for deterministic finalizers.",
  async: "FunkScript has no 'async/await'; use 'effect' blocks with '<-'.",
  await:
    "FunkScript has no 'await'; execute effects inside 'effect' blocks using '<-'.",
  null: "FunkScript has no 'null'; use Option.none() or Option<T> for optional values.",
  undefined: "FunkScript has no 'undefined'; use Option<T> or explicit types.",
  if: "FunkScript has no 'if'; use 'match' for both pattern matching and boolean branching.",
  else: "FunkScript has no 'else'; use '| _ =>' in 'match'.",
  switch: "FunkScript has no 'switch'; use 'match'.",
  for: "FunkScript has no 'for' loops; use Array pipelines (map, filter) or Effect.forEach.",
  while:
    "FunkScript has no 'while' loops; use Effect.repeat, Schedule, or recursion.",
  type: "FunkScript replaces 'type' with 'schema' (export schema Name = ...).",
  data: "FunkScript uses 'schema' for all data modeling and tagged unions.",
  interface: "FunkScript has no 'interface'; use 'schema' or 'service'.",
};

export const BANNED_SYMBOLS: Record<string, string> = {
  "&&": "FunkScript logical AND is 'and'.",
  "||": "FunkScript logical OR is 'or'.",
  "!": "FunkScript logical NOT is 'not'.",
  "==": "FunkScript equality uses '#=' for value equality or '@=' for reference identity.",
  "!=": "FunkScript inequality uses '#!' for value inequality or '@!' for reference identity.",
  "===": "FunkScript reference identity uses '@='.",
  "!==": "FunkScript reference inequality uses '@!'.",
  "??": "FunkScript has no nullish coalescing; model absence with Option instead.",
  ";": "FunkScript uses newlines instead of semicolons; remove ';'.",
  "++": "FunkScript has no '++'; use 'mut' with 'x = x + 1' or immutable pipelines.",
  "--": "FunkScript has no '--'; use 'mut' with 'x = x - 1' or immutable pipelines.",
  ":=": "FunkScript binds with '=' ('name = value' or 'mut name = value'), not ':='.",
};

// JSX token constants for direct imports
export const JsxTagOpen = TokenType.JSX_TAG_OPEN;
export const JsxTagClose = TokenType.JSX_TAG_CLOSE;
export const JsxSlashClose = TokenType.JSX_SLASH_CLOSE;
export const JsxClosingTagOpen = TokenType.JSX_CLOSING_TAG_OPEN;
export const JsxAttributeName = TokenType.JSX_ATTRIBUTE_NAME;
export const JsxText = TokenType.JSX_TEXT;
