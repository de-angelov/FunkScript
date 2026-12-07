import type { Expression } from "../ast/types.js";
import { TokenType } from "../lexer/tokens.js";
import { ParseError } from "./errors.js";
import type { Parser } from "./parser.js";

export class OperatorParser {
  constructor(private readonly ctx: Parser) {}

  public parseLogicalOr(): Expression {
    let expr = this.parseLogicalAnd();
    while (this.ctx.matchContinuation(TokenType.OR)) {
      this.ctx.skipContinuationLayout();
      const right = this.parseLogicalAnd();
      expr = {
        kind: "BinaryExpression",
        operator: "or",
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseLogicalAnd(): Expression {
    let expr = this.parseEquality();
    while (this.ctx.matchContinuation(TokenType.AND)) {
      this.ctx.skipContinuationLayout();
      const right = this.parseEquality();
      expr = {
        kind: "BinaryExpression",
        operator: "and",
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private isPrimitiveLiteral(expr: Expression): boolean {
    if (
      expr.kind === "NumberLiteral" ||
      expr.kind === "StringLiteral" ||
      expr.kind === "BooleanLiteral"
    ) {
      return true;
    }
    if (
      expr.kind === "UnaryExpression" &&
      this.isPrimitiveLiteral(expr.argument)
    ) {
      return true;
    }
    if (expr.kind === "BinaryExpression") {
      return true;
    }
    return false;
  }

  private parseEquality(): Expression {
    let expr = this.parseComparison();
    while (
      this.ctx.matchContinuation(
        TokenType.VALUE_EQ,
        TokenType.VALUE_NEQ,
        TokenType.REF_EQ,
        TokenType.REF_NEQ,
      )
    ) {
      const opTok = this.ctx.previous();
      const op = opTok.value as "#=" | "#!" | "@=" | "@!";
      this.ctx.skipContinuationLayout();
      const right = this.parseComparison();
      if (op === "@=" || op === "@!") {
        if (this.isPrimitiveLiteral(expr) || this.isPrimitiveLiteral(right)) {
          throw new ParseError(
            `Reference identity operator '${op}' cannot be used with primitive values; use '#=' or '#!' for value equality`,
            opTok.span,
          );
        }
      }
      expr = {
        kind: "BinaryExpression",
        operator: op,
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseComparison(): Expression {
    let expr = this.parseAdditive();
    while (
      this.ctx.matchContinuation(
        TokenType.LT,
        TokenType.LTE,
        TokenType.GT,
        TokenType.GTE,
      )
    ) {
      const op = this.ctx.previous().value as "<" | "<=" | ">" | ">=";
      this.ctx.skipContinuationLayout();
      const right = this.parseAdditive();
      expr = {
        kind: "BinaryExpression",
        operator: op,
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseAdditive(): Expression {
    let expr = this.parseMultiplicative();
    while (this.ctx.matchContinuation(TokenType.PLUS, TokenType.MINUS)) {
      const op = this.ctx.previous().value as "+" | "-";
      this.ctx.skipContinuationLayout();
      const right = this.parseMultiplicative();
      expr = {
        kind: "BinaryExpression",
        operator: op,
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseMultiplicative(): Expression {
    let expr = this.parseExponent();
    while (
      this.ctx.matchContinuation(
        TokenType.STAR,
        TokenType.SLASH,
        TokenType.PERCENT,
      )
    ) {
      const op = this.ctx.previous().value as "*" | "/" | "%";
      this.ctx.skipContinuationLayout();
      const right = this.parseExponent();
      expr = {
        kind: "BinaryExpression",
        operator: op,
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseExponent(): Expression {
    let expr = this.parseUnary();
    if (this.ctx.matchContinuation(TokenType.STARSTAR)) {
      this.ctx.skipContinuationLayout();
      const right = this.parseExponent(); // Right-associative
      expr = {
        kind: "BinaryExpression",
        operator: "**",
        left: expr,
        right,
        span: { start: expr.span.start, end: right.span.end },
      };
    }
    return expr;
  }

  private parseUnary(): Expression {
    if (this.ctx.match(TokenType.NOT, TokenType.MINUS)) {
      const start = this.ctx.previous().span.start;
      const op = this.ctx.previous().value as "not" | "-";
      const arg = this.parseUnary();
      return {
        kind: "UnaryExpression",
        operator: op,
        argument: arg,
        span: { start, end: arg.span.end },
      };
    }
    return this.ctx.parsePostfix();
  }
}
