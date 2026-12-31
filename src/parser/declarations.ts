import { isJSNullishType } from "../ast/fields.js";
import type {
  BindingDeclaration,
  BindingTarget,
  ErrorDeclaration,
  ErrorField,
  ExportDefaultDeclaration,
  ExportFromDeclaration,
  Expression,
  Identifier,
  ImportDeclaration,
  ImportSpecifier,
  Position,
  RecordFieldSchema,
  RecordSchema,
  SchemaBody,
  SchemaDeclaration,
  ServiceDeclaration,
  ServiceMember,
  StringLiteral,
  Span,
  StructuralUnionSchema,
  TaggedUnionSchema,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
  UpperIdentifier,
  VariantDeclaration,
  VariantField,
} from "../ast/types.js";
import { TokenType } from "../lexer/tokens.js";
import { checkTailrec } from "./tailrec.js";
import { ParseError } from "./errors.js";
import type { Parser } from "./parser.js";

export type DeclarationParserContext = Parser;

export function parseTopLevelDeclaration(
  ctx: DeclarationParserContext,
): TopLevelDeclaration {
  if (ctx.match(TokenType.EXPORT)) {
    const exportStart = ctx.previous().span.start;
    if (ctx.match(TokenType.DEFAULT)) {
      return parseExportDefaultDeclaration(ctx, exportStart);
    }
    if (isExportFrom(ctx)) return parseExportFrom(ctx, exportStart);
    const isJs = ctx.match(TokenType.JS);
    if (!isJs && ctx.match(TokenType.TS)) {
      const tsToken = ctx.previous();
      if (ctx.check(TokenType.SCHEMA)) {
        throw removedTsSchemaSyntax("ts schema Name = Type", tsToken.span);
      }
      throw new ParseError(
        "Expected 'schema' after 'export ts'",
        ctx.peek().span,
      );
    }
    const decl = parseDeclaration(ctx, isJs);
    if (
      decl.kind !== "SchemaDeclaration" &&
      decl.kind !== "ErrorDeclaration" &&
      decl.kind !== "ServiceDeclaration" &&
      decl.kind !== "BindingDeclaration"
    ) {
      throw new ParseError("Invalid declaration for export", decl.span);
    }
    return {
      kind: "ExportDeclaration",
      declaration: decl,
      span: { start: exportStart, end: decl.span.end },
    };
  }
  return parseDeclaration(ctx);
}

export function isExportFrom(ctx: DeclarationParserContext): boolean {
  let offset =
    ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "type" ? 1 : 0;
  if (ctx.peekAhead(offset).type !== TokenType.LBRACE) return false;
  while (
    ctx.peekAhead(offset).type !== TokenType.RBRACE &&
    ctx.peekAhead(offset).type !== TokenType.NEWLINE &&
    ctx.peekAhead(offset).type !== TokenType.EOF
  )
    offset++;
  return (
    ctx.peekAhead(offset).type === TokenType.RBRACE &&
    ctx.peekAhead(offset + 1).type === TokenType.FROM
  );
}

export function parseExportFrom(
  ctx: DeclarationParserContext,
  start: Position,
): ExportFromDeclaration {
  const isTypeOnly =
    ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "type";
  if (isTypeOnly) ctx.advance();
  ctx.consume(TokenType.LBRACE, "Expected '{' in re-export");
  const specifiers: ImportSpecifier[] = [];
  if (!ctx.check(TokenType.RBRACE)) {
    do {
      let specTypeOnly = false;
      if (
        !isTypeOnly &&
        ctx.check(TokenType.IDENTIFIER) &&
        ctx.peek().value === "type" &&
        ctx.peekAhead(1).type !== TokenType.COMMA &&
        ctx.peekAhead(1).type !== TokenType.RBRACE &&
        ctx.peekAhead(1).value !== "as"
      ) {
        ctx.advance();
        specTypeOnly = true;
      }
      const imported = ctx.parseAnyIdentifier();
      let local = imported;
      if (ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "as") {
        ctx.advance();
        local = ctx.parseAnyIdentifier();
      }
      specifiers.push({
        kind: "ImportSpecifier",
        imported,
        local,
        isTypeOnly: specTypeOnly,
        span: { start: imported.span.start, end: local.span.end },
      });
    } while (ctx.match(TokenType.COMMA) && !ctx.check(TokenType.RBRACE));
  }
  ctx.consume(TokenType.RBRACE, "Expected '}' after re-export specifiers");
  ctx.consume(TokenType.FROM, "Expected 'from' after re-export specifiers");
  const source = parseImportSource(ctx);
  ctx.consumeNewlineOrEof("Expected newline after re-export");
  return {
    kind: "ExportFromDeclaration",
    isTypeOnly,
    specifiers,
    source,
    span: { start, end: source.span.end },
  };
}

export function parseExportDefaultDeclaration(
  ctx: DeclarationParserContext,
  start: Position,
): ExportDefaultDeclaration {
  if (ctx.hasDefaultExport) {
    throw new ParseError("Multiple default exports are not allowed", {
      start,
      end: ctx.previous().span.end,
    });
  }
  ctx.hasDefaultExport = true;
  let hasIndent = false;
  if (ctx.match(TokenType.NEWLINE)) {
    hasIndent = ctx.match(TokenType.INDENT);
  }
  const expression = ctx.parseExpression();
  if (hasIndent) {
    ctx.skipNewlines();
    if (!ctx.isAtEnd() && !ctx.check(TokenType.EOF)) {
      ctx.consume(TokenType.DEDENT, "Expected unindent after default export");
    }
  }
  ctx.consumeNewlineOrEof("Expected newline after default export");
  return {
    kind: "ExportDefaultDeclaration",
    expression,
    span: { start, end: expression.span.end },
  };
}

export function parseDeclaration(
  ctx: DeclarationParserContext,
  isJs = false,
): TopLevelDeclaration {
  if (ctx.check(TokenType.IMPORT)) {
    return parseImportDeclaration(ctx);
  }
  if (ctx.match(TokenType.AS)) {
    const start = ctx.previous().span.start;
    const code = ctx.consume(
      TokenType.AS_CODE,
      "Expected '{ ... }' after 'as'",
    );
    ctx.consumeNewlineOrEof("Expected newline after as declaration");
    return {
      kind: "AsDeclaration",
      code: code.value,
      codeStart: code.contentStart,
      span: { start, end: code.span.end },
    };
  }
  if (ctx.match(TokenType.TS)) {
    const tsToken = ctx.previous();
    if (ctx.check(TokenType.SCHEMA)) {
      throw removedTsSchemaSyntax("ts schema Name = Type", tsToken.span);
    }
    const start = tsToken.span.start;
    const code = ctx.consumeTsCode();
    ctx.consumeNewlineOrEof("Expected newline after ts declaration");
    return {
      kind: "TsEscapeDeclaration",
      code: code.value,
      span: { start, end: code.span.end },
    };
  }
  if (ctx.match(TokenType.JS)) {
    return parseBindingDeclaration(ctx, true);
  }
  if (ctx.check(TokenType.SCHEMA)) {
    return parseSchemaDeclaration(ctx);
  }
  if (ctx.check(TokenType.ERROR)) {
    return parseErrorDeclaration(ctx);
  }
  if (ctx.check(TokenType.SERVICE)) {
    return parseServiceDeclaration(ctx);
  }
  if (ctx.check(TokenType.WHEN)) {
    return ctx.parseWhenStatement();
  }
  // Only an imported adapter in a top-level binding can consume a type as its argument.
  if (
    !isJs &&
    ctx.check(TokenType.UPPER_IDENTIFIER) &&
    ctx.peekAhead(1).type === TokenType.EQ &&
    ctx.fromTsImports.size
  ) {
    let offset = 2;
    if (ctx.peekAhead(offset).type === TokenType.NEWLINE) {
      offset++;
      if (ctx.peekAhead(offset).type === TokenType.INDENT) offset++;
    }
    if (
      ctx.fromTsImports.has(ctx.peekAhead(offset).value) &&
      ctx.peekAhead(offset + 1).type === TokenType.LPAREN
    ) {
      return parseFromTsBinding(ctx);
    }
  }
  return parseBindingDeclaration(ctx, isJs);
}

export function parseImportDeclaration(
  ctx: DeclarationParserContext,
): ImportDeclaration {
  const start = ctx.consume(TokenType.IMPORT, "Expected 'import'").span.start;
  if (ctx.check(TokenType.STRING)) {
    const source = parseImportSource(ctx);
    ctx.consumeNewlineOrEof("Expected newline after import declaration");
    return {
      kind: "ImportDeclaration",
      isTypeOnly: false,
      isSideEffect: true,
      specifiers: [],
      source,
      span: { start, end: source.span.end },
    };
  }
  const isTypeOnly =
    ctx.check(TokenType.IDENTIFIER) &&
    ctx.peek().value === "type" &&
    ctx.peekAhead(1).type !== TokenType.FROM;
  if (isTypeOnly) ctx.advance();
  let defaultBinding: Identifier | UpperIdentifier | undefined;
  let namespaceBinding: Identifier | UpperIdentifier | undefined;
  const specifiers: ImportSpecifier[] = [];
  if (
    ctx.check(TokenType.IDENTIFIER) ||
    ctx.check(TokenType.UPPER_IDENTIFIER)
  ) {
    defaultBinding = ctx.parseAnyIdentifier();
    if (!ctx.match(TokenType.COMMA)) {
      ctx.consume(TokenType.FROM, "Expected 'from' after import binding");
      const source = parseImportSource(ctx);
      ctx.consumeNewlineOrEof("Expected newline after import declaration");
      return {
        kind: "ImportDeclaration",
        isTypeOnly,
        isSideEffect: false,
        defaultBinding,
        specifiers,
        source,
        span: { start, end: source.span.end },
      };
    }
  }
  if (ctx.match(TokenType.STAR)) {
    if (!(ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "as")) {
      throw new ParseError(
        "Expected 'as' after '*' in namespace import",
        ctx.peek().span,
      );
    }
    ctx.advance();
    namespaceBinding = ctx.parseAnyIdentifier();
  } else {
    ctx.consume(TokenType.LBRACE, "Expected '{' or '*' in import declaration");
    const skipImportWhitespace = () => {
      while (
        ctx.match(TokenType.NEWLINE) ||
        ctx.match(TokenType.INDENT) ||
        ctx.match(TokenType.DEDENT)
      ) {
        // Consume indentation tokens that only separate import specifiers.
      }
    };
    skipImportWhitespace();
    if (!ctx.check(TokenType.RBRACE)) {
      do {
        let specTypeOnly = false;
        if (
          ctx.check(TokenType.IDENTIFIER) &&
          ctx.peek().value === "type" &&
          ctx.peekAhead(1).type !== TokenType.COMMA &&
          ctx.peekAhead(1).type !== TokenType.RBRACE &&
          ctx.peekAhead(1).value !== "as"
        ) {
          ctx.advance();
          specTypeOnly = true;
          if (isTypeOnly)
            throw new ParseError(
              "A type-only import cannot contain a type-only specifier",
              ctx.previous().span,
            );
        }
        let importedId: Identifier | UpperIdentifier;
        if (ctx.match(TokenType.DEFAULT)) {
          const token = ctx.previous();
          importedId = {
            kind: "Identifier",
            name: token.value,
            span: token.span,
          };
        } else importedId = ctx.parseAnyIdentifier();
        let localId = importedId;
        if (ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "as") {
          ctx.advance();
          localId = ctx.parseAnyIdentifier();
        } else if (importedId.name === "default") {
          throw new ParseError(
            "A default import specifier requires an alias",
            importedId.span,
          );
        }
        specifiers.push({
          kind: "ImportSpecifier",
          isTypeOnly: specTypeOnly,
          imported: importedId,
          local: localId,
          span: { start: importedId.span.start, end: localId.span.end },
        });
        // Keep the newline as a recovery boundary if the next token cannot
        // continue the import; it may start another top-level declaration.
        let lookahead = 0;
        while (
          ctx.peekAhead(lookahead).type === TokenType.NEWLINE ||
          ctx.peekAhead(lookahead).type === TokenType.INDENT ||
          ctx.peekAhead(lookahead).type === TokenType.DEDENT
        )
          lookahead++;
        if (
          ctx.peekAhead(lookahead).type === TokenType.COMMA ||
          ctx.peekAhead(lookahead).type === TokenType.RBRACE
        )
          skipImportWhitespace();
        if (!ctx.match(TokenType.COMMA)) break;
        skipImportWhitespace();
      } while (!ctx.check(TokenType.RBRACE));
    }
    ctx.consume(TokenType.RBRACE, "Expected '}' after import specifiers");
  }
  ctx.consume(TokenType.FROM, "Expected 'from' after import specifiers");
  const source = parseImportSource(ctx);
  ctx.consumeNewlineOrEof("Expected newline after import declaration");
  if (!isTypeOnly && source.raw.slice(1, -1) === "funkscript/schema") {
    for (const spec of specifiers) {
      if (!spec.isTypeOnly && spec.imported.name === "fromTs") {
        ctx.fromTsImports.add(spec.local.name);
      }
    }
  }
  return {
    kind: "ImportDeclaration",
    isTypeOnly,
    isSideEffect: false,
    defaultBinding,
    namespaceBinding,
    specifiers,
    source,
    span: { start, end: source.span.end },
  };
}

export function parseImportSource(
  ctx: DeclarationParserContext,
): StringLiteral {
  if (!ctx.check(TokenType.STRING)) {
    throw new ParseError(
      "Expected a non-interpolated string module specifier",
      ctx.peek().span,
    );
  }
  return ctx.parseStringLiteral();
}

interface DeclarationHeader {
  start: Position;
  id: UpperIdentifier;
  typeParams?: TypeParameter[] | undefined;
  customTag?: StringLiteral | undefined;
  hasEquals: boolean;
}

/**
 * Shared header for `schema`, `error`, and `service`:
 * `keyword Name[<T>] ["tag"] =`. Callers that need a custom diagnostic for a
 * missing `=` pass `requireEquals: false` and validate `hasEquals` themselves.
 */
function parseDeclarationHeader(
  ctx: DeclarationParserContext,
  keyword: TokenType.SCHEMA | TokenType.ERROR | TokenType.SERVICE,
  options: {
    start?: Position;
    customTag?: boolean;
    requireEquals?: boolean;
  } = {},
): DeclarationHeader {
  const keywordName =
    keyword === TokenType.SCHEMA
      ? "schema"
      : keyword === TokenType.ERROR
        ? "error"
        : "service";
  const token = ctx.consume(keyword, `Expected '${keywordName}'`);
  const start = options.start ?? token.span.start;
  const id = ctx.parseUpperIdentifier();

  let typeParams: TypeParameter[] | undefined;
  if (ctx.check(TokenType.LT)) {
    typeParams = ctx.parseTypeParameters();
  }

  let customTag: StringLiteral | undefined;
  if (options.customTag && ctx.check(TokenType.STRING)) {
    customTag = ctx.parseStringLiteral();
  }

  let hasEquals = false;
  if (options.requireEquals) {
    ctx.consume(TokenType.EQ, `Expected '=' after ${keywordName} name`);
    hasEquals = true;
  } else {
    hasEquals = ctx.match(TokenType.EQ);
  }

  return { start, id, typeParams, customTag, hasEquals };
}

export function parseSchemaDeclaration(
  ctx: DeclarationParserContext,
): SchemaDeclaration {
  const header = parseDeclarationHeader(ctx, TokenType.SCHEMA, {
    requireEquals: true,
  });
  const body = parseSchemaBody(ctx);
  ctx.consumeNewlineOrEof("Expected newline after schema declaration");

  return {
    kind: "SchemaDeclaration",
    id: header.id,
    typeParams: header.typeParams,
    body,
    span: { start: header.start, end: body.span.end },
  };
}

function removedTsSchemaSyntax(spelling: string, span: Span): ParseError {
  return new ParseError(
    `Legacy \`${spelling}\` syntax was removed. Use \`Name = fromTs(Type)\` with \`import { fromTs } from "funkscript/schema"\`.`,
    span,
  );
}

function parseFromTsBinding(ctx: DeclarationParserContext): SchemaDeclaration {
  const id = ctx.parseUpperIdentifier();
  ctx.consume(TokenType.EQ, "Expected '=' after schema name");
  const indented = ctx.match(TokenType.NEWLINE) && ctx.match(TokenType.INDENT);
  const adapter = ctx.advance();
  ctx.consume(TokenType.LPAREN, "Expected '(' after schema adapter");
  const typeNode = ctx.parseTypeNode();
  const end = ctx.consume(
    TokenType.RPAREN,
    "Expected ')' after TypeScript type",
  ).span.end;
  if (indented) {
    ctx.skipNewlines();
    if (!ctx.isAtEnd())
      ctx.consume(TokenType.DEDENT, "Expected unindent after schema");
  }
  ctx.consumeNewlineOrEof("Expected newline after schema declaration");
  return {
    kind: "SchemaDeclaration",
    id,
    body: {
      kind: "ImportedTsSchema",
      adapterName: adapter.value,
      typeNode,
      span: { start: adapter.span.start, end },
    },
    span: { start: id.span.start, end },
  };
}

function isFromTs(ctx: DeclarationParserContext): boolean {
  return ctx.check(TokenType.IDENTIFIER) && ctx.peek().value === "fromTs";
}

function isSchemaExpressionStart(ctx: DeclarationParserContext): boolean {
  let offset = 0;
  if (ctx.peekAhead(offset).type === TokenType.INDENT) offset++;
  const first = ctx.peekAhead(offset);
  if (
    first.type !== TokenType.IDENTIFIER &&
    first.type !== TokenType.UPPER_IDENTIFIER
  ) {
    return false;
  }
  if (first.type === TokenType.IDENTIFIER && first.value === "typeof") {
    return false;
  }
  offset++;
  while (ctx.peekAhead(offset).type === TokenType.DOT) {
    const member = ctx.peekAhead(offset + 1);
    if (
      member.type === TokenType.EOF ||
      member.type === TokenType.NEWLINE ||
      member.type === TokenType.DEDENT ||
      member.type === TokenType.INDENT
    ) {
      return false;
    }
    offset += 2;
  }
  if (ctx.peekAhead(offset).type === TokenType.LT) {
    let depth = 0;
    while (true) {
      const token = ctx.peekAhead(offset);
      if (
        token.type === TokenType.EOF ||
        token.type === TokenType.NEWLINE ||
        token.type === TokenType.DEDENT ||
        token.type === TokenType.RBRACE
      ) {
        return false;
      }
      if (token.type === TokenType.LT) depth++;
      else if (token.type === TokenType.GT) {
        depth--;
        if (depth === 0) {
          offset++;
          break;
        }
      }
      offset++;
    }
  }
  return ctx.peekAhead(offset).type === TokenType.LPAREN;
}

export function parseSchemaBody(ctx: DeclarationParserContext): SchemaBody {
  ctx.skipNewlines();

  // Contextual only: fromTs remains an ordinary identifier in expressions.
  if (ctx.check(TokenType.FROM)) {
    throw removedTsSchemaSyntax("schema Name = from ts<Type>", ctx.peek().span);
  }
  if (
    isFromTs(ctx) &&
    (ctx.peekAhead(1).type === TokenType.LT ||
      ctx.peekAhead(1).type === TokenType.LPAREN)
  ) {
    throw removedTsSchemaSyntax("schema Name = fromTs<Type>", ctx.peek().span);
  }

  // 1. Tagged Union: | Variant(...)
  if (
    ctx.check(TokenType.BAR) ||
    (ctx.check(TokenType.INDENT) && ctx.peekAhead(1).type === TokenType.BAR)
  ) {
    const first = ctx.check(TokenType.INDENT)
      ? ctx.peekAhead(2)
      : ctx.peekAhead(1);
    if (
      [
        TokenType.STRING,
        TokenType.NUMBER,
        TokenType.TRUE,
        TokenType.FALSE,
        TokenType.LBRACE,
      ].includes(first.type)
    ) {
      return parseStructuralUnionSchema(ctx);
    }
    return parseTaggedUnionSchema(ctx);
  }

  // 2. Struct Schema: { ... }
  if (ctx.check(TokenType.LBRACE)) {
    return parseRecordSchema(ctx);
  }

  // 3. Runtime schema expression: Route.union({ ... }), fromZod(...), etc.
  if (isSchemaExpressionStart(ctx)) {
    const indented = ctx.match(TokenType.INDENT);
    const expression = ctx.parseExpression();
    if (indented) {
      ctx.skipNewlines();
      if (!ctx.isAtEnd()) {
        ctx.consume(
          TokenType.DEDENT,
          "Expected unindent after schema expression",
        );
      }
    }
    return {
      kind: "ExpressionSchema",
      expression,
      span: expression.span,
    };
  }

  // 4. Function / Effect type alias or Refinement
  const typeNode = ctx.parseTypeNode();
  if (ctx.match(TokenType.PIPE)) {
    const refinement = ctx.parseExpression();
    return {
      kind: "RefinementSchema",
      baseType: typeNode,
      refinement,
      span: { start: typeNode.span.start, end: refinement.span.end },
    };
  }

  return {
    kind: "TypeSignatureSchema",
    signature: typeNode,
    span: typeNode.span,
  };
}

export function parseRecordSchema(ctx: DeclarationParserContext): RecordSchema {
  const start = ctx.consume(TokenType.LBRACE, "Expected '{'").span.start;
  const fields: RecordFieldSchema[] = [];

  ctx.skipNewlines();
  const hasIndent = ctx.match(TokenType.INDENT);

  while (
    !ctx.check(TokenType.RBRACE) &&
    !ctx.check(TokenType.DEDENT) &&
    !ctx.isAtEnd()
  ) {
    ctx.skipNewlines();
    if (ctx.check(TokenType.RBRACE) || ctx.check(TokenType.DEDENT)) break;

    const fieldName: Identifier = ctx.parseRecordKeyIdentifier();
    if (ctx.match(TokenType.QUESTION)) {
      throw new ParseError(
        "Optional '?' field syntax was removed in 0.3. Use 'field: T |> optionalKey' for omission or 'field: JSNullish<T>' for raw nullish values.",
        ctx.previous().span,
      );
    }
    ctx.consume(TokenType.COLON, "Expected ':' after field name");
    const previous = ctx.allowDefaultedRecordFields;
    ctx.allowDefaultedRecordFields = true;
    let fieldType: TypeNode;
    let refinement: Expression | undefined;
    try {
      fieldType = ctx.parseTypeNode();
      if (ctx.match(TokenType.PIPE)) {
        refinement = ctx.parseExpression();
      }
    } finally {
      ctx.allowDefaultedRecordFields = previous;
    }
    let defaultValue: Expression | undefined;

    if (ctx.match(TokenType.EQ)) {
      defaultValue = ctx.parseExpression();
    }

    fields.push({
      kind: "RecordFieldSchema",
      name: fieldName,
      ...(!defaultValue && isJSNullishType(fieldType)
        ? { optional: true }
        : {}),
      typeAnnotation: fieldType,
      refinement,
      defaultValue,
      span: {
        start: fieldName.span.start,
        end: (defaultValue || refinement || fieldType).span.end,
      },
    });

    ctx.match(TokenType.COMMA);
    ctx.skipNewlines();
  }

  if (hasIndent) {
    ctx.consume(TokenType.DEDENT, "Expected unindent after schema fields");
  }
  ctx.skipNewlines();
  const end = ctx.consume(TokenType.RBRACE, "Expected '}' after record schema")
    .span.end;

  return {
    kind: "RecordSchema",
    fields,
    span: { start, end },
  };
}

export function parseStructuralUnionSchema(
  ctx: DeclarationParserContext,
): StructuralUnionSchema {
  const start = ctx.peek().span.start;
  const hasIndent = ctx.match(TokenType.INDENT);
  const members: TypeNode[] = [];
  while (ctx.match(TokenType.BAR)) {
    const previous = ctx.allowDefaultedRecordFields;
    ctx.allowDefaultedRecordFields = true;
    try {
      members.push(ctx.parsePrimaryType());
    } finally {
      ctx.allowDefaultedRecordFields = previous;
    }
    ctx.skipNewlines();
  }
  if (hasIndent)
    ctx.consume(TokenType.DEDENT, "Expected unindent after union members");
  return {
    kind: "StructuralUnionSchema",
    members,
    span: { start, end: members[members.length - 1]?.span.end ?? start },
  };
}

export function parseTaggedUnionSchema(
  ctx: DeclarationParserContext,
): TaggedUnionSchema {
  const start = ctx.peek().span.start;
  const variants: VariantDeclaration[] = [];
  const hasIndent = ctx.match(TokenType.INDENT);

  while (
    ctx.match(TokenType.BAR) ||
    (variants.length === 0 && ctx.check(TokenType.UPPER_IDENTIFIER))
  ) {
    const varStart = ctx.previous().span.start;
    const varName = ctx.parseUpperIdentifier();
    const fields: VariantField[] = [];

    if (ctx.match(TokenType.LPAREN)) {
      if (!ctx.check(TokenType.RPAREN)) {
        do {
          const fName = ctx.parseIdentifier();
          if (ctx.match(TokenType.QUESTION)) {
            throw new ParseError(
              "Optional '?' variant field syntax is disabled in FunkScript; use 'Option<T>'",
              ctx.previous().span,
            );
          }
          ctx.consume(TokenType.COLON, "Expected ':' after variant field name");
          const fType = ctx.parseTypeNode();
          fields.push({
            kind: "VariantField",
            name: fName,
            typeAnnotation: fType,
            span: { start: fName.span.start, end: fType.span.end },
          });
        } while (ctx.match(TokenType.COMMA) && !ctx.check(TokenType.RPAREN));
      }
      ctx.consume(TokenType.RPAREN, "Expected ')' after variant fields");
    }

    variants.push({
      kind: "VariantDeclaration",
      name: varName,
      fields,
      span: { start: varStart, end: ctx.previous().span.end },
    });

    ctx.skipNewlines();
    if (!ctx.check(TokenType.BAR)) break;
  }

  if (hasIndent) {
    ctx.consume(
      TokenType.DEDENT,
      "Expected unindent after tagged union variants",
    );
  }

  return {
    kind: "TaggedUnionSchema",
    variants,
    span: { start, end: variants[variants.length - 1]?.span.end ?? start },
  };
}

function parseErrorField(ctx: DeclarationParserContext): ErrorField {
  const fName = ctx.parseIdentifier();
  if (ctx.match(TokenType.QUESTION)) {
    throw new ParseError(
      "Optional '?' error field syntax is disabled in FunkScript; use 'Option<T>'",
      ctx.previous().span,
    );
  }
  ctx.consume(TokenType.COLON, "Expected ':' after error field name");
  const fType = ctx.parseTypeNode();
  return {
    kind: "ErrorField",
    name: fName,
    typeAnnotation: fType,
    span: { start: fName.span.start, end: fType.span.end },
  };
}

function parseBracedDeclarationFields<Field>(
  ctx: DeclarationParserContext,
  parseField: (ctx: DeclarationParserContext) => Field,
  declaration: "error" | "service",
): Field[] {
  const fields: Field[] = [];

  ctx.skipNewlines();
  ctx.match(TokenType.INDENT);

  while (
    !ctx.check(TokenType.RBRACE) &&
    !ctx.check(TokenType.DEDENT) &&
    !ctx.isAtEnd()
  ) {
    fields.push(parseField(ctx));
    if (
      !ctx.match(TokenType.COMMA) &&
      !ctx.check(TokenType.NEWLINE) &&
      !ctx.check(TokenType.RBRACE) &&
      !ctx.check(TokenType.DEDENT) &&
      !ctx.isAtEnd() &&
      ctx.previous().span.end.line === ctx.peek().span.start.line
    ) {
      throw new ParseError(
        `Expected ',' or newline between ${declaration} fields`,
        ctx.peek().span,
      );
    }
    ctx.skipNewlines();
  }

  ctx.match(TokenType.DEDENT);
  const close = ctx.consume(
    TokenType.RBRACE,
    `Expected '}' after ${declaration} fields`,
  );
  if (
    !ctx.isAtEnd() &&
    !ctx.check(TokenType.NEWLINE) &&
    close.span.end.line === ctx.peek().span.start.line
  ) {
    throw new ParseError(
      `Expected newline after ${declaration} declaration`,
      ctx.peek().span,
    );
  }
  return fields;
}

export function parseErrorDeclaration(
  ctx: DeclarationParserContext,
): ErrorDeclaration {
  const header = parseDeclarationHeader(ctx, TokenType.ERROR);

  if (!header.hasEquals) {
    throw new ParseError(
      ctx.check(TokenType.LPAREN)
        ? "'error' declarations use a braced body. Write 'error Name = { field: Type }'."
        : "Expected '=' after error name",
      ctx.peek().span,
    );
  }

  ctx.skipNewlines();
  if (ctx.check(TokenType.UPPER_IDENTIFIER)) {
    const name = ctx.parseUpperIdentifier();
    if (
      header.typeParams?.length ||
      ctx.check(TokenType.LT) ||
      ctx.check(TokenType.PIPE)
    )
      throw new ParseError(
        "An error payload must name a concrete record schema. Use inline fields for generic errors.",
        name.span,
      );
    return {
      kind: "ErrorDeclaration",
      id: header.id,
      payload: { kind: "TypeReferenceNode", name, span: name.span },
      fields: [],
      span: { start: header.start, end: name.span.end },
    };
  }
  if (!ctx.check(TokenType.LBRACE)) {
    throw new ParseError(
      "Expected '{' or a record schema name after '=' in error declaration",
      ctx.peek().span,
    );
  }
  ctx.consume(TokenType.LBRACE, "Expected '{' after '='");
  const fields = parseBracedDeclarationFields(ctx, parseErrorField, "error");

  return {
    kind: "ErrorDeclaration",
    id: header.id,
    typeParams: header.typeParams,
    fields,
    span: { start: header.start, end: ctx.previous().span.end },
  };
}

function parseServiceMember(ctx: DeclarationParserContext): ServiceMember {
  const mStart = ctx.peek().span.start;
  const mName = ctx.parseIdentifier();
  ctx.consume(TokenType.COLON, "Expected ':' after service member name");
  const sig = ctx.parseFunctionTypeNode();
  if (sig.kind !== "FunctionTypeNode") {
    throw new ParseError(
      "Expected function type signature for service member",
      sig.span,
    );
  }
  return {
    kind: "ServiceMember",
    name: mName,
    typeAnnotation: sig,
    span: { start: mStart, end: sig.span.end },
  };
}

export function parseServiceDeclaration(
  ctx: DeclarationParserContext,
): ServiceDeclaration {
  const header = parseDeclarationHeader(ctx, TokenType.SERVICE, {
    customTag: true,
  });

  if (!header.hasEquals) {
    throw new ParseError(
      "'service' declarations use a braced body. Write 'service Name = { method: (...) => Effect<...> }'.",
      ctx.peek().span,
    );
  }

  ctx.skipNewlines();
  if (!ctx.check(TokenType.LBRACE)) {
    throw new ParseError(
      "Expected '{' after '=' in service declaration",
      ctx.peek().span,
    );
  }
  ctx.consume(TokenType.LBRACE, "Expected '{' after '='");
  const members = parseBracedDeclarationFields(
    ctx,
    parseServiceMember,
    "service",
  );

  return {
    kind: "ServiceDeclaration",
    id: header.id,
    typeParams: header.typeParams,
    customTag: header.customTag,
    members,
    span: { start: header.start, end: ctx.previous().span.end },
  };
}

export function parseBindingDeclaration(
  ctx: DeclarationParserContext,
  isJs = false,
): BindingDeclaration {
  const start = ctx.peek().span.start;
  const isTailrec = ctx.match(TokenType.TAILREC);
  if (isTailrec && (isJs || ctx.check(TokenType.MUT)))
    throw new ParseError(
      "Invalid tailrec declaration: Expected an immutable synchronous function.",
      ctx.previous().span,
    );
  const isMut = ctx.match(TokenType.MUT);
  let id: BindingTarget;
  if (ctx.check(TokenType.LBRACE) || ctx.check(TokenType.LBRACKET)) {
    id = ctx.parseBindingPattern();
    if (isMut) {
      for (const name of ctx.collectPatternVariables(id)) {
        ctx.addMutableVariable(name);
      }
    }
  } else {
    id = ctx.parseAnyIdentifier();
    if (isMut) {
      ctx.addMutableVariable(id.name);
    }
  }
  let typeParams: TypeParameter[] | undefined;
  if (
    (id.kind === "Identifier" || id.kind === "UpperIdentifier") &&
    ctx.check(TokenType.LT)
  ) {
    typeParams = ctx.parseTypeParameters();
  }
  let typeAnnotation: TypeNode | undefined;

  if (ctx.match(TokenType.COLON)) {
    typeAnnotation = ctx.parseTypeNode();
  }

  ctx.consume(TokenType.EQ, "Expected '=' in binding declaration");
  let hasIndent = false;
  if (ctx.match(TokenType.NEWLINE)) {
    hasIndent = ctx.match(TokenType.INDENT);
  }
  const init = ctx.parseExpression();
  if (isTailrec) checkTailrec(id, init);
  if (typeParams?.[0]) {
    if (init.kind !== "FunctionExpression") {
      throw new ParseError(
        "Generic type parameters require a function initializer",
        typeParams[0].span,
      );
    }
    if (init.typeParams?.length) {
      throw new ParseError(
        "Generic type parameters may be declared either after the binding name or before the parameter list, not both",
        typeParams[0].span,
      );
    }
    init.typeParams = typeParams;
    init.span = { start: typeParams[0].span.start, end: init.span.end };
  }
  if (hasIndent) {
    ctx.skipNewlines();
    if (!ctx.isAtEnd() && !ctx.check(TokenType.EOF)) {
      ctx.consume(
        TokenType.DEDENT,
        "Expected unindent after binding expression",
      );
    }
  }
  ctx.consumeNewlineOrEof("Expected newline after binding");

  return {
    kind: "BindingDeclaration",
    isMut,
    isJs,
    id,
    typeAnnotation,
    init,
    span: { start, end: init.span.end },
  };
}
