import { MarkupKind, type Hover } from "vscode-languageserver/node";
import type {
  BlockStatement,
  Expression,
  JSXElement,
  JSXTagName,
  Program,
  TypeNode,
} from "../ast/types.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import { isPositionInSpan, spanToRange } from "./definition.js";
import { findHoverInAst, formatRecordMemberHover } from "./hover-ast.js";
import { formatMarkdownHover } from "./hover-format.js";
import {
  findPropInTypeNode,
  resolveBindingDeclaration,
  resolveRecordMemberEntry,
  tryParseProgram,
} from "./hover-resolve.js";
import { symbolHover } from "./hover-symbol.js";
import type { HoverDocument, JsxAttrHit } from "./hover-types.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

export function findTokenAtPosition(
  tokens: Token[],
  posLine: number,
  posCol: number,
): { token: Token; index: number } | null {
  // Lexer output is ordered by source position, so find this line's range
  // without scanning and allocating an intermediate list for the whole file.
  let low = 0;
  let high = tokens.length;
  while (low < high) {
    const middle = low + ((high - low) >>> 1);
    if (tokens[middle].span.start.line < posLine) low = middle + 1;
    else high = middle;
  }
  const first = low;
  for (let index = first; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.span.start.line !== posLine) break;
    if (posCol >= token.span.start.column && posCol < token.span.end.column)
      return { token, index };
  }
  for (let index = first; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.span.start.line !== posLine) break;
    if (posCol === token.span.end.column) return { token, index };
  }
  return null;
}

export function isJsxPunctuationOrTextToken(type: TokenType): boolean {
  return (
    type === TokenType.JSX_TEXT ||
    type === TokenType.JSX_TAG_OPEN ||
    type === TokenType.JSX_TAG_CLOSE ||
    type === TokenType.JSX_SLASH_CLOSE ||
    type === TokenType.JSX_CLOSING_TAG_OPEN ||
    type === TokenType.JSX_ATTRIBUTE_NAME
  );
}

export function isJsxTagNameToken(tokens: Token[], index: number): boolean {
  const tok = tokens[index];
  if (
    tok.type !== TokenType.IDENTIFIER &&
    tok.type !== TokenType.UPPER_IDENTIFIER
  ) {
    return false;
  }
  let i = index - 1;
  while (i >= 1 && tokens[i].type === TokenType.DOT) {
    const prev = tokens[i - 1];
    if (
      prev.type !== TokenType.IDENTIFIER &&
      prev.type !== TokenType.UPPER_IDENTIFIER
    ) {
      return false;
    }
    i -= 2;
  }
  if (i < 0) return false;
  return (
    tokens[i].type === TokenType.JSX_TAG_OPEN ||
    tokens[i].type === TokenType.JSX_CLOSING_TAG_OPEN
  );
}

function formatTagName(tagName: JSXTagName): string {
  if (tagName.kind === "Identifier" || tagName.kind === "UpperIdentifier") {
    return tagName.name;
  }
  return `${formatTagName(tagName.object as JSXTagName)}.${tagName.property.name}`;
}

function findJsxAttributeInList(
  tagName: JSXTagName,
  attributes: JSXElement["openingElement"]["attributes"],
  posLine: number,
  posCol: number,
): JsxAttrHit | null {
  for (const attr of attributes) {
    if (attr.kind === "JSXSpreadAttribute") {
      const nested = findJsxAttributeInExpr(attr.argument, posLine, posCol);
      if (nested) return nested;
      continue;
    }
    if (isPositionInSpan(posLine, posCol, attr.name.span)) {
      return { tagName, attr };
    }
    if (attr.value?.kind === "JSXExpressionContainer") {
      const nested = findJsxAttributeInExpr(
        attr.value.expression,
        posLine,
        posCol,
      );
      if (nested) return nested;
    }
  }
  return null;
}

function findJsxAttributeInExpr(
  expr: Expression,
  posLine: number,
  posCol: number,
): JsxAttrHit | null {
  switch (expr.kind) {
    case "JSXElement": {
      const inAttrs = findJsxAttributeInList(
        expr.openingElement.name,
        expr.openingElement.attributes,
        posLine,
        posCol,
      );
      if (inAttrs) return inAttrs;
      for (const child of expr.children) {
        if (
          child.kind === "JSXElement" ||
          child.kind === "JSXSelfClosingElement"
        ) {
          const nested = findJsxAttributeInExpr(child, posLine, posCol);
          if (nested) return nested;
        } else if (child.kind === "JSXExpressionContainer") {
          const nested = findJsxAttributeInExpr(
            child.expression,
            posLine,
            posCol,
          );
          if (nested) return nested;
        }
      }
      return null;
    }
    case "JSXSelfClosingElement":
      return findJsxAttributeInList(
        expr.name,
        expr.attributes,
        posLine,
        posCol,
      );
    case "FunctionExpression":
    case "MutBlockExpression":
      return expr.body.kind === "BlockStatement"
        ? findJsxAttributeInBlock(expr.body, posLine, posCol)
        : findJsxAttributeInExpr(expr.body, posLine, posCol);
    case "PipelineExpression":
    case "BinaryExpression":
      return (
        findJsxAttributeInExpr(expr.left, posLine, posCol) ??
        findJsxAttributeInExpr(expr.right, posLine, posCol)
      );
    case "UnaryExpression":
      return findJsxAttributeInExpr(expr.argument, posLine, posCol);
    case "CallExpression": {
      const inCallee = findJsxAttributeInExpr(expr.callee, posLine, posCol);
      if (inCallee) return inCallee;
      for (const arg of expr.args) {
        const inArg = findJsxAttributeInExpr(arg, posLine, posCol);
        if (inArg) return inArg;
      }
      return null;
    }
    case "MemberExpression":
      return findJsxAttributeInExpr(expr.object, posLine, posCol);
    case "IndexExpression":
      return (
        findJsxAttributeInExpr(expr.object, posLine, posCol) ??
        findJsxAttributeInExpr(expr.index, posLine, posCol)
      );
    case "RecordExpression": {
      for (const entry of expr.entries) {
        if (entry.kind === "ShorthandEntry") continue;
        const inner =
          entry.kind === "SpreadEntry" ? entry.argument : entry.value;
        const found = findJsxAttributeInExpr(inner, posLine, posCol);
        if (found) return found;
      }
      return null;
    }
    case "ArrayExpression": {
      for (const el of expr.elements) {
        const found = findJsxAttributeInExpr(el, posLine, posCol);
        if (found) return found;
      }
      return null;
    }
    case "MatchExpression": {
      const inSubj = expr.scrutinee
        ? findJsxAttributeInExpr(expr.scrutinee, posLine, posCol)
        : null;
      if (inSubj) return inSubj;
      for (const arm of expr.arms) {
        if (arm.guard) {
          const inGuard = findJsxAttributeInExpr(arm.guard, posLine, posCol);
          if (inGuard) return inGuard;
        }
        const inBody =
          arm.body.kind === "BlockStatement"
            ? findJsxAttributeInBlock(arm.body, posLine, posCol)
            : findJsxAttributeInExpr(arm.body, posLine, posCol);
        if (inBody) return inBody;
      }
      return null;
    }
    case "EffectBlockExpression": {
      for (const stmt of expr.body) {
        if (
          stmt.kind === "EffectBindStatement" ||
          stmt.kind === "EffectDiscardStatement"
        ) {
          const found = findJsxAttributeInExpr(stmt.effect, posLine, posCol);
          if (found) return found;
        } else if (stmt.kind === "EffectControlFlowStatement") {
          const found = findJsxAttributeInExpr(stmt.statement, posLine, posCol);
          if (found) return found;
        } else if (stmt.kind === "BindingDeclaration") {
          const found = findJsxAttributeInExpr(stmt.init, posLine, posCol);
          if (found) return found;
        } else if (stmt.kind === "AssignmentStatement") {
          const found = findJsxAttributeInExpr(stmt.value, posLine, posCol);
          if (found) return found;
        } else if (stmt.kind === "WhenStatement") {
          const inCond = findJsxAttributeInExpr(
            stmt.condition,
            posLine,
            posCol,
          );
          if (inCond) return inCond;
          const inCons = stmt.isEarlyReturn
            ? findJsxAttributeInExpr(
                stmt.consequent as Expression,
                posLine,
                posCol,
              )
            : findJsxAttributeInBlock(
                stmt.consequent as BlockStatement,
                posLine,
                posCol,
              );
          if (inCons) return inCons;
        }
      }
      return findJsxAttributeInExpr(expr.finalExpression, posLine, posCol);
    }
    case "StringLiteral":
    case "TemplateLiteral": {
      for (const part of expr.parts) {
        if (part.kind === "StringInterpolationPart") {
          const found = findJsxAttributeInExpr(
            part.expression,
            posLine,
            posCol,
          );
          if (found) return found;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

function findJsxAttributeInBlock(
  block: Pick<BlockStatement, "statements" | "finalExpression">,
  posLine: number,
  posCol: number,
): JsxAttrHit | null {
  for (const stmt of block.statements) {
    if (stmt.kind === "BindingDeclaration") {
      const found = findJsxAttributeInExpr(stmt.init, posLine, posCol);
      if (found) return found;
    } else if (stmt.kind === "AssignmentStatement") {
      const found = findJsxAttributeInExpr(stmt.value, posLine, posCol);
      if (found) return found;
    } else if (stmt.kind === "ExpressionStatement") {
      const found = findJsxAttributeInExpr(stmt.expression, posLine, posCol);
      if (found) return found;
    } else if (stmt.kind === "ReturnStatement") {
      const found = findJsxAttributeInExpr(stmt.argument, posLine, posCol);
      if (found) return found;
    } else if (stmt.kind === "WhenStatement") {
      const inCond = findJsxAttributeInExpr(stmt.condition, posLine, posCol);
      if (inCond) return inCond;
      const inCons = stmt.isEarlyReturn
        ? findJsxAttributeInExpr(stmt.consequent as Expression, posLine, posCol)
        : findJsxAttributeInBlock(
            stmt.consequent as BlockStatement,
            posLine,
            posCol,
          );
      if (inCons) return inCons;
    }
  }
  return block.finalExpression
    ? findJsxAttributeInExpr(block.finalExpression, posLine, posCol)
    : null;
}

function findJsxAttributeInProgram(
  program: Program,
  posLine: number,
  posCol: number,
): JsxAttrHit | null {
  for (const top of program.body) {
    const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (inner.kind === "BindingDeclaration") {
      const found = findJsxAttributeInExpr(inner.init, posLine, posCol);
      if (found) return found;
    } else if (inner.kind === "ExportDefaultDeclaration") {
      const found = findJsxAttributeInExpr(inner.expression, posLine, posCol);
      if (found) return found;
    }
  }
  return null;
}

export function findJsxAttributeHover(
  source: string,
  uri: string,
  posLine: number,
  posCol: number,
  tokens: Token[],
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const program = tryParseProgram(source, uri, tokens, cache);
  if (!program) return null;
  const hit = findJsxAttributeInProgram(program, posLine, posCol);
  if (!hit || hit.attr.kind !== "JSXAttribute") return null;

  const { tagName, attr } = hit;
  let paramType: TypeNode | undefined;
  let ownerProgram: Program | null = null;
  let ownerSource = source;
  let ownerUri = uri;
  let originInfo: string | undefined;

  if (
    tagName.kind === "MemberExpression" &&
    (tagName.object.kind === "Identifier" ||
      tagName.object.kind === "UpperIdentifier")
  ) {
    const member = resolveRecordMemberEntry(
      program,
      source,
      uri,
      tagName.object.name,
      tagName.property.name,
      tagName.object.span.start.line,
      tagName.object.span.start.column,
      documents,
      cache,
    );
    if (member && member.expr.kind === "FunctionExpression") {
      paramType = member.expr.params[0]?.typeAnnotation;
      ownerProgram = member.ownerProgram;
      ownerSource = member.ownerSource;
      ownerUri = member.ownerUri;
      originInfo = member.originInfo;
    }
  } else if (
    tagName.kind === "Identifier" ||
    tagName.kind === "UpperIdentifier"
  ) {
    const resolved = resolveBindingDeclaration(
      program,
      source,
      uri,
      tagName.name,
      tagName.span.start.line,
      tagName.span.start.column,
      documents,
      cache,
    );
    if (resolved) {
      ownerProgram = resolved.ownerProgram;
      ownerSource = resolved.ownerSource;
      ownerUri = resolved.ownerUri;
      originInfo = resolved.originInfo;
      if (resolved.decl.init.kind === "FunctionExpression") {
        paramType = resolved.decl.init.params[0]?.typeAnnotation;
      } else if (resolved.decl.typeAnnotation?.kind === "FunctionTypeNode") {
        paramType = resolved.decl.typeAnnotation.params[0]?.typeAnnotation;
      }
    }
  }

  if (!paramType || !ownerProgram) return null;
  const prop = findPropInTypeNode(
    paramType,
    attr.name.name,
    ownerProgram,
    ownerSource,
    ownerUri,
    documents,
    cache,
  );
  if (!prop) return null;

  const fullTag = formatTagName(tagName);
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: formatMarkdownHover(
        `${fullTag}.${attr.name.name}: ${prop.typeText}`,
        "prop",
        attr.name.name,
        prop.docComment,
        originInfo,
      ),
    },
    range: spanToRange(attr.name.span),
  };
}

export function findJsxTagHover(
  tokens: Token[],
  matchedIndex: number,
  posLine: number,
  posCol: number,
  source: string,
  uri: string,
  skipSymbol: boolean,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const token = tokens[matchedIndex];
  const isMemberSegment =
    matchedIndex >= 2 && tokens[matchedIndex - 1].type === TokenType.DOT;
  const hasMemberSuffix =
    matchedIndex + 2 < tokens.length &&
    tokens[matchedIndex + 1].type === TokenType.DOT;

  if (isMemberSegment) {
    const memberHover = formatRecordMemberHover(
      tokens,
      matchedIndex,
      source,
      uri,
      documents,
      cache,
    );
    if (memberHover) return memberHover;
  } else if (token.type === TokenType.UPPER_IDENTIFIER || hasMemberSuffix) {
    const astHover = findHoverInAst(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
      true,
    );
    if (astHover) return astHover;
  } else {
    // Lowercase intrinsic JSX tag (e.g. `<div>`, `<span>`)
    return null;
  }

  if (!skipSymbol && posCol < token.span.end.column) {
    return symbolHover(source, uri, token, undefined, documents, cache);
  }
  return null;
}
