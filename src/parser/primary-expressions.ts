import type {
  ArrayExpression,
  Expression,
  Identifier,
  Parameter,
  RecordEntry,
  RecordExpression,
  ServiceLayerExpression,
  Span,
  UpperIdentifier,
} from "../ast/types.js";
import { TokenType } from "../lexer/tokens.js";
import { ParseError } from "./errors.js";
import type { Parser } from "./parser.js";

export function parsePostfix(ctx: Parser): Expression {
  let expr = parsePrimary(ctx);

  while (true) {
    if (
      ctx.check(TokenType.TEMPLATE_STRING) ||
      ctx.check(TokenType.TEMPLATE_PART)
    ) {
      const template = ctx.parseTemplateLiteral();
      expr = {
        kind: "TaggedTemplateExpression",
        tag: expr,
        template,
        span: { start: expr.span.start, end: template.span.end },
      };
    } else if (
      ctx.check(TokenType.LT) &&
      ctx.isTypeArgumentListBeforeTemplate()
    ) {
      const typeArgs = ctx.parseTypeArguments();
      const template = ctx.parseTemplateLiteral();
      expr = {
        kind: "TaggedTemplateExpression",
        tag: expr,
        typeArguments: typeArgs,
        template,
        span: { start: expr.span.start, end: template.span.end },
      };
    } else if (ctx.match(TokenType.LPAREN)) {
      const { args, end } = ctx.withCallArgContext(() => {
        ctx.skipLayoutTokens();
        const parsedArgs: Expression[] = [];
        if (!ctx.check(TokenType.RPAREN)) {
          do {
            ctx.skipLayoutTokens();
            if (ctx.check(TokenType.RPAREN)) break;
            if (ctx.match(TokenType.DOTDOTDOT)) {
              const dotSpan = ctx.previous().span;
              const arg = ctx.parseExpression();
              parsedArgs.push({
                kind: "SpreadElement",
                argument: arg,
                span: { start: dotSpan.start, end: arg.span.end },
              });
            } else {
              parsedArgs.push(ctx.parseExpression());
            }
            ctx.skipLayoutTokens();
          } while (ctx.match(TokenType.COMMA) && !ctx.check(TokenType.RPAREN));
        }
        ctx.skipLayoutTokens();
        const closeEnd = ctx.consume(
          TokenType.RPAREN,
          "Expected ')' after call arguments",
        ).span.end;
        return { args: parsedArgs, end: closeEnd };
      });
      expr = {
        kind: "CallExpression",
        callee: expr,
        args,
        span: { start: expr.span.start, end },
      };
    } else if (ctx.matchContinuation(TokenType.DOT)) {
      ctx.skipContinuationLayout();
      const prop = ctx.parsePropertyIdentifier();
      expr = {
        kind: "MemberExpression",
        object: expr,
        property: prop,
        span: { start: expr.span.start, end: prop.span.end },
      };
    } else if (
      (expr.kind === "Identifier" ||
        expr.kind === "UpperIdentifier" ||
        expr.kind === "MemberExpression") &&
      ctx.check(TokenType.LBRACE) &&
      ctx.peek().span.start.line === expr.span.end.line
    ) {
      expr = parseServiceLayer(ctx, expr);
    } else if (
      ctx.check(TokenType.LBRACKET) &&
      ctx.peek().span.start.line === expr.span.end.line
    ) {
      ctx.advance();
      const index = ctx.parseExpression();
      const end = ctx.consume(TokenType.RBRACKET, "Expected ']' after index")
        .span.end;
      expr = {
        kind: "IndexExpression",
        object: expr,
        index,
        span: { start: expr.span.start, end },
      };
    } else {
      break;
    }
  }

  return expr;
}

export function parsePrimary(ctx: Parser): Expression {
  if (ctx.parsingBraceEffect && ctx.isAtEnd()) {
    throw new ParseError("Expected '}' to close effect block", ctx.peek().span);
  }
  // 0. Generic function expression: <A>(value: A) => ...
  if (ctx.check(TokenType.LT) && ctx.isGenericCallableStart()) {
    return ctx.parseGenericFunctionExpression();
  }

  // 1. JSX Element: <tag ...> or <tag ... />
  if (ctx.check(TokenType.JSX_TAG_OPEN)) {
    return ctx.parseJsxElement();
  }

  // 1. Placeholder _
  if (ctx.match(TokenType.UNDERSCORE)) {
    return {
      kind: "Placeholder",
      span: ctx.previous().span,
    };
  }

  // 2. Typed hole ???
  if (ctx.match(TokenType.TYPED_HOLE)) {
    const start = ctx.previous().span.start;
    let label: string | undefined;
    if (ctx.check(TokenType.STRING)) {
      label = ctx
        .parseStringLiteral()
        .parts.map((p) => (p.kind === "StringRawPart" ? p.value : ""))
        .join("");
    }
    return {
      kind: "TypedHole",
      label,
      span: { start, end: ctx.previous().span.end },
    };
  }

  // 3. Literals
  if (ctx.match(TokenType.REGEX)) {
    const tok = ctx.previous();
    return { kind: "RegexLiteral", raw: tok.value, span: tok.span };
  }
  if (ctx.match(TokenType.NUMBER)) {
    const tok = ctx.previous();
    return {
      kind: "NumberLiteral",
      value: parseFloat(tok.value.replaceAll("_", "")),
      raw: tok.value,
      span: tok.span,
    };
  }
  if (
    ctx.check(TokenType.STRING) ||
    ctx.check(TokenType.STRING_PART) ||
    ctx.check(TokenType.INTERPOLATION_START)
  ) {
    return ctx.parseStringLiteral();
  }
  if (
    ctx.check(TokenType.TEMPLATE_STRING) ||
    ctx.check(TokenType.TEMPLATE_PART)
  ) {
    return ctx.parseTemplateLiteral();
  }
  if (ctx.match(TokenType.TRUE)) {
    return {
      kind: "BooleanLiteral",
      value: true,
      span: ctx.previous().span,
    };
  }
  if (ctx.match(TokenType.FALSE)) {
    return {
      kind: "BooleanLiteral",
      value: false,
      span: ctx.previous().span,
    };
  }

  // 4. Identifiers & Constructors
  if (ctx.match(TokenType.UPPER_IDENTIFIER)) {
    return {
      kind: "UpperIdentifier",
      name: ctx.previous().value,
      span: ctx.previous().span,
    };
  }
  if (ctx.match(TokenType.IDENTIFIER)) {
    return {
      kind: "Identifier",
      name: ctx.previous().value,
      span: ctx.previous().span,
    };
  }

  // 5. Parenthesized expression or arrow function
  if (ctx.match(TokenType.LPAREN)) return parseParenthesizedExpression(ctx);

  // 6. Zero-argument function: => body
  if (ctx.match(TokenType.ARROW)) {
    const start = ctx.previous().span.start;
    const body = ctx.parseFunctionBody(true);
    return {
      kind: "FunctionExpression",
      params: [],
      body,
      span: { start, end: body.span.end },
    };
  }

  // 7. Record Literal: { ... }
  if (ctx.check(TokenType.LBRACE)) {
    return parseRecordLiteral(ctx);
  }

  // 8. Array Literal: [ ... ]
  if (ctx.check(TokenType.LBRACKET)) {
    return parseArrayLiteral(ctx);
  }

  // 9. Match / Catch Expression: match ... / catch ...
  if (ctx.match(TokenType.MATCH)) {
    return ctx.parseMatchExpression();
  }
  if (ctx.match(TokenType.CATCH)) {
    return ctx.parseMatchExpression(false, true);
  }

  // 10. Effect Block: effect ...
  if (ctx.match(TokenType.EFFECT)) {
    return ctx.parseEffectBlock();
  }

  // 10b. Par Block: par ...
  if (ctx.match(TokenType.PAR)) {
    return ctx.parseParBlock();
  }

  // 10c. Inline Anonymous Schema Expression: schema { ... } / schema Type
  if (ctx.match(TokenType.SCHEMA)) {
    const start = ctx.previous().span.start;
    if (ctx.check(TokenType.LBRACE)) {
      const record = ctx.parseRecordSchema();
      return {
        kind: "SchemaExpression",
        body: record,
        span: { start, end: record.span.end },
      };
    }
    const typeNode = ctx.parseTypeNode();
    return {
      kind: "SchemaExpression",
      body: typeNode,
      span: { start, end: typeNode.span.end },
    };
  }

  // 11. JS Expression or bare 'js' pipeline stage
  if (ctx.match(TokenType.JS)) {
    const start = ctx.previous().span.start;
    if (
      ctx.isAtEnd() ||
      ctx.check(TokenType.NEWLINE) ||
      ctx.check(TokenType.EOF) ||
      ctx.check(TokenType.DEDENT) ||
      ctx.check(TokenType.RPAREN)
    ) {
      return {
        kind: "Identifier",
        name: "js",
        span: ctx.previous().span,
      };
    }
    if (ctx.match(TokenType.DOT)) {
      throw new ParseError(
        "FunkScript has no 'js.try'; use 'js <expr>' (or '<- js <expr>') directly.",
        ctx.previous().span,
      );
    }
    const inner = ctx.parseExpression();
    return {
      kind: "JsExpression",
      expression: inner,
      span: { start, end: inner.span.end },
    };
  }

  // 12. TS escape hatch: ts { raw TypeScript expression }
  if (ctx.match(TokenType.TS)) {
    const start = ctx.previous().span.start;
    const code = ctx.consumeTsCode();
    return {
      kind: "TsEscapeExpression",
      code: code.value,
      span: { start, end: code.span.end },
    };
  }

  throw new ParseError(
    `Unexpected token '${ctx.peek().value}' (${ctx.peek().type})`,
    ctx.peek().span,
  );
}

function parseParenthesizedExpression(ctx: Parser): Expression {
  const start = ctx.previous().span.start;
  return ctx.withNewlineContinuation(() => {
    ctx.skipContinuationLayout();
    if (ctx.match(TokenType.RPAREN)) {
      const { returnType, arrowConsumed } =
        ctx.parseOptionalReturnTypeWithArrow();
      if (arrowConsumed || ctx.match(TokenType.ARROW)) {
        const body = ctx.parseFunctionBody(true);
        return {
          kind: "FunctionExpression",
          params: [],
          returnType,
          body,
          span: { start, end: body.span.end },
        };
      }
      throw new ParseError(
        "Empty parentheses '()' must be followed by '=>'",
        ctx.previous().span,
      );
    }

    // Check if this looks like function params (param: Type, ...) => or (...rest) =>
    let firstIsRest = false;
    let firstDotSpan: Span | undefined;
    if (ctx.match(TokenType.DOTDOTDOT)) {
      firstIsRest = true;
      firstDotSpan = ctx.previous().span;
    }

    const firstExpr = firstIsRest
      ? ctx.parseIdentifier()
      : ctx.parseExpression();
    ctx.skipContinuationLayout();

    if (
      firstIsRest ||
      ctx.check(TokenType.COLON) ||
      ctx.check(TokenType.COMMA) ||
      ctx.check(TokenType.QUESTION) ||
      ctx.check(TokenType.EQ)
    ) {
      const firstTarget = ctx.expressionToBindingTarget(firstExpr);
      if (!firstTarget)
        throw new ParseError(
          "Expected a parameter name or pattern",
          firstExpr.span,
        );
      const firstParam = ctx.parseValueParameter(
        firstTarget,
        true,
        firstIsRest,
      );
      if (firstDotSpan) {
        firstParam.span = {
          start: firstDotSpan.start,
          end: firstParam.span.end,
        };
      }
      const params: Parameter[] = [firstParam];
      while (ctx.matchContinuation(TokenType.COMMA)) {
        ctx.skipContinuationLayout();
        if (ctx.check(TokenType.RPAREN)) break;
        const {
          name,
          isRest,
          start: parameterStart,
        } = ctx.parseParameterTarget();
        const p = ctx.parseValueParameter(name, true, isRest);
        if (isRest) p.span = { start: parameterStart, end: p.span.end };
        params.push(p);
      }

      ctx.skipContinuationLayout();
      ctx.consume(TokenType.RPAREN, "Expected ')' after parameters");
      ctx.validateValueParameters(params);
      const { returnType, arrowConsumed } =
        ctx.parseOptionalReturnTypeWithArrow();
      if (!arrowConsumed && !ctx.match(TokenType.ARROW)) {
        throw new ParseError("Expected '=>' after parameters", ctx.peek().span);
      }
      const body = ctx.parseFunctionBody(true);
      return {
        kind: "FunctionExpression",
        params,
        returnType,
        body,
        span: { start, end: body.span.end },
      };
    }

    ctx.skipContinuationLayout();
    ctx.consume(TokenType.RPAREN, "Expected ')' after expression");

    const { returnType: singleReturnType, arrowConsumed } =
      ctx.parseOptionalReturnTypeWithArrow();

    if (arrowConsumed || ctx.match(TokenType.ARROW)) {
      const body = ctx.parseFunctionBody(true);
      const paramTarget = ctx.expressionToBindingTarget(firstExpr);
      if (!paramTarget)
        throw new ParseError(
          "Expected parameter name or pattern",
          firstExpr.span,
        );
      return {
        kind: "FunctionExpression",
        params: [
          { kind: "Parameter", name: paramTarget, span: firstExpr.span },
        ],
        returnType: singleReturnType,
        body,
        span: { start, end: body.span.end },
      };
    }

    return firstExpr;
  });
}

function parseServiceLayer(
  ctx: Parser,
  service: ServiceLayerExpression["service"],
): ServiceLayerExpression {
  const brace = ctx.current;
  ctx.advance();
  ctx.skipNewlines();
  const indented = ctx.match(TokenType.INDENT);
  if (
    ctx.check(TokenType.EFFECT) &&
    (ctx.peekAhead(1).type === TokenType.LBRACE ||
      ctx.peekAhead(1).type === TokenType.LPAREN)
  ) {
    ctx.advance();
    const implementation = ctx.parseEffectBlock();
    // Layer.effect owns the scope in which this implementation is built.
    implementation.unscoped = true;
    ctx.skipNewlines();
    if (indented)
      ctx.consume(
        TokenType.DEDENT,
        "Expected unindent after service layer effect",
      );
    ctx.skipNewlines();
    const end = ctx.consume(
      TokenType.RBRACE,
      "Expected '}' after service layer effect",
    ).span.end;
    return {
      kind: "ServiceLayerExpression",
      service,
      implementation,
      span: { start: service.span.start, end },
    };
  }
  ctx.current = brace;
  const implementation = parseRecordLiteral(ctx);
  return {
    kind: "ServiceLayerExpression",
    service,
    implementation,
    span: { start: service.span.start, end: implementation.span.end },
  };
}

export function parseRecordLiteral(ctx: Parser): RecordExpression {
  return ctx.withoutCallArgContext(() => {
    const start = ctx.consume(TokenType.LBRACE, "Expected '{'").span.start;
    const entries: RecordEntry[] = [];

    ctx.skipNewlines();
    const hasIndent = ctx.match(TokenType.INDENT);

    while (
      !ctx.check(TokenType.RBRACE) &&
      !ctx.check(TokenType.DEDENT) &&
      !ctx.isAtEnd()
    ) {
      ctx.skipNewlines();
      if (ctx.check(TokenType.RBRACE) || ctx.check(TokenType.DEDENT)) break;

      if (ctx.match(TokenType.DOTDOTDOT)) {
        const start = ctx.previous().span.start;
        const arg = ctx.parseExpression();
        entries.push({
          kind: "SpreadEntry",
          argument: arg,
          span: { start, end: arg.span.end },
        });
      } else {
        const firstId: Identifier = ctx.parseRecordKeyIdentifier();
        if (ctx.match(TokenType.DOT)) {
          // Dot-path entry: address.city: "Paris"
          const path: (Identifier | UpperIdentifier)[] = [firstId];
          do {
            path.push(ctx.parsePropertyIdentifier());
          } while (ctx.match(TokenType.DOT));

          ctx.consume(TokenType.COLON, "Expected ':' after dot-path");
          const val = ctx.parseExpression();
          entries.push({
            kind: "DotPathEntry",
            path,
            value: val,
            span: { start: firstId.span.start, end: val.span.end },
          });
        } else if (ctx.match(TokenType.COLON)) {
          const val = ctx.parseExpression();
          entries.push({
            kind: "FieldEntry",
            key: firstId,
            value: val,
            span: { start: firstId.span.start, end: val.span.end },
          });
        } else {
          // Shorthand { x }
          entries.push({
            kind: "ShorthandEntry",
            key: firstId,
            span: firstId.span,
          });
        }
      }

      ctx.match(TokenType.COMMA);
      ctx.skipNewlines();
    }

    if (hasIndent) {
      ctx.consume(TokenType.DEDENT, "Expected unindent in record literal");
    }
    ctx.skipNewlines();
    const end = ctx.consume(TokenType.RBRACE, "Expected '}'").span.end;

    return {
      kind: "RecordExpression",
      entries,
      span: { start, end },
    };
  });
}

function parseArrayLiteral(ctx: Parser): ArrayExpression {
  return ctx.withoutCallArgContext(() => {
    const start = ctx.consume(TokenType.LBRACKET, "Expected '['").span.start;
    const elements: Expression[] = [];

    ctx.skipNewlines();
    while (!ctx.isAtEnd() && !ctx.check(TokenType.RBRACKET)) {
      if (elements.length > 0) {
        const before = ctx.current;
        ctx.skipNewlines();
        const separatedByNewline = ctx.current > before;
        if (ctx.check(TokenType.RBRACKET)) break;
        if (ctx.match(TokenType.COMMA)) {
          ctx.skipNewlines();
          if (ctx.check(TokenType.RBRACKET)) break;
        } else if (!separatedByNewline) {
          throw new ParseError(
            "Expected ',' or a newline between array elements",
            ctx.peek().span,
          );
        }
      }
      if (ctx.match(TokenType.DOTDOTDOT)) {
        const dotSpan = ctx.previous().span;
        const element = ctx.parseExpression();
        elements.push({
          kind: "SpreadElement",
          argument: element,
          span: { start: dotSpan.start, end: element.span.end },
        });
      } else {
        elements.push(ctx.parseExpression());
      }
    }

    const end = ctx.consume(TokenType.RBRACKET, "Expected ']'").span.end;

    return {
      kind: "ArrayExpression",
      elements,
      span: { start, end },
    };
  });
}

// --- Match & Patterns ---
