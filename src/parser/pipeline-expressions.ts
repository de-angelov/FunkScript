import type { Expression } from "../ast/types.js";
import { TokenType } from "../lexer/tokens.js";
import { ParseError } from "./errors.js";
import type { Parser } from "./parser.js";

interface PipelineOperands {
  logical(): Expression;
  mut(): Expression;
  match(isCatch: boolean): Expression;
}

export function parsePipeline(
  ctx: Parser,
  parse: PipelineOperands,
): Expression {
  let expr = parse.logical();

  while (checkPipelinePipe(ctx)) {
    consumePipelinePipe(ctx);
    const deferred = ctx.previous().type === TokenType.THUNK_PIPE;
    ctx.skipContinuationLayout();
    const right = parsePipelineTarget(ctx, parse);
    if (
      deferred &&
      (right.kind === "MatchExpression" || right.kind === "MutBlockExpression")
    ) {
      throw new ParseError(
        "'|>>' requires a thunk-taking function",
        right.span,
      );
    }
    expr = {
      kind: "PipelineExpression",
      left: expr,
      right,
      deferred: deferred || undefined,
      span: { start: expr.span.start, end: right.span.end },
    };
  }

  return expr;
}

function checkPipelinePipe(ctx: Parser): boolean {
  if (ctx.check(TokenType.PIPE) || ctx.check(TokenType.THUNK_PIPE)) return true;
  if (ctx.check(TokenType.NEWLINE)) {
    let offset = 1;
    while (ctx.peekAhead(offset).type === TokenType.NEWLINE) offset++;
    if (
      ctx.peekAhead(offset).type === TokenType.PIPE ||
      ctx.peekAhead(offset).type === TokenType.THUNK_PIPE
    )
      return true;
  }
  return false;
}

function consumePipelinePipe(ctx: Parser): void {
  if (ctx.match(TokenType.PIPE, TokenType.THUNK_PIPE)) return;
  ctx.skipContinuationLayout();
  if (!ctx.match(TokenType.PIPE, TokenType.THUNK_PIPE)) {
    throw new ParseError("Expected '|>' or '|>>' in pipeline", ctx.peek().span);
  }
}

function parsePipelineTarget(ctx: Parser, parse: PipelineOperands): Expression {
  if (ctx.match(TokenType.MUT)) {
    return parse.mut();
  }
  if (ctx.match(TokenType.MATCH)) {
    return parse.match(false);
  }
  if (ctx.match(TokenType.CATCH)) {
    return parse.match(true);
  }
  return parse.logical();
}
