import { type Position, type Span } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import {
  BANNED_KEYWORDS,
  BANNED_SYMBOLS,
  KEYWORDS,
  type Token,
  TokenType,
} from "./tokens.js";

const TAB_WIDTH = 4;

const IDENTIFIER_START_RE = /^\p{ID_Start}$/u;
const IDENTIFIER_PART_RE = /^\p{ID_Continue}$/u;
const UPPERCASE_RE = /^\p{Lu}$/u;

const firstCharacter = (value: string): string =>
  String.fromCodePoint(value.codePointAt(0) ?? 0);

const TRAILING_CONTINUATION_TOKENS = new Set<TokenType>([
  TokenType.AND,
  TokenType.OR,
]);

// A slash can start a literal only where a new operand may begin.
// In particular, closing delimiters and identifiers always precede division.
const REGEX_PREFIX = new Set<TokenType>([
  TokenType.DEFAULT,
  TokenType.INDENT,
  TokenType.NEWLINE,
  TokenType.EQ,
  TokenType.ARROW,
  TokenType.LARROW,
  TokenType.LPAREN,
  TokenType.LBRACKET,
  TokenType.LBRACE,
  TokenType.COMMA,
  TokenType.COLON,
  TokenType.INTERPOLATION_START,
  TokenType.WHEN,
  TokenType.MATCH,
  TokenType.BAR,
  TokenType.NOT,
  TokenType.AND,
  TokenType.OR,
  TokenType.VALUE_EQ,
  TokenType.VALUE_NEQ,
  TokenType.REF_EQ,
  TokenType.REF_NEQ,
  TokenType.PLUS,
  TokenType.MINUS,
  TokenType.STAR,
  TokenType.STARSTAR,
  TokenType.SLASH,
  TokenType.PERCENT,
  TokenType.LT,
  TokenType.LTE,
  TokenType.GT,
  TokenType.GTE,
  TokenType.DOTDOTDOT,
]);

export class LexerError extends FunkScriptError {
  constructor(message: string, span: Span) {
    super(message, span);
    this.name = "LexerError";
  }
}

export interface LexerOptions {
  jsx?: boolean;
}

export class Lexer {
  private offset = 0;
  private line = 1;
  private column = 1;
  private indentStack: number[] = [0];
  private parenLevel = 0;
  private bracketLevel = 0;
  private braceStack: (
    | "record"
    | "block"
    | "import"
    | "interpolation"
    | "template_interpolation"
    | "jsx_expr"
  )[] = [];

  private isImportBrace(): boolean {
    for (let i = this.tokens.length - 1; i >= 0; i--) {
      const type = this.tokens[i]?.type;
      if (type === TokenType.IMPORT) return true;
      if (type === TokenType.NEWLINE || type === TokenType.LBRACE) return false;
    }
    return false;
  }

  private isBlockBrace(): boolean {
    const lastToken = this.tokens[this.tokens.length - 1];
    if (!lastToken) return false;
    if (
      lastToken.type === TokenType.EFFECT ||
      lastToken.type === TokenType.PAR ||
      lastToken.type === TokenType.ARROW ||
      lastToken.type === TokenType.RPAREN
    ) {
      return true;
    }
    for (let i = this.tokens.length - 1; i >= 0; i--) {
      const t = this.tokens[i]?.type;
      if (
        t === TokenType.NEWLINE ||
        t === TokenType.INDENT ||
        t === TokenType.DEDENT ||
        t === TokenType.LBRACE
      ) {
        break;
      }
      if (t === TokenType.WHEN) {
        return true;
      }
    }
    return false;
  }
  private jsxStack: Array<{
    kind: "tag" | "closing_tag" | "children" | "expr";
    hasTagName?: boolean;
  }> = [];
  private isFunx: boolean;
  private tokens: Token[] = [];
  private atLineStart = true;

  constructor(
    private source: string,
    private filename: string = "<anonymous>",
    options?: LexerOptions | boolean,
  ) {
    if (typeof options === "boolean") {
      this.isFunx = options;
    } else if (options && typeof options.jsx === "boolean") {
      this.isFunx = options.jsx;
    } else {
      this.isFunx = this.filename.endsWith(".funx");
    }
  }

  public tokenize(): Token[] {
    // Handle first-line shebang (e.g. `#!/usr/bin/env bun`)
    if (this.offset === 0 && this.source.startsWith("#!")) {
      while (!this.isAtEnd() && this.peek() !== "\n") {
        this.advance();
      }
      if (!this.isAtEnd() && this.peek() === "\n") {
        this.advance();
        this.line++;
        this.column = 1;
        this.atLineStart = true;
      }
    }

    while (!this.isAtEnd()) {
      if (this.atLineStart) {
        this.handleIndentation();
      }

      if (this.isAtEnd()) break;

      if (
        this.isFunx &&
        this.jsxStack.length > 0 &&
        !this.braceStack.includes("interpolation")
      ) {
        const top = this.jsxStack[this.jsxStack.length - 1];
        if (top?.kind === "children") {
          this.readJsxChildren();
          continue;
        } else if (top && (top.kind === "tag" || top.kind === "closing_tag")) {
          this.readJsxTag(top);
          continue;
        }
      }

      const char = this.peek();

      // Whitespace (inline)
      if (char === " " || char === "\t") {
        this.advance();
        continue;
      }

      // Newlines
      if (char === "\r" || char === "\n") {
        this.advanceNewline();
        continue;
      }

      // Banned multi-character operators check
      if (this.matchAhead("&&")) {
        throw new LexerError(BANNED_SYMBOLS["&&"]!, this.currentSpan(2));
      }
      if (this.matchAhead("||")) {
        throw new LexerError(BANNED_SYMBOLS["||"]!, this.currentSpan(2));
      }

      // Equality operators must precede comments: '#' starts a comment unless
      // it is immediately followed by '=' or '!'.
      if (this.matchAhead("#=")) {
        this.emitToken(TokenType.VALUE_EQ, "#=", 2);
        continue;
      }
      if (this.matchAhead("#!")) {
        this.emitToken(TokenType.VALUE_NEQ, "#!", 2);
        continue;
      }
      if (this.matchAhead("@=")) {
        this.emitToken(TokenType.REF_EQ, "@=", 2);
        continue;
      }
      if (this.matchAhead("@!")) {
        this.emitToken(TokenType.REF_NEQ, "@!", 2);
        continue;
      }
      if (this.matchAhead("===") || this.matchAhead("!==")) {
        const op = this.source.slice(this.offset, this.offset + 3);
        throw new LexerError(BANNED_SYMBOLS[op]!, this.currentSpan(3));
      }
      if (this.matchAhead("==") || this.matchAhead("!=")) {
        const op = this.source.slice(this.offset, this.offset + 2);
        throw new LexerError(BANNED_SYMBOLS[op]!, this.currentSpan(2));
      }

      // TypeScript-style line comments
      if (this.matchAhead("//")) {
        this.skipComment();
        continue;
      }

      // Multi-character operators
      if (this.matchAhead("???")) {
        this.emitToken(TokenType.TYPED_HOLE, "???", 3);
        continue;
      }
      if (this.matchAhead("...")) {
        this.emitToken(TokenType.DOTDOTDOT, "...", 3);
        continue;
      }
      if (this.matchAhead("=>")) {
        this.emitToken(TokenType.ARROW, "=>", 2);
        continue;
      }
      if (this.matchAhead("<-")) {
        this.emitToken(TokenType.LARROW, "<-", 2);
        continue;
      }
      if (this.matchAhead("|>>")) {
        this.emitToken(TokenType.THUNK_PIPE, "|>>", 3);
        continue;
      }
      if (this.matchAhead("|>")) {
        this.emitToken(TokenType.PIPE, "|>", 2);
        continue;
      }
      if (this.matchAhead("**")) {
        this.emitToken(TokenType.STARSTAR, "**", 2);
        continue;
      }
      if (this.matchAhead("??")) {
        throw new LexerError(BANNED_SYMBOLS["??"]!, this.currentSpan(2));
      }
      if (
        this.matchAhead("++") ||
        this.matchAhead("--") ||
        this.matchAhead(":=")
      ) {
        const op = this.source.slice(this.offset, this.offset + 2);
        throw new LexerError(BANNED_SYMBOLS[op]!, this.currentSpan(2));
      }

      // Strings
      if (char === '"') {
        this.scanStringSegment(false);
        continue;
      }

      // Template Literals
      if (char === "`") {
        this.scanTemplateSegment(false);
        continue;
      }

      // Numbers
      if (this.isDigit(char)) {
        this.readNumber();
        continue;
      }

      // Identifiers / Keywords
      if (this.isAlpha(this.peekCodePoint()) || this.peek() === "_") {
        this.readIdentifierOrKeyword();
        continue;
      }

      // Single-character symbols
      switch (char) {
        case "=":
          this.emitToken(TokenType.EQ, "=", 1);
          break;
        case "|":
          this.emitToken(TokenType.BAR, "|", 1);
          break;
        case "&":
          this.emitToken(TokenType.AMP, "&", 1);
          break;
        case "+":
          this.emitToken(TokenType.PLUS, "+", 1);
          break;
        case "-":
          this.emitToken(TokenType.MINUS, "-", 1);
          break;
        case "*":
          this.emitToken(TokenType.STAR, "*", 1);
          break;
        case "/": {
          const last = this.tokens[this.tokens.length - 1];
          if (!last || REGEX_PREFIX.has(last.type)) {
            this.readRegex();
          } else this.emitToken(TokenType.SLASH, "/", 1);
          break;
        }
        case "%":
          this.emitToken(TokenType.PERCENT, "%", 1);
          break;
        case "?":
          this.emitToken(TokenType.QUESTION, "?", 1);
          break;
        case ":":
          this.emitToken(TokenType.COLON, ":", 1);
          break;
        case ",":
          this.emitToken(TokenType.COMMA, ",", 1);
          break;
        case ".":
          this.emitToken(TokenType.DOT, ".", 1);
          break;
        case "(":
          this.parenLevel++;
          this.emitToken(TokenType.LPAREN, "(", 1);
          break;
        case ")":
          if (this.parenLevel > 0) this.parenLevel--;
          this.emitToken(TokenType.RPAREN, ")", 1);
          break;
        case "[":
          this.bracketLevel++;
          this.emitToken(TokenType.LBRACKET, "[", 1);
          break;
        case "]":
          if (this.bracketLevel > 0) this.bracketLevel--;
          this.emitToken(TokenType.RBRACKET, "]", 1);
          break;
        case "{":
          this.braceStack.push(
            this.isImportBrace()
              ? "import"
              : this.isBlockBrace()
                ? "block"
                : "record",
          );
          this.emitToken(TokenType.LBRACE, "{", 1);
          break;
        case "}":
          if (
            this.braceStack.length > 0 &&
            this.braceStack[this.braceStack.length - 1] ===
              "template_interpolation"
          ) {
            this.braceStack.pop();
            this.emitToken(TokenType.INTERPOLATION_END, "}", 1);
            this.scanTemplateSegment(true);
          } else if (
            this.braceStack.length > 0 &&
            this.braceStack[this.braceStack.length - 1] === "interpolation"
          ) {
            this.braceStack.pop();
            this.emitToken(TokenType.INTERPOLATION_END, "}", 1);
            this.scanStringSegment(true);
          } else if (
            this.braceStack.length > 0 &&
            this.braceStack[this.braceStack.length - 1] === "jsx_expr"
          ) {
            this.braceStack.pop();
            if (
              this.jsxStack.length > 0 &&
              this.jsxStack[this.jsxStack.length - 1]?.kind === "expr"
            ) {
              this.jsxStack.pop();
            }
            this.emitToken(TokenType.RBRACE, "}", 1);
          } else {
            if (this.braceStack.length > 0) this.braceStack.pop();
            this.emitToken(TokenType.RBRACE, "}", 1);
          }
          break;
        case "<":
          if (this.isFunx && this.matchAhead("</") && this.isInJsxChildren()) {
            this.emitToken(TokenType.JSX_CLOSING_TAG_OPEN, "</", 2);
            this.jsxStack.push({ kind: "closing_tag", hasTagName: false });
          } else if (this.isJsxTagStart()) {
            this.emitToken(TokenType.JSX_TAG_OPEN, "<", 1);
            this.jsxStack.push({ kind: "tag", hasTagName: false });
          } else {
            const isEqual = this.matchAhead("<=");
            this.emitToken(
              isEqual ? TokenType.LTE : TokenType.LT,
              isEqual ? "<=" : "<",
              isEqual ? 2 : 1,
            );
          }
          break;
        case ">":
          const isEqual = this.matchAhead(">=");
          this.emitToken(
            isEqual ? TokenType.GTE : TokenType.GT,
            isEqual ? ">=" : ">",
            isEqual ? 2 : 1,
          );
          break;
        case "!":
          throw new LexerError(BANNED_SYMBOLS["!"]!, this.currentSpan(1));
        case ";":
          throw new LexerError(BANNED_SYMBOLS[";"]!, this.currentSpan(1));
        default:
          throw new LexerError(
            `Unexpected character '${char}'`,
            this.currentSpan(1),
          );
      }
    }

    // Flush remaining indentation
    while (this.indentStack.length > 1) {
      this.indentStack.pop();
      this.tokens.push({
        type: TokenType.DEDENT,
        value: "",
        span: this.currentSpan(0),
      });
    }

    // Final EOF token
    this.tokens.push({
      type: TokenType.EOF,
      value: "",
      span: this.currentSpan(0),
    });

    return this.tokens;
  }

  /** Tokenize a possibly invalid buffer, keeping tokens emitted before a lexer error. */
  public tokenizeRecovering(): {
    tokens: Token[];
    error: LexerError | null;
  } {
    try {
      return { tokens: this.tokenize(), error: null };
    } catch (error) {
      if (!(error instanceof LexerError)) throw error;
      return { tokens: [...this.tokens], error };
    }
  }

  private handleIndentation(): void {
    if (
      this.bracketLevel > 0 ||
      this.braceStack[this.braceStack.length - 1] === "import" ||
      this.isInJsxChildrenOrTag()
    ) {
      this.atLineStart = false;
      return;
    }

    this.processLineIndentation(true);
  }

  /**
   * Close blocks for a dedented continuation line. Continuation lines may
   * dedent to an outer block, but never open a new one.
   */
  private handleContinuationIndentation(): void {
    this.processLineIndentation(false);
  }

  private processLineIndentation(openBlocks: boolean): void {
    let spaces = 0;
    const startPos = this.currentPosition();

    while (!this.isAtEnd()) {
      const c = this.peek();
      if (c === " ") {
        spaces++;
        this.advance();
      } else if (c === "\t") {
        spaces += TAB_WIDTH - (spaces % TAB_WIDTH);
        this.advance();
      } else {
        break;
      }
    }

    // If entire line is blank or a comment, ignore indentation.
    if (
      this.peek() === "\r" ||
      this.peek() === "\n" ||
      this.matchAhead("//") ||
      this.isAtEnd()
    ) {
      this.atLineStart = false;
      return;
    }

    this.atLineStart = false;

    const currentIndent = this.indentStack[this.indentStack.length - 1] ?? 0;

    if (openBlocks && spaces > currentIndent) {
      this.indentStack.push(spaces);
      this.tokens.push({
        type: TokenType.INDENT,
        value: " ".repeat(spaces),
        span: { start: startPos, end: this.currentPosition() },
      });
    } else if (spaces < currentIndent) {
      if (!this.indentStack.includes(spaces)) {
        throw new LexerError(
          `Indentation does not match an open block: found ${spaces} columns; expected one of ${this.indentStack.join(", ")}. Align this line with an existing block; tabs use 4-column stops.`,
          { start: startPos, end: this.currentPosition() },
        );
      }
      while (
        this.indentStack.length > 1 &&
        (this.indentStack[this.indentStack.length - 1] ?? 0) > spaces
      ) {
        this.indentStack.pop();
        this.tokens.push({
          type: TokenType.DEDENT,
          value: "",
          span: { start: startPos, end: this.currentPosition() },
        });
      }
    }
  }

  private advanceNewline(): void {
    const startPos = this.currentPosition();
    if (this.peek() === "\r") this.advance();
    if (this.peek() === "\n") this.advance();

    this.line++;
    this.column = 1;
    this.atLineStart = true;

    // A leading continuation closes any blocks the new line dedents out of,
    // then continues the outer expression without opening a new block. A
    // trailing continuation keeps the expression open across the newline.
    if (this.isLeadingContinuation()) {
      this.handleContinuationIndentation();
      this.atLineStart = false;
      return;
    }
    if (this.hasTrailingContinuation()) {
      this.atLineStart = false;
      return;
    }

    const lastToken = this.tokens[this.tokens.length - 1];
    if (
      lastToken &&
      lastToken.type !== TokenType.NEWLINE &&
      lastToken.type !== TokenType.INDENT
    ) {
      this.tokens.push({
        type: TokenType.NEWLINE,
        value: "\n",
        span: { start: startPos, end: this.currentPosition() },
      });
    }
  }

  private hasTrailingContinuation(): boolean {
    for (let index = this.tokens.length - 1; index >= 0; index -= 1) {
      const type = this.tokens[index]?.type;
      if (
        type === undefined ||
        type === TokenType.NEWLINE ||
        type === TokenType.INDENT ||
        type === TokenType.DEDENT
      ) {
        return false;
      }
      return TRAILING_CONTINUATION_TOKENS.has(type);
    }
    return false;
  }

  private isLeadingContinuation(): boolean {
    let offset = this.offset;
    while (
      offset < this.source.length &&
      (this.source[offset] === " " || this.source[offset] === "\t")
    ) {
      offset++;
    }
    for (const operator of ["and", "or"] as const) {
      if (
        this.source.startsWith(operator, offset) &&
        !this.isIdentifierPartAt(offset + operator.length)
      ) {
        return true;
      }
    }
    if (
      this.source.startsWith("|>", offset) ||
      this.source.startsWith("|>>", offset)
    ) {
      return true;
    }
    if (this.source[offset] === ".") {
      if (this.source.startsWith("...", offset)) return false;
      const next = this.source.codePointAt(offset + 1);
      return (
        next !== undefined &&
        IDENTIFIER_START_RE.test(String.fromCodePoint(next))
      );
    }
    return false;
  }

  private isIdentifierPartAt(offset: number): boolean {
    const codePoint = this.source.codePointAt(offset);
    return (
      codePoint !== undefined &&
      IDENTIFIER_PART_RE.test(String.fromCodePoint(codePoint))
    );
  }

  private scanStringSegment(isContinuation: boolean): void {
    const startPos = this.currentPosition();
    if (!isContinuation) {
      this.advance(); // consume opening '"'
    }

    let buffer = "";

    while (!this.isAtEnd() && this.peek() !== '"') {
      const c = this.peek();

      if (c === "\n" || c === "\r") {
        throw new LexerError(
          "Unterminated string literal (newline in string)",
          {
            start: startPos,
            end: this.currentPosition(),
          },
        );
      }

      if (c === "\\") {
        this.advance();
        if (this.isAtEnd()) break;
        const esc = this.advance();
        if (esc === "n") buffer += "\n";
        else if (esc === "t") buffer += "\t";
        else if (esc === "r") buffer += "\r";
        else if (esc === '"') buffer += '"';
        else if (esc === "\\") buffer += "\\";
        else if (esc === "{" || esc === "}") buffer += esc;
        else buffer += "\\" + esc;
        continue;
      }

      if (c === "{") {
        // Start of interpolation
        const inJsxTag =
          this.isFunx &&
          this.jsxStack.length > 0 &&
          this.jsxStack[this.jsxStack.length - 1]?.kind === "tag";
        if (inJsxTag && buffer.endsWith("$")) {
          buffer = buffer.slice(0, -1);
        }
        if (buffer.length > 0) {
          this.tokens.push({
            type: TokenType.STRING_PART,
            value: buffer,
            span: { start: startPos, end: this.currentPosition() },
          });
          buffer = "";
        }
        this.advance(); // consume '{'
        this.braceStack.push("interpolation");
        this.tokens.push({
          type: TokenType.INTERPOLATION_START,
          value: "{",
          span: this.currentSpan(1),
        });
        return; // transition to normal tokenizing for expression inside
      }

      buffer += this.advance();
    }

    if (this.isAtEnd()) {
      throw new LexerError("Unterminated string literal", {
        start: startPos,
        end: this.currentPosition(),
      });
    }

    this.advance(); // consume closing '"'

    if (!isContinuation) {
      this.tokens.push({
        type: TokenType.STRING,
        value: buffer,
        span: { start: startPos, end: this.currentPosition() },
      });
    } else if (buffer.length > 0) {
      this.tokens.push({
        type: TokenType.STRING_PART,
        value: buffer,
        span: { start: startPos, end: this.currentPosition() },
      });
    }
  }

  private scanTemplateSegment(isContinuation: boolean): void {
    const startPos = this.currentPosition();
    if (!isContinuation) {
      this.advance(); // consume opening '`'
    }

    let buffer = "";

    while (!this.isAtEnd() && this.peek() !== "`") {
      const c = this.peek();

      if (c === "\\") {
        this.advance();
        if (this.isAtEnd()) break;
        const esc = this.advance();
        if (esc === "`") buffer += "\\`";
        else if (esc === "\\") buffer += "\\\\";
        else if (esc === "$") buffer += "\\$";
        else if (esc === "{") buffer += "\\{";
        else buffer += "\\" + esc;
        continue;
      }

      if ((c === "$" && this.peekAhead(1) === "{") || c === "{") {
        const isDollar = c === "$";
        if (!isContinuation || buffer.length > 0) {
          this.tokens.push({
            type: TokenType.TEMPLATE_PART,
            value: buffer,
            span: { start: startPos, end: this.currentPosition() },
          });
          buffer = "";
        }
        if (isDollar) this.advance(); // consume '$'
        this.advance(); // consume '{'
        this.braceStack.push("template_interpolation");
        this.tokens.push({
          type: TokenType.INTERPOLATION_START,
          value: "{",
          span: this.currentSpan(isDollar ? 2 : 1),
        });
        return;
      }

      const ch = this.advance();
      if (ch === "\n") {
        this.line++;
        this.column = 1;
      }
      buffer += ch;
    }

    if (this.isAtEnd()) {
      throw new LexerError("Unterminated template literal", {
        start: startPos,
        end: this.currentPosition(),
      });
    }

    this.advance(); // consume closing '`'

    this.tokens.push({
      type: isContinuation
        ? TokenType.TEMPLATE_PART
        : TokenType.TEMPLATE_STRING,
      value: buffer,
      span: { start: startPos, end: this.currentPosition() },
    });
  }

  /**
   * Reads the verbatim TypeScript payload that follows the 'ts' keyword.
   *
   * The sole form is a balanced brace block. Its contents are verbatim TypeScript:
   *   ts { Record<string, { a: number }> }
   *   ts { interface Foo { a: number } }
   */
  private readTsCode(language: "ts" | "as" = "ts"): void {
    while (this.peek() === " " || this.peek() === "\t") this.advance();
    const startPos = this.currentPosition();

    if (this.peek() !== "{") {
      throw new LexerError(
        `Expected '{ ... }' after '${language}'`,
        this.currentSpan(1),
      );
    }

    this.advance(); // opening '{'
    let depth = 1;
    let code = "";
    let quote: '"' | "'" | "`" | null = null;
    let lineComment = false;
    let blockComment = false;

    while (!this.isAtEnd() && depth > 0) {
      const c = this.advance();
      const next = this.peek();
      if (c === "\n") {
        this.line++;
        this.column = 1;
        lineComment = false;
      }
      if (lineComment) {
        code += c;
        continue;
      }
      if (blockComment) {
        code += c;
        if (c === "*" && next === "/") {
          code += this.advance();
          blockComment = false;
        }
        continue;
      }
      if (quote) {
        code += c;
        if (c === "\\") {
          code += this.advance();
          continue;
        }
        if (c === quote) quote = null;
        continue;
      }
      if (c === "/" && next === "/") {
        code += c + this.advance();
        lineComment = true;
        continue;
      }
      if (c === "/" && next === "*") {
        code += c + this.advance();
        blockComment = true;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        quote = c;
        code += c;
        continue;
      }
      if (c === "{") {
        depth++;
        code += c;
        continue;
      }
      if (c === "}") {
        depth--;
        if (depth > 0) code += c;
        continue;
      }
      code += c;
    }

    if (depth !== 0)
      throw new LexerError(`Unterminated '${language} { ... }' block`, {
        start: startPos,
        end: this.currentPosition(),
      });
    if (code.trim() === "")
      throw new LexerError(`Empty '${language} { ... }' block`, {
        start: startPos,
        end: this.currentPosition(),
      });
    const leading = code.slice(0, code.search(/\S/));
    const lines = leading.split("\n");
    const contentStart: Position = {
      offset: startPos.offset + 1 + leading.length,
      line: startPos.line + lines.length - 1,
      column:
        lines.length === 1
          ? startPos.column + 1 + leading.length
          : (lines[lines.length - 1]?.length ?? 0) + 1,
    };
    this.tokens.push({
      type: language === "ts" ? TokenType.TS_CODE : TokenType.AS_CODE,
      value: code.trim(),
      contentStart,
      span: { start: startPos, end: this.currentPosition() },
    });
  }

  private readRegex(): void {
    const start = this.currentPosition();
    const invalid = (reason: string) =>
      new LexerError("Invalid regular expression literal: " + reason, {
        start,
        end: this.currentPosition(),
      });
    this.advance();
    let inClass = false;
    let escaped = false;
    while (!this.isAtEnd()) {
      if (/[\r\n\u2028\u2029]/.test(this.peek())) break;
      const ch = this.advance();
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === "[") {
        inClass = true;
      } else if (ch === "]") {
        inClass = false;
      } else if (ch === "/" && !inClass) {
        const end = this.offset;
        while (/^[\p{ID_Continue}$\u200c\u200d]$/u.test(this.peekCodePoint())) {
          this.advanceCodePoint();
        }
        const flags = this.source.slice(end, this.offset);
        const pattern = this.source.slice(start.offset + 1, end - 1);
        try {
          // Validate with the host engine without executing the pattern.
          new RegExp(pattern, flags);
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          throw invalid(error.message);
        }
        this.tokens.push({
          type: TokenType.REGEX,
          value: this.source.slice(start.offset, this.offset),
          span: { start, end: this.currentPosition() },
        });
        return;
      }
    }
    throw invalid(
      inClass
        ? "Unterminated character class. Expected ']'."
        : "Expected a closing '/' before the end of the line.",
    );
  }

  private readNumber(): void {
    const startPos = this.currentPosition();
    let raw = "";

    raw += this.readDigitsWithSeparators();

    if (
      !this.isAtEnd() &&
      this.peek() === "." &&
      this.isDigit(this.peekAhead(1))
    ) {
      raw += this.advance(); // consume '.'
      raw += this.readDigitsWithSeparators();
    } else if (
      !this.isAtEnd() &&
      this.peek() === "." &&
      this.peekAhead(1) === "_"
    ) {
      throw new LexerError(
        "Numeric separator must appear between two digits",
        this.currentSpan(2),
      );
    }

    this.tokens.push({
      type: TokenType.NUMBER,
      value: raw,
      span: { start: startPos, end: this.currentPosition() },
    });
  }

  /** Reads decimal digits, allowing `_` only between two digits. */
  private readDigitsWithSeparators(): string {
    let raw = "";
    while (!this.isAtEnd() && this.isDigit(this.peek())) raw += this.advance();
    while (!this.isAtEnd() && this.peek() === "_") {
      if (!this.isDigit(this.peekAhead(1))) {
        throw new LexerError(
          "Numeric separator must appear between two digits",
          this.currentSpan(1),
        );
      }
      raw += this.advance();
      while (!this.isAtEnd() && this.isDigit(this.peek()))
        raw += this.advance();
    }
    return raw;
  }

  private readIdentifierOrKeyword(): void {
    const startPos = this.currentPosition();
    let raw = "";

    while (!this.isAtEnd()) {
      const codePoint = this.peekCodePoint();
      if (!this.isAlphaNumeric(codePoint) && codePoint !== "_") break;
      raw += this.advanceCodePoint();
    }

    const span = { start: startPos, end: this.currentPosition() };

    // Check banned keywords
    if (Object.hasOwn(BANNED_KEYWORDS, raw)) {
      const lastToken = this.tokens[this.tokens.length - 1];
      let previousIndex = this.tokens.length - 1;
      while (
        previousIndex >= 0 &&
        this.tokens[previousIndex]?.type === TokenType.NEWLINE
      )
        previousIndex--;
      if (
        raw === "try" &&
        previousIndex >= 0 &&
        this.tokens[previousIndex]?.type === TokenType.THUNK_PIPE
      ) {
        this.tokens.push({ type: TokenType.IDENTIFIER, value: raw, span });
        return;
      }
      if (lastToken && lastToken.type === TokenType.DOT) {
        this.tokens.push({
          type: TokenType.IDENTIFIER,
          value: raw,
          span,
        });
        return;
      }
      if (raw === "type" || raw === "data") {
        if (
          (lastToken && lastToken.type === TokenType.IMPORT) ||
          (raw === "type" &&
            lastToken?.type === TokenType.EXPORT &&
            /^[ \t]*\{/.test(this.source.slice(this.offset))) ||
          this.braceStack[this.braceStack.length - 1] === "record" ||
          this.braceStack[this.braceStack.length - 1] === "import"
        ) {
          this.tokens.push({
            type: TokenType.IDENTIFIER,
            value: raw,
            span,
          });
          return;
        }
        if (
          lastToken &&
          (lastToken.type === TokenType.LBRACE ||
            lastToken.type === TokenType.COMMA)
        ) {
          for (let j = this.tokens.length - 1; j >= 0; j--) {
            if (this.tokens[j]?.type === TokenType.NEWLINE) break;
            if (this.tokens[j]?.type === TokenType.IMPORT) {
              this.tokens.push({
                type: TokenType.IDENTIFIER,
                value: raw,
                span,
              });
              return;
            }
          }
        }
      }
      throw new LexerError(BANNED_KEYWORDS[raw]!, span);
    }

    // Keep import aliases named `as` compatible; only recognize a block here.
    if (raw === "as" && /^[ \t]*\{/.test(this.source.slice(this.offset))) {
      this.tokens.push({ type: TokenType.AS, value: raw, span });
      this.readTsCode("as");
      return;
    }

    // Check active keywords
    if (Object.hasOwn(KEYWORDS, raw)) {
      this.tokens.push({
        type: KEYWORDS[raw]!,
        value: raw,
        span,
      });
      if (raw === "ts") {
        let prevIdx = this.tokens.length - 2;
        while (
          prevIdx >= 0 &&
          (this.tokens[prevIdx]?.type === TokenType.NEWLINE ||
            this.tokens[prevIdx]?.type === TokenType.INDENT)
        ) {
          prevIdx--;
        }
        const prev = prevIdx >= 0 ? this.tokens[prevIdx] : undefined;
        if (prev?.type === TokenType.FROM) {
          return;
        }

        let p = this.offset;
        while (
          p < this.source.length &&
          (this.source[p] === " " || this.source[p] === "\t")
        ) {
          p++;
        }
        if (
          this.source.slice(p, p + 6) === "schema" &&
          (p + 6 >= this.source.length ||
            !this.isAlphaNumeric(this.source[p + 6] ?? ""))
        ) {
          return;
        }
        this.readTsCode();
        return;
      }
      return;
    }

    // Placeholder '_'
    if (raw === "_") {
      this.tokens.push({
        type: TokenType.UNDERSCORE,
        value: "_",
        span,
      });
      return;
    }

    // UpperCamel vs lowerCamel
    if (this.isUpperIdentifierStart(raw)) {
      this.tokens.push({
        type: TokenType.UPPER_IDENTIFIER,
        value: raw,
        span,
      });
    } else {
      this.tokens.push({
        type: TokenType.IDENTIFIER,
        value: raw,
        span,
      });
    }
  }

  private skipComment(): void {
    while (!this.isAtEnd() && this.peek() !== "\n" && this.peek() !== "\r") {
      this.advance();
    }
  }

  private isAtEnd(): boolean {
    return this.offset >= this.source.length;
  }

  private peek(): string {
    return this.source[this.offset] || "\0";
  }

  private peekAhead(n: number): string {
    return this.source[this.offset + n] || "\0";
  }

  private matchAhead(str: string): boolean {
    if (this.source.slice(this.offset, this.offset + str.length) === str) {
      return true;
    }
    return false;
  }

  private advance(): string {
    const c = this.source[this.offset++] ?? "\0";
    this.column++;
    return c;
  }

  private emitToken(type: TokenType, value: string, length: number): void {
    const start = this.currentPosition();
    for (let i = 0; i < length; i++) {
      this.advance();
    }
    this.tokens.push({
      type,
      value,
      span: { start, end: this.currentPosition() },
    });
  }

  private isDigit(c: string): boolean {
    return c >= "0" && c <= "9";
  }

  private peekCodePoint(): string {
    const codePoint = this.source.codePointAt(this.offset);
    return codePoint === undefined ? "" : String.fromCodePoint(codePoint);
  }

  private peekAheadCodePoint(distance: number): string {
    const codePoint = this.source.codePointAt(this.offset + distance);
    return codePoint === undefined ? "" : String.fromCodePoint(codePoint);
  }

  private advanceCodePoint(): string {
    const value = this.peekCodePoint();
    for (let index = 0; index < value.length; index += 1) this.advance();
    return value;
  }

  private isAlpha(c: string): boolean {
    return IDENTIFIER_START_RE.test(c);
  }

  private isAlphaNumeric(c: string): boolean {
    return IDENTIFIER_PART_RE.test(c);
  }

  private isUpperIdentifierStart(value: string): boolean {
    return UPPERCASE_RE.test(firstCharacter(value));
  }

  private currentPosition(): Position {
    return {
      line: this.line,
      column: this.column,
      offset: this.offset,
    };
  }

  private currentSpan(length: number): Span {
    return {
      start: this.currentPosition(),
      end: {
        line: this.line,
        column: this.column + length,
        offset: this.offset + length,
      },
    };
  }

  private isInJsxChildrenOrTag(): boolean {
    const top = this.jsxStack[this.jsxStack.length - 1];
    return (
      top !== undefined &&
      (top.kind === "tag" ||
        top.kind === "closing_tag" ||
        top.kind === "children")
    );
  }

  private skipQuotedLookahead(startIdx: number): number | null {
    const quote = this.peekAhead(startIdx);
    let idx = startIdx + 1;
    while (idx < 4096) {
      const inner = this.peekAhead(idx);
      if (inner === "\0" || inner === "\n" || inner === "\r") return null;
      if (inner === "\\") {
        idx += 2;
        continue;
      }
      if (inner === quote) {
        return idx + 1;
      }
      idx++;
    }
    return null;
  }

  private isGenericFunctionStart(): boolean {
    if (this.peek() !== "<") return false;

    let angleDepth = 1;
    let i = 1;
    while (i < 4096) {
      const c = this.peekAhead(i);
      if (c === "\0" || c === "\n" || c === "\r") return false;
      if (c === '"' || c === "'" || c === "`") {
        const nextIdx = this.skipQuotedLookahead(i);
        if (nextIdx === null) return false;
        i = nextIdx;
        continue;
      }
      if (c === "<") {
        angleDepth++;
        i++;
        continue;
      }
      if (c === ">") {
        // Ignore the `>` in function-type arrows inside a constraint.
        if (this.peekAhead(i - 1) === "=") {
          i++;
          continue;
        }
        angleDepth--;
        if (angleDepth === 0) {
          let j = i + 1;
          while (this.peekAhead(j) === " ") j++;
          if (this.peekAhead(j) !== "(") return false;

          let parenDepth = 1;
          let k = j + 1;
          while (k < 4096) {
            const param = this.peekAhead(k);
            if (param === "\0" || param === "\n" || param === "\r")
              return false;
            if (param === '"' || param === "'" || param === "`") {
              const nextIdx = this.skipQuotedLookahead(k);
              if (nextIdx === null) return false;
              k = nextIdx;
              continue;
            }
            if (param === "(") parenDepth++;
            else if (param === ")") {
              parenDepth--;
              if (parenDepth === 0) {
                let after = k + 1;
                while (this.peekAhead(after) === " ") after++;
                return (
                  this.peekAhead(after) === ":" ||
                  (this.peekAhead(after) === "=" &&
                    this.peekAhead(after + 1) === ">")
                );
              }
            }
            k++;
          }
          return false;
        }
      }
      i++;
    }
    return false;
  }

  private isInJsxChildren(): boolean {
    return (
      !this.braceStack.includes("interpolation") &&
      this.jsxStack[this.jsxStack.length - 1]?.kind === "children"
    );
  }

  private isJsxTagStart(): boolean {
    if (!this.isFunx) return false;
    if (this.peek() !== "<") return false;

    // `<T>(value: T) => ...` is a generic function, not a JSX tag. Check the
    // full prefix because `.funx` files otherwise tokenize the parameters as
    // JSX attributes.
    if (this.isGenericFunctionStart()) return false;

    // Followed by tag name start, or > for fragment
    const next = this.peekAheadCodePoint(1);
    if (!this.isAlpha(next) && next !== "_" && next !== ">") {
      return false;
    }

    // Disambiguate from comparison operator (<) and generics
    const prevToken =
      this.tokens.length > 0 ? this.tokens[this.tokens.length - 1] : null;
    if (!prevToken) {
      return true;
    }

    const exprEndingTokens = new Set<TokenType>([
      TokenType.IDENTIFIER,
      TokenType.UPPER_IDENTIFIER,
      TokenType.NUMBER,
      TokenType.REGEX,
      TokenType.STRING,
      TokenType.STRING_PART,
      TokenType.INTERPOLATION_END,
      TokenType.TEMPLATE_STRING,
      TokenType.TEMPLATE_PART,
      TokenType.RPAREN,
      TokenType.RBRACKET,
      TokenType.RBRACE,
      TokenType.TRUE,
      TokenType.FALSE,
      TokenType.UNDERSCORE,
    ]);

    if (exprEndingTokens.has(prevToken.type)) {
      return false;
    }

    return true;
  }

  private advanceWhitespaceNewline(): void {
    if (this.peek() === "\r") this.advance();
    if (this.peek() === "\n") this.advance();
    this.line++;
    this.column = 1;
    this.atLineStart = true;
  }

  private readJsxChildren(): void {
    const char = this.peek();

    if (char === "<") {
      if (this.matchAhead("</")) {
        this.emitToken(TokenType.JSX_CLOSING_TAG_OPEN, "</", 2);
        this.jsxStack.push({ kind: "closing_tag", hasTagName: false });
      } else {
        this.emitToken(TokenType.JSX_TAG_OPEN, "<", 1);
        this.jsxStack.push({ kind: "tag", hasTagName: false });
      }
      return;
    }

    if (char === "{") {
      this.emitToken(TokenType.LBRACE, "{", 1);
      this.braceStack.push("jsx_expr");
      this.jsxStack.push({ kind: "expr" });
      return;
    }

    const startPos = this.currentPosition();
    let text = "";
    while (!this.isAtEnd() && this.peek() !== "<" && this.peek() !== "{") {
      const c = this.advance();
      if (c === "\r") {
        if (this.peek() === "\n") {
          this.advance();
        }
        this.line++;
        this.column = 1;
        text += "\n";
      } else if (c === "\n") {
        this.line++;
        this.column = 1;
        text += "\n";
      } else {
        text += c;
      }
    }

    if (text.length > 0) {
      this.tokens.push({
        type: TokenType.JSX_TEXT,
        value: text,
        span: { start: startPos, end: this.currentPosition() },
      });
    }
  }

  private readJsxTag(top: {
    kind: "tag" | "closing_tag" | "children" | "expr";
    hasTagName?: boolean;
  }): void {
    const char = this.peek();

    // Whitespace (inline)
    if (char === " " || char === "\t") {
      this.advance();
      return;
    }

    // Newlines within tags
    if (char === "\r" || char === "\n") {
      this.advanceWhitespaceNewline();
      return;
    }

    // Comments within tags
    if (this.matchAhead("//")) {
      this.skipComment();
      return;
    }

    // Named tags and fragments share the same transition on '>'.
    if (char === ">") {
      this.emitToken(TokenType.JSX_TAG_CLOSE, ">", 1);
      if (top.kind === "tag") {
        top.kind = "children";
      } else {
        this.jsxStack.pop();
        if (this.jsxStack[this.jsxStack.length - 1]?.kind === "children") {
          this.jsxStack.pop();
        }
      }
      return;
    }

    // Tag name
    if (!top.hasTagName) {
      const codePoint = this.peekCodePoint();
      if (this.isAlpha(codePoint) || codePoint === "_") {
        const startPos = this.currentPosition();
        let name = "";
        while (!this.isAtEnd()) {
          const next = this.peekCodePoint();
          if (!this.isAlphaNumeric(next) && next !== "_" && next !== "-") break;
          name += this.advanceCodePoint();
        }
        top.hasTagName = true;
        const type = this.isUpperIdentifierStart(name)
          ? TokenType.UPPER_IDENTIFIER
          : TokenType.IDENTIFIER;
        this.tokens.push({
          type,
          value: name,
          span: { start: startPos, end: this.currentPosition() },
        });
        return;
      }

      const prefix = top.kind === "closing_tag" ? "</" : "<";
      throw new LexerError(
        `Expected tag name after '${prefix}', found '${char}'`,
        this.currentSpan(1),
      );
    }

    // Member access in tag name (e.g. <Namespace.Component />)
    if (char === ".") {
      this.emitToken(TokenType.DOT, ".", 1);
      top.hasTagName = false;
      return;
    }

    // Self-closing slash close: '/>'
    if (this.matchAhead("/>")) {
      this.emitToken(TokenType.JSX_SLASH_CLOSE, "/>", 2);
      this.jsxStack.pop();
      return;
    }

    // Equals: '='
    if (char === "=") {
      this.emitToken(TokenType.EQ, "=", 1);
      return;
    }

    // String attribute value: '"..."'
    if (char === '"') {
      this.scanStringSegment(false);
      return;
    }

    // Embedded expression attribute value: '{...}'
    if (char === "{") {
      this.emitToken(TokenType.LBRACE, "{", 1);
      this.braceStack.push("jsx_expr");
      this.jsxStack.push({ kind: "expr" });
      return;
    }

    // Attribute name
    const codePoint = this.peekCodePoint();
    if (this.isAlpha(codePoint) || codePoint === "_" || codePoint === "-") {
      const startPos = this.currentPosition();
      let attrName = "";
      while (!this.isAtEnd()) {
        const next = this.peekCodePoint();
        if (
          !this.isAlphaNumeric(next) &&
          next !== "_" &&
          next !== "-" &&
          next !== ":"
        )
          break;
        attrName += this.advanceCodePoint();
      }
      this.tokens.push({
        type: TokenType.JSX_ATTRIBUTE_NAME,
        value: attrName,
        span: { start: startPos, end: this.currentPosition() },
      });
      return;
    }

    throw new LexerError(
      `Unexpected character '${char}' in JSX tag`,
      this.currentSpan(1),
    );
  }
}
