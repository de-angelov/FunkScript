import { collectBindingNames, hasModuleBinding } from "../ast/bindings.js";
import { OperatorParser } from "./operator-expressions.js";
import { parsePipeline } from "./pipeline-expressions.js";
import {
  type ArrayPattern,
  type BindingDeclaration,
  type BindingTarget,
  type BlockStatement,
  type ConstructorPattern,
  type DotPathExpression,
  type EffectBlockExpression,
  type EffectTypeNode,
  type ErrorDeclaration,
  type ExportDefaultDeclaration,
  type ExportFromDeclaration,
  type Expression,
  type FunctionBody,
  type FunctionExpression,
  type Identifier,
  type ImportDeclaration,
  type IndexExpression,
  type JSXElement,
  type JSXSelfClosingElement,
  type MatchArm,
  type MatchExpression,
  type MutBlockExpression,
  type Parameter,
  type ParBlockExpression,
  type Pattern,
  type Position,
  type Program,
  type RecordExpression,
  type RecordPattern,
  type RecordPatternField,
  type RecordSchema,
  type SchemaBody,
  type SchemaDeclaration,
  type ServiceDeclaration,
  type StringLiteral,
  type StringPart,
  type StructuralUnionSchema,
  type TaggedUnionSchema,
  type TemplateLiteral,
  type TopLevelDeclaration,
  type TypeNode,
  type TypeParameter,
  type UpperIdentifier,
  type WhenStatement,
} from "../ast/types.js";
import { type Token, KEYWORDS, TokenType } from "../lexer/tokens.js";
import {
  isExportFrom as isExportFromImpl,
  parseBindingDeclaration as parseBindingDeclarationImpl,
  parseDeclaration as parseDeclarationImpl,
  parseErrorDeclaration as parseErrorDeclarationImpl,
  parseExportDefaultDeclaration as parseExportDefaultDeclarationImpl,
  parseExportFrom as parseExportFromImpl,
  parseImportDeclaration as parseImportDeclarationImpl,
  parseImportSource as parseImportSourceImpl,
  parseRecordSchema as parseRecordSchemaImpl,
  parseSchemaBody as parseSchemaBodyImpl,
  parseSchemaDeclaration as parseSchemaDeclarationImpl,
  parseServiceDeclaration as parseServiceDeclarationImpl,
  parseStructuralUnionSchema as parseStructuralUnionSchemaImpl,
  parseTaggedUnionSchema as parseTaggedUnionSchemaImpl,
  parseTopLevelDeclaration as parseTopLevelDeclarationImpl,
} from "./declarations.js";
import { parseJsxElement } from "./jsx.js";
import {
  parsePostfix,
  parsePrimary,
  parseRecordLiteral,
} from "./primary-expressions.js";
import {
  parseBindingPattern as parseBindingPatternImpl,
  parsePattern as parsePatternImpl,
  tokenAfterDestructuring,
} from "./patterns.js";
import { ScopeStack } from "./scope.js";
import {
  isAssignmentStart as isAssignmentStartImpl,
  isBraceBlock as isBraceBlockImpl,
  parseAssignmentTarget as parseAssignmentTargetImpl,
  parseBraceBlock as parseBraceBlockImpl,
  parseEffectBlock as parseEffectBlockImpl,
  parseFunctionBody as parseFunctionBodyImpl,
  parseIndentedBlock as parseIndentedBlockImpl,
  parseParBlock as parseParBlockImpl,
  parseWhenStatement as parseWhenStatementImpl,
} from "./statements.js";
import {
  afterTypeArguments,
  isGenericCallableStart,
  parseEffectTypeNode,
  parseFunctionTypeNode,
  parseGenericFunctionExpression,
  parseIntersectionType,
  parsePrimaryType,
  parseTypeNode,
  parseTypeParameters,
  parseUnionType,
} from "./types.js";

import {
  EFFECT_BARE_EXPR_DIAGNOSTIC,
  EFFECT_RETURN_DIAGNOSTIC,
  FUNCTION_RETURN_DIAGNOSTIC,
  ParseError,
} from "./errors.js";
export {
  EFFECT_BARE_EXPR_DIAGNOSTIC,
  EFFECT_RETURN_DIAGNOSTIC,
  FUNCTION_RETURN_DIAGNOSTIC,
  ParseError,
};

export interface ParserOptions {
  throwOnError?: boolean;
  isFunx?: boolean;
}

export class Parser {
  public current = 0;
  public diagnostics: ParseError[] = [];
  public functionDepth = 0;
  private scopeStack = new ScopeStack();

  public enterScope(): void {
    this.scopeStack.enterScope();
  }

  public exitScope(): void {
    this.scopeStack.exitScope();
  }

  public addMutableVariable(name: string): void {
    this.scopeStack.addMutableVariable(name);
  }

  public addMutDraftVariable(name: string): void {
    this.scopeStack.addMutDraftVariable(name);
  }

  public isMutableVariable(name: string): boolean {
    return this.scopeStack.isMutableVariable(name);
  }

  public isMutDraftVariable(name: string): boolean {
    return this.scopeStack.isMutDraftVariable(name);
  }

  public parseBindingPattern(): RecordPattern | ArrayPattern {
    return parseBindingPatternImpl(this);
  }

  public parsingBraceEffect = false;
  public hasDefaultExport = false;
  public readonly fromTsImports = new Set<string>();
  public allowDefaultedRecordFields = false;
  public recordTypeDepth = 0;
  private newlineContinuationDepth = 0;
  private inCallArgList = false;
  private options: ParserOptions;

  constructor(
    public tokens: Token[],
    _filename: string = "<anonymous>",
    _source: string = "",
    options?: ParserOptions,
  ) {
    this.options = { ...options };
  }

  public getDiagnostics(): ParseError[] {
    return this.diagnostics;
  }

  public synchronize(): void {
    while (!this.isAtEnd()) {
      if (this.peek().type === TokenType.DEDENT) {
        return;
      }
      const tok = this.advance();
      if (tok.type === TokenType.NEWLINE || tok.type === TokenType.RBRACE) {
        return;
      }
    }
  }

  public parse(optionsOrThrowOnError: boolean | ParserOptions = true): Program {
    const opts: ParserOptions =
      typeof optionsOrThrowOnError === "boolean"
        ? { throwOnError: optionsOrThrowOnError }
        : (optionsOrThrowOnError ?? {});
    const throwOnError = opts.throwOnError ?? this.options.throwOnError ?? true;
    this.hasDefaultExport = false;
    this.fromTsImports.clear();
    this.scopeStack.reset();

    const start = this.peek().span.start;
    const body: TopLevelDeclaration[] = [];

    this.skipNewlines();

    while (!this.isAtEnd()) {
      if (this.match(TokenType.DEDENT)) {
        continue;
      }
      try {
        body.push(this.parseTopLevelDeclaration());
      } catch (err: unknown) {
        if (err instanceof ParseError) {
          this.diagnostics.push(err);
          this.synchronize();
        } else {
          throw err;
        }
      }
      this.skipNewlines();
    }

    const end = this.previous()?.span.end ?? start;

    if (throwOnError && this.diagnostics.length > 0) {
      const err = this.diagnostics[0]!;
      err.diagnostics = this.diagnostics;
      throw err;
    }

    // Keep optionality in the field metadata for generic schemas, imported
    // records and SchemaInput. A user-defined optionalKey stays a normal stage.
    if (!hasModuleBinding(body, "optionalKey")) {
      for (const item of body) {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
        if (
          decl.kind !== "SchemaDeclaration" ||
          decl.body.kind !== "RecordSchema"
        )
          continue;
        for (const field of decl.body.fields) {
          const stage = field.refinement;
          const last =
            stage?.kind === "PipelineExpression" ? stage.right : stage;
          if (last?.kind !== "Identifier" || last.name !== "optionalKey")
            continue;
          if (field.defaultValue) {
            const error = new ParseError(
              "An optional schema field cannot also have a default",
              last.span,
            );
            if (throwOnError) throw error;
            this.diagnostics.push(error);
          }
          field.optional = true;
          field.refinement =
            stage?.kind === "PipelineExpression" ? stage.left : undefined;
        }
      }
    }

    return {
      kind: "Program",
      body,
      span: { start, end },
    };
  }

  // --- Top-Level Declarations ---

  public parseTopLevelDeclaration(): TopLevelDeclaration {
    return parseTopLevelDeclarationImpl(this);
  }

  public isExportFrom(): boolean {
    return isExportFromImpl(this);
  }

  public parseExportFrom(start: Position): ExportFromDeclaration {
    return parseExportFromImpl(this, start);
  }

  public parseExportDefaultDeclaration(
    start: Position,
  ): ExportDefaultDeclaration {
    return parseExportDefaultDeclarationImpl(this, start);
  }

  public parseDeclaration(isJs = false): TopLevelDeclaration {
    return parseDeclarationImpl(this, isJs);
  }

  /** Consumes the raw TypeScript payload the lexer captured after 'ts'. */
  public consumeTsCode(): Token {
    return this.consume(TokenType.TS_CODE, "Expected '{ ... }' after 'ts'");
  }

  public parseImportDeclaration(): ImportDeclaration {
    return parseImportDeclarationImpl(this);
  }

  public parseImportSource(): StringLiteral {
    return parseImportSourceImpl(this);
  }

  public parseSchemaDeclaration(): SchemaDeclaration {
    return parseSchemaDeclarationImpl(this);
  }

  public parseSchemaBody(): SchemaBody {
    return parseSchemaBodyImpl(this);
  }

  public parseRecordSchema(): RecordSchema {
    return parseRecordSchemaImpl(this);
  }

  public parseStructuralUnionSchema(): StructuralUnionSchema {
    return parseStructuralUnionSchemaImpl(this);
  }

  public parseTaggedUnionSchema(): TaggedUnionSchema {
    return parseTaggedUnionSchemaImpl(this);
  }

  public parseErrorDeclaration(): ErrorDeclaration {
    return parseErrorDeclarationImpl(this);
  }

  public parseServiceDeclaration(): ServiceDeclaration {
    return parseServiceDeclarationImpl(this);
  }

  public parseBindingDeclaration(isJs = false): BindingDeclaration {
    return parseBindingDeclarationImpl(this, isJs);
  }

  private toPattern(target: BindingTarget): Pattern {
    return target.kind === "Identifier" || target.kind === "UpperIdentifier"
      ? { kind: "VariablePattern", name: target, span: target.span }
      : target;
  }

  public expressionToBindingTarget(expr: Expression): BindingTarget | null {
    if (expr.kind === "Identifier" || expr.kind === "UpperIdentifier") {
      return expr;
    }
    if (expr.kind === "Placeholder") {
      return { kind: "Identifier", name: "_", span: expr.span };
    }
    if (expr.kind === "RecordExpression") {
      const fields: RecordPatternField[] = [];
      for (const entry of expr.entries) {
        if (entry.kind === "SpreadEntry") {
          if (entry.argument.kind !== "Identifier") return null;
          fields.push({
            kind: "RecordPatternField",
            key: entry.argument,
            isRest: true,
            span: entry.span,
          });
        } else if (entry.kind === "ShorthandEntry") {
          fields.push({
            kind: "RecordPatternField",
            key: entry.key,
            span: entry.span,
          });
        } else if (entry.kind === "FieldEntry") {
          const subTarget = this.expressionToBindingTarget(entry.value);
          if (!subTarget) return null;
          fields.push({
            kind: "RecordPatternField",
            key: entry.key,
            pattern: this.toPattern(subTarget),
            span: entry.span,
          });
        } else {
          return null;
        }
      }
      return {
        kind: "RecordPattern",
        fields,
        span: expr.span,
      };
    }
    if (expr.kind === "ArrayExpression") {
      const elements: Pattern[] = [];
      for (const el of expr.elements) {
        if (el.kind === "SpreadElement") {
          const subTarget = this.expressionToBindingTarget(el.argument);
          if (!subTarget) return null;
          elements.push({
            kind: "RestPattern",
            argument: this.toPattern(subTarget),
            span: el.span,
          });
        } else {
          const subTarget = this.expressionToBindingTarget(el);
          if (!subTarget) return null;
          elements.push(this.toPattern(subTarget));
        }
      }
      return {
        kind: "ArrayPattern",
        elements,
        span: expr.span,
      };
    }
    return null;
  }

  public parseParameterTarget() {
    const start = this.peek().span.start;
    const isRest = this.match(TokenType.DOTDOTDOT);
    const name =
      this.check(TokenType.LBRACE) || this.check(TokenType.LBRACKET)
        ? this.parseBindingPattern()
        : this.parseIdentifier();
    return { start, isRest, name };
  }

  public parseValueParameter(
    name: BindingTarget,
    nameOnlySpan = false,
    isRest = false,
  ): Parameter {
    if (this.match(TokenType.QUESTION)) {
      throw new ParseError(
        "Optional '?' parameter syntax is disabled in FunkScript; use 'Option<T>' or a default value '= default'",
        this.previous().span,
      );
    }
    let typeAnnotation: TypeNode | undefined;
    if (this.match(TokenType.COLON)) {
      const previous = this.allowDefaultedRecordFields;
      this.allowDefaultedRecordFields = this.check(TokenType.LBRACE);
      try {
        typeAnnotation = this.parseTypeNode();
      } finally {
        this.allowDefaultedRecordFields = previous;
      }
    }
    const defaultValue = this.match(TokenType.EQ)
      ? this.parseExpression()
      : undefined;
    return {
      kind: "Parameter",
      name,
      typeAnnotation,
      defaultValue,
      isRest: isRest ? true : undefined,
      span: nameOnlySpan
        ? name.span
        : {
            start: name.span.start,
            end: (defaultValue ?? typeAnnotation ?? name).span.end,
          },
    };
  }

  public validateValueParameters(params: Parameter[]): void {
    for (let i = 0; i < params.length; i++) {
      const param = params[i];
      if (param?.isRest) {
        if (i !== params.length - 1) {
          throw new ParseError(
            "A rest parameter must be the last parameter in a parameter list",
            param.span,
          );
        }
        if (param.defaultValue) {
          throw new ParseError(
            "A rest parameter cannot have a default value",
            param.span,
          );
        }
      }
    }
  }

  public parseWhenStatement(): WhenStatement {
    return parseWhenStatementImpl(this);
  }

  // --- Expressions & Pratt Parser ---

  public parseExpression(): Expression {
    return parsePipeline(this, {
      logical: () => new OperatorParser(this).parseLogicalOr(),
      mut: () => this.parseMutBlock(),
      match: (isCatch) => this.parseMatchExpression(true, isCatch),
    });
  }

  private parseMutBlock(): MutBlockExpression {
    const start = this.previous().span.start;
    this.consume(TokenType.LPAREN, "Expected '(' after 'mut'");
    const draftParam = this.parseIdentifier();
    this.consume(TokenType.RPAREN, "Expected ')' after draft param");
    if (!this.match(TokenType.ARROW)) {
      throw new ParseError("Expected '=>' in mut block", this.peek().span);
    }

    this.enterScope();
    this.addMutDraftVariable(draftParam.name);
    let body: FunctionBody;
    try {
      body = this.parseFunctionBody();
    } finally {
      this.exitScope();
    }
    return {
      kind: "MutBlockExpression",
      draftParam,
      body,
      span: { start, end: body.span.end },
    };
  }

  public skipLayoutTokens(): void {
    this.skipNewlines();
    while (this.match(TokenType.INDENT) || this.match(TokenType.DEDENT)) {}
    this.skipNewlines();
  }

  /** Consume layout after a binary operator or pipeline stage. */
  public skipContinuationLayout(): void {
    if (this.check(TokenType.NEWLINE) && this.startsBindingOnNextLine()) return;
    this.skipLayoutTokens();
  }

  /**
   * A trailing operator continues onto the next line, but a following
   * `name =` at the same or outer indentation is a new binding rather than
   * an operand. Keeping the newline lets recovery report the missing operand
   * at the operator instead of swallowing the declaration.
   */
  private startsBindingOnNextLine(): boolean {
    let offset = 0;
    let sawNewline = false;
    while (
      this.peekAhead(offset).type === TokenType.NEWLINE ||
      this.peekAhead(offset).type === TokenType.INDENT ||
      this.peekAhead(offset).type === TokenType.DEDENT
    ) {
      if (this.peekAhead(offset).type === TokenType.NEWLINE) sawNewline = true;
      offset++;
    }
    if (!sawNewline) return false;
    const declarationToken = this.peekAhead(offset);
    let nameOffset = offset;
    if (declarationToken.type === TokenType.EXPORT) nameOffset++;
    const nameToken = this.peekAhead(nameOffset);
    if (
      nameToken.type !== TokenType.IDENTIFIER ||
      this.peekAhead(nameOffset + 1).type !== TokenType.EQ
    )
      return false;
    return declarationToken.span.start.column <= this.currentLineIndentColumn();
  }

  private currentLineIndentColumn(): number {
    const line = this.previous().span.start.line;
    let index = this.current - 1;
    let column = this.tokens[index]?.span.start.column ?? 1;
    while (index > 0) {
      const token = this.tokens[index - 1];
      if (!token || token.span.start.line !== line) break;
      index--;
      if (
        token.type !== TokenType.NEWLINE &&
        token.type !== TokenType.INDENT &&
        token.type !== TokenType.DEDENT
      ) {
        column = token.span.start.column;
      }
    }
    return column;
  }

  /** Match an operator after a newline inside a parenthesized expression. */
  public matchContinuation(...types: TokenType[]): boolean {
    if (this.newlineContinuationDepth > 0 && this.check(TokenType.NEWLINE)) {
      let offset = 1;
      while (
        this.peekAhead(offset).type === TokenType.NEWLINE ||
        this.peekAhead(offset).type === TokenType.INDENT ||
        this.peekAhead(offset).type === TokenType.DEDENT
      )
        offset++;
      if (!types.includes(this.peekAhead(offset).type)) return false;
      this.skipLayoutTokens();
    }
    return this.match(...types);
  }

  public withNewlineContinuation<T>(fn: () => T): T {
    this.newlineContinuationDepth += 1;
    try {
      return fn();
    } finally {
      this.newlineContinuationDepth -= 1;
    }
  }

  public withCallArgContext<T>(fn: () => T): T {
    const prev = this.inCallArgList;
    this.inCallArgList = true;
    try {
      return fn();
    } finally {
      this.inCallArgList = prev;
    }
  }

  public withoutCallArgContext<T>(fn: () => T): T {
    const prev = this.inCallArgList;
    this.inCallArgList = false;
    try {
      return fn();
    } finally {
      this.inCallArgList = prev;
    }
  }

  /** True when a trailing `,` terminates an indented call argument before its DEDENT. */
  public isCallArgComma(): boolean {
    return this.inCallArgList && this.check(TokenType.COMMA);
  }

  public parseOptionalReturnTypeWithArrow(): {
    returnType: TypeNode | undefined;
    arrowConsumed: boolean;
  } {
    let returnType: TypeNode | undefined;
    let arrowConsumed = false;
    if (this.match(TokenType.COLON)) {
      returnType = this.parseTypeNode();
    } else if (
      this.check(TokenType.ARROW) &&
      this.peekAhead(1).type === TokenType.UPPER_IDENTIFIER &&
      (this.peekAhead(2).type === TokenType.ARROW ||
        this.peekAhead(2).type === TokenType.NEWLINE)
    ) {
      this.advance(); // consume the arrow before the return type
      arrowConsumed = true;
      returnType = this.parseTypeNode();
      this.match(TokenType.ARROW);
    }
    return { returnType, arrowConsumed };
  }

  public parsePostfix(): Expression {
    return parsePostfix(this);
  }

  public parsePrimary(): Expression {
    return parsePrimary(this);
  }

  public parseRecordLiteral(): RecordExpression {
    return parseRecordLiteral(this);
  }

  private tryParseTupleScrutinee(): Expression | undefined {
    if (!this.check(TokenType.LPAREN)) return undefined;
    const saved = this.current;
    const start = this.advance().span.start;
    if (this.check(TokenType.RPAREN)) {
      this.current = saved;
      return undefined;
    }
    this.skipNewlines();
    const first = this.parseExpression();
    this.skipNewlines();
    if (!this.match(TokenType.COMMA)) {
      this.current = saved;
      return undefined;
    }
    const elements: Expression[] = [first];
    this.skipNewlines();
    while (!this.check(TokenType.RPAREN) && !this.isAtEnd()) {
      elements.push(this.parseExpression());
      this.skipNewlines();
      if (!this.match(TokenType.COMMA)) break;
      this.skipNewlines();
    }
    const end = this.consume(
      TokenType.RPAREN,
      "Expected ')' after tuple match expression",
    ).span.end;
    return {
      kind: "ArrayExpression",
      elements,
      span: { start, end },
    };
  }

  public parseMatchExpression(
    isPipeline = false,
    isCatch = false,
  ): MatchExpression {
    const start = this.previous().span.start;
    let scrutinee: Expression | undefined;

    // Check if scrutinee is present or if it's a subjectless boolean match
    if (
      !isPipeline &&
      !this.check(TokenType.BAR) &&
      !this.check(TokenType.NEWLINE) &&
      !this.check(TokenType.INDENT)
    ) {
      scrutinee = this.tryParseTupleScrutinee() ?? this.parseExpression();
    }

    if (isCatch && !isPipeline && scrutinee === undefined) {
      throw new ParseError(
        "Expected Effect expression after 'catch'",
        this.peek().span,
      );
    }

    this.skipNewlines();
    const hasIndent = this.match(TokenType.INDENT);
    const arms: MatchArm[] = [];
    const seenCatchTags = new Set<string>();
    let hasCatchAll = false;

    const extractCatchPatterns = (pat: Pattern): ConstructorPattern[] => {
      if (pat.kind === "OrPattern") {
        return pat.patterns.flatMap(extractCatchPatterns);
      }
      if (
        pat.kind !== "ConstructorPattern" ||
        pat.args.length > 1 ||
        (pat.args.length === 1 &&
          pat.args[0]?.kind !== "VariablePattern" &&
          pat.args[0]?.kind !== "WildcardPattern")
      ) {
        throw new ParseError(
          "Catch arms require a tag (optionally with an error binding or '_') or a final catch-all ('_' or binding); guards are not supported",
          pat.span,
        );
      }
      return [pat];
    };

    const isSubjectless = !isPipeline && scrutinee === undefined;
    while (this.match(TokenType.BAR)) {
      const armStart = this.previous().span.start;
      let pattern: Pattern;

      if (isSubjectless) {
        if (this.match(TokenType.UNDERSCORE)) {
          pattern = { kind: "WildcardPattern", span: this.previous().span };
        } else {
          const condExpr = this.parseExpression();
          pattern = {
            kind: "LiteralPattern",
            literal: {
              kind: "BooleanLiteral",
              value: true,
              rawExpr: condExpr,
              span: condExpr.span,
            },
            span: condExpr.span,
          };
        }
      } else {
        pattern = this.parsePattern();
      }

      let guard: Expression | undefined;

      if (this.match(TokenType.WHEN)) {
        guard = this.parseExpression();
      }

      if (isCatch) {
        if (guard) {
          throw new ParseError(
            "Catch arms require a tag (optionally with an error binding or '_') or a final catch-all ('_' or binding); guards are not supported",
            guard.span,
          );
        }
        if (hasCatchAll) {
          throw new ParseError(
            "Catch-all arm must be the last arm in a catch expression",
            pattern.span,
          );
        }
        if (
          pattern.kind === "WildcardPattern" ||
          pattern.kind === "VariablePattern"
        ) {
          hasCatchAll = true;
        } else {
          const catchPatterns = extractCatchPatterns(pattern);
          for (const catchPat of catchPatterns) {
            const tagName = catchPat.constructorName.name;
            if (seenCatchTags.has(tagName)) {
              throw new ParseError(
                "Duplicate tag in catch arms",
                catchPat.span,
              );
            }
            seenCatchTags.add(tagName);
          }
        }
      }

      if (!this.match(TokenType.ARROW)) {
        throw new ParseError("Expected '=>' in match arm", this.peek().span);
      }
      const body = this.parseFunctionBody();

      arms.push({
        kind: "MatchArm",
        pattern,
        guard,
        body,
        span: { start: armStart, end: body.span.end },
      });

      this.skipNewlines();
      if (!this.check(TokenType.BAR)) break;
    }

    if (hasIndent && !this.isCallArgComma()) {
      this.consume(TokenType.DEDENT, "Expected unindent after match arms");
    }

    if (isCatch && arms.length === 0) {
      throw new ParseError("Expected at least one catch arm", this.peek().span);
    }

    return {
      kind: "MatchExpression",
      scrutinee,
      isPipeline: isPipeline ? true : undefined,
      isCatch: isCatch ? true : undefined,
      arms,
      span: { start, end: arms[arms.length - 1]?.span.end || start },
    };
  }

  public parsePattern(): Pattern {
    return parsePatternImpl(this);
  }

  // --- Statements & Blocks ---

  public parseEffectBlock(): EffectBlockExpression {
    return this.withoutCallArgContext(() => parseEffectBlockImpl(this));
  }

  public parseParBlock(): ParBlockExpression {
    return this.withoutCallArgContext(() => parseParBlockImpl(this));
  }

  public isBraceBlock(): boolean {
    return isBraceBlockImpl(this);
  }

  public isAssignmentStart(): boolean {
    return isAssignmentStartImpl(this);
  }

  public parseAssignmentTarget():
    Identifier | DotPathExpression | IndexExpression {
    return parseAssignmentTargetImpl(this);
  }

  public collectPatternVariables(pat: Pattern | BindingTarget): string[] {
    return collectBindingNames(pat);
  }

  public isDestructuringBindingStart(): boolean {
    const next = tokenAfterDestructuring(this);
    return next === TokenType.EQ || next === TokenType.COLON;
  }

  public isDestructuringEffectBindStart(): boolean {
    return tokenAfterDestructuring(this) === TokenType.LARROW;
  }

  public parseFunctionBody(requireExplicitReturn = false): FunctionBody {
    return parseFunctionBodyImpl(this, requireExplicitReturn);
  }

  public parseBraceBlock(requireExplicitReturn = false): BlockStatement {
    return parseBraceBlockImpl(this, requireExplicitReturn);
  }

  public parseIndentedBlock(requireExplicitReturn = false): BlockStatement {
    return parseIndentedBlockImpl(this, requireExplicitReturn);
  }

  // --- Types ---

  public parseTypeNode(): TypeNode {
    return parseTypeNode(this);
  }

  public parseUnionType(): TypeNode {
    return parseUnionType(this);
  }

  public parseIntersectionType(): TypeNode {
    return parseIntersectionType(this);
  }

  public parseFunctionTypeNode(): TypeNode {
    return parseFunctionTypeNode(this);
  }

  public parsePrimaryType(): TypeNode {
    return parsePrimaryType(this);
  }

  public parseEffectTypeNode(): EffectTypeNode {
    return parseEffectTypeNode(this);
  }

  public parseGenericFunctionExpression(): FunctionExpression {
    return parseGenericFunctionExpression(this);
  }

  public isGenericCallableStart(): boolean {
    return isGenericCallableStart(this);
  }

  public parseTypeParameters(): TypeParameter[] {
    return parseTypeParameters(this);
  }

  // --- JSX Parsing ---

  public parseJsxElement(): JSXElement | JSXSelfClosingElement {
    return parseJsxElement(this);
  }

  // --- Helpers ---

  public parseIdentifier(): Identifier {
    const tok = this.consume(
      TokenType.IDENTIFIER,
      "Expected lowercase identifier",
    );
    return { kind: "Identifier", name: tok.value, span: tok.span };
  }

  public parseUpperIdentifier(): UpperIdentifier {
    const tok = this.consume(
      TokenType.UPPER_IDENTIFIER,
      "Expected UpperCamel identifier",
    );
    return { kind: "UpperIdentifier", name: tok.value, span: tok.span };
  }

  public parseAnyIdentifier(): Identifier | UpperIdentifier {
    if (this.check(TokenType.ERROR)) {
      const token = this.advance();
      return { kind: "Identifier", name: token.value, span: token.span };
    }
    if (this.check(TokenType.UPPER_IDENTIFIER))
      return this.parseUpperIdentifier();
    return this.parseIdentifier();
  }

  public parsePropertyIdentifier(): Identifier | UpperIdentifier {
    if (this.check(TokenType.ERROR)) {
      const token = this.advance();
      return { kind: "Identifier", name: token.value, span: token.span };
    }
    if (this.check(TokenType.UPPER_IDENTIFIER)) {
      return this.parseUpperIdentifier();
    }
    if (this.check(TokenType.IDENTIFIER)) {
      return this.parseIdentifier();
    }
    const peek = this.peek();
    if (Object.values(KEYWORDS).includes(peek.type)) {
      const tok = this.advance();
      return { kind: "Identifier", name: tok.value, span: tok.span };
    }
    return this.parseIdentifier();
  }

  public parseRecordKeyIdentifier(): Identifier {
    if (this.match(TokenType.STRING)) {
      const tok = this.previous();
      return { kind: "Identifier", name: tok.value, span: tok.span };
    }
    const prop = this.parsePropertyIdentifier();
    return { kind: "Identifier", name: prop.name, span: prop.span };
  }

  public parseStringLiteral(): StringLiteral {
    return { kind: "StringLiteral", ...this.parseInterpolatedLiteral(false) };
  }

  public parseTemplateLiteral(): TemplateLiteral {
    return { kind: "TemplateLiteral", ...this.parseInterpolatedLiteral(true) };
  }

  private parseInterpolatedLiteral(template: boolean) {
    const start = this.peek().span.start;
    const parts: StringPart[] = [];
    const quote = template ? "`" : '"';
    const partToken = template
      ? TokenType.TEMPLATE_PART
      : TokenType.STRING_PART;
    if (this.match(template ? TokenType.TEMPLATE_STRING : TokenType.STRING)) {
      const { value, span } = this.previous();
      parts.push({ kind: "StringRawPart", value });
      return { parts, raw: quote + value + quote, span };
    }
    while (this.check(partToken) || this.check(TokenType.INTERPOLATION_START)) {
      if (this.match(partToken)) {
        parts.push({ kind: "StringRawPart", value: this.previous().value });
      } else if (this.match(TokenType.INTERPOLATION_START)) {
        const expr = this.parseExpression();
        this.consume(
          TokenType.INTERPOLATION_END,
          "Expected '}' to close interpolation",
        );
        parts.push({ kind: "StringInterpolationPart", expression: expr });
      }
    }

    return { parts, raw: "", span: { start, end: this.previous().span.end } };
  }

  public isTypeArgumentListBeforeTemplate(): boolean {
    const end = afterTypeArguments(this);
    if (end === undefined) return false;
    const next = this.peekAhead(end).type;
    return (
      next === TokenType.TEMPLATE_STRING || next === TokenType.TEMPLATE_PART
    );
  }

  public parseTypeArguments(): TypeNode[] {
    this.consume(TokenType.LT, "Expected '<'");
    const args: TypeNode[] = [];
    do {
      args.push(this.parseTypeNode());
    } while (this.match(TokenType.COMMA) && !this.check(TokenType.GT));
    this.consume(TokenType.GT, "Expected '>'");
    return args;
  }

  public skipNewlines(): void {
    while (this.match(TokenType.NEWLINE)) {}
  }

  public consumeNewlineOrEof(message = "Expected newline"): void {
    if (
      this.isAtEnd() ||
      this.check(TokenType.DEDENT) ||
      this.check(TokenType.RBRACE) ||
      this.previous().type === TokenType.DEDENT ||
      this.previous().type === TokenType.RBRACE ||
      this.previous().type === TokenType.NEWLINE
    ) {
      return;
    }
    if (this.previous().span.end.line < this.peek().span.start.line) return;
    if (this.match(TokenType.NEWLINE)) {
      this.skipNewlines();
      return;
    }
    throw new ParseError(
      `${message} (got '${this.peek().value}', expected NEWLINE)`,
      this.peek().span,
    );
  }

  public match(...types: TokenType[]): boolean {
    for (const type of types) {
      if (this.check(type)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  public check(type: TokenType): boolean {
    if (this.isAtEnd()) return type === TokenType.EOF;
    return this.peek().type === type;
  }

  public advance(): Token {
    if (!this.isAtEnd()) this.current++;
    return this.previous();
  }

  public isAtEnd(): boolean {
    return this.peek().type === TokenType.EOF;
  }

  public peek(): Token {
    return this.tokens[this.current] ?? this.tokens[this.tokens.length - 1]!;
  }

  public peekAhead(n: number): Token {
    return (
      this.tokens[this.current + n] ?? this.tokens[this.tokens.length - 1]!
    );
  }

  public previous(): Token {
    return this.tokens[this.current - 1]!;
  }

  public consume(type: TokenType, message: string): Token {
    if (this.check(type)) return this.advance();
    throw new ParseError(
      `${message} (got '${this.peek().value}', expected ${type})`,
      this.peek().span,
    );
  }
}
