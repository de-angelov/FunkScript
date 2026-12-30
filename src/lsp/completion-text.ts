import { CompletionItemKind } from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  Expression,
  Program,
  RecordExpression,
  SchemaDeclaration,
  ServiceDeclaration,
  TopLevelDeclaration,
  TypeNode,
} from "../ast/types.js";
import { Lexer } from "../lexer/lexer.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import { resolveModuleDoc } from "./module-document.js";
import { escapeRegExp } from "../regex.js";
import type { IndexedDocument } from "./completion-types.js";
import {
  formatBindingTarget,
  formatTypeNode,
  type FormatTypeOptions,
} from "./format-type.js";
import { getCleanPrefixAst, getParsedDocument } from "./parsed-documents.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

const COMPLETION_TYPE_FORMAT: FormatTypeOptions = {
  includeFunctionTypeParameters: false,
  compactEffectChannels: true,
  emptyRecordType: "{  }",
};

export const formatCompletionType = (typeNode: TypeNode): string =>
  formatTypeNode(typeNode, COMPLETION_TYPE_FORMAT);

export function tryParse(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  return getParsedDocument(source, uri, cache).ast;
}

/** Parse for completion, using parser recovery and a clean line prefix for lexer errors. */
export function parseCompletionAst(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  const parsed = getParsedDocument(source, uri, cache);
  return parsed.ast ?? parsed.partialAst ?? getCleanPrefixAst(parsed);
}

function completionTokens(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Token[] {
  const parsed = getParsedDocument(source, uri, cache);
  return parsed.tokens ?? parsed.partialTokens ?? [];
}

function unwrapDeclaration(top: TopLevelDeclaration): TopLevelDeclaration {
  return top.kind === "ExportDeclaration" ? top.declaration : top;
}

export function findBindingDeclaration(
  program: Program,
  name: string,
): BindingDeclaration | null {
  for (const top of program.body) {
    const decl = unwrapDeclaration(top);
    if (
      decl.kind === "BindingDeclaration" &&
      "name" in decl.id &&
      decl.id.name === name
    ) {
      return decl;
    }
  }
  return null;
}

function findSchemaDeclaration(
  program: Program,
  name: string,
): SchemaDeclaration | null {
  for (const top of program.body) {
    const decl = unwrapDeclaration(top);
    if (decl.kind === "SchemaDeclaration" && decl.id.name === name) {
      return decl;
    }
  }
  return null;
}

function findServiceDeclaration(
  program: Program,
  name: string,
): ServiceDeclaration | null {
  for (const top of program.body) {
    const decl = unwrapDeclaration(top);
    if (decl.kind === "ServiceDeclaration" && decl.id.name === name) {
      return decl;
    }
  }
  return null;
}

type ScannedMember = { name: string; detail: string };

function isLayoutToken(token: Token): boolean {
  return (
    token.type === TokenType.NEWLINE ||
    token.type === TokenType.INDENT ||
    token.type === TokenType.DEDENT ||
    token.type === TokenType.EOF
  );
}

function isIdentifierToken(token: Token | undefined): boolean {
  return (
    token?.type === TokenType.IDENTIFIER ||
    token?.type === TokenType.UPPER_IDENTIFIER
  );
}

function skipLayoutTokens(tokens: readonly Token[], index: number): number {
  let current = index;
  while (current < tokens.length) {
    const token = tokens[current];
    if (!token || !isLayoutToken(token)) break;
    current++;
  }
  return current;
}

function isBindingNamePosition(
  tokens: readonly Token[],
  index: number,
): boolean {
  let current = index;
  while (true) {
    let previous = current - 1;
    while (previous >= 0) {
      const prevToken = tokens[previous];
      if (
        !prevToken ||
        (prevToken.type !== TokenType.INDENT &&
          prevToken.type !== TokenType.DEDENT)
      ) {
        break;
      }
      previous--;
    }
    const prevToken = previous >= 0 ? tokens[previous] : undefined;
    if (!prevToken || prevToken.type === TokenType.NEWLINE) {
      return true;
    }
    const type = prevToken.type;
    if (
      type === TokenType.EXPORT ||
      type === TokenType.MUT ||
      type === TokenType.TAILREC
    ) {
      current = previous;
      continue;
    }
    return false;
  }
}

function scanBraceMembers(
  source: string,
  tokens: readonly Token[],
  openBraceIndex: number,
  options: { requireDetail: boolean; trackAngles: boolean },
): ScannedMember[] {
  const members: ScannedMember[] = [];
  let braceDepth = 1;
  let parenDepth = 0;
  let bracketDepth = 0;
  let angleDepth = 0;
  let segmentStart = openBraceIndex + 1;

  const flush = (endIndex: number) => {
    let start = segmentStart;
    while (start < endIndex) {
      const tok = tokens[start];
      if (!tok || !isLayoutToken(tok)) break;
      start++;
    }
    if (start >= endIndex) return;
    const startToken = tokens[start];
    if (!startToken || !isIdentifierToken(startToken)) return;
    if (tokens[start + 1]?.type !== TokenType.COLON) return;
    let last = endIndex - 1;
    while (last > start + 1) {
      const tok = tokens[last];
      if (!tok || !isLayoutToken(tok)) break;
      last--;
    }
    const detailStart = start + 2;
    const detailStartTok = tokens[detailStart];
    const lastTok = tokens[last];
    const detail =
      last >= detailStart && detailStartTok && lastTok
        ? source
            .slice(detailStartTok.span.start.offset, lastTok.span.end.offset)
            .trim()
        : "";
    if (options.requireDetail && !detail) return;
    members.push({ name: startToken.value, detail });
  };

  for (let i = openBraceIndex + 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || token.type === TokenType.EOF) break;
    if (
      braceDepth === 1 &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      (!options.trackAngles || angleDepth === 0) &&
      (token.type === TokenType.NEWLINE || token.type === TokenType.COMMA)
    ) {
      flush(i);
      segmentStart = i + 1;
      continue;
    }
    switch (token.type) {
      case TokenType.LBRACE:
        braceDepth++;
        break;
      case TokenType.RBRACE:
        if (braceDepth === 1) {
          flush(i);
          return members;
        }
        braceDepth--;
        break;
      case TokenType.LPAREN:
        parenDepth++;
        break;
      case TokenType.RPAREN:
        if (parenDepth > 0) parenDepth--;
        break;
      case TokenType.LBRACKET:
        bracketDepth++;
        break;
      case TokenType.RBRACKET:
        if (bracketDepth > 0) bracketDepth--;
        break;
      case TokenType.LT:
        if (options.trackAngles) angleDepth++;
        break;
      case TokenType.GT:
        if (options.trackAngles && angleDepth > 0) angleDepth--;
        break;
    }
  }
  flush(tokens.length);
  return members;
}

function findDeclarationBodyStart(
  tokens: readonly Token[],
  keyword: TokenType,
  name: string,
): number | null {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]?.type !== keyword) continue;
    const nameToken = tokens[i + 1];
    if (
      nameToken?.type !== TokenType.UPPER_IDENTIFIER ||
      nameToken.value !== name
    ) {
      continue;
    }
    let cursor = i + 2;
    while (cursor < tokens.length) {
      const cur = tokens[cursor];
      if (
        !cur ||
        cur.type === TokenType.EQ ||
        cur.type === TokenType.NEWLINE ||
        cur.type === TokenType.EOF
      ) {
        break;
      }
      cursor++;
    }
    if (tokens[cursor]?.type !== TokenType.EQ) continue;
    return skipLayoutTokens(tokens, cursor + 1);
  }
  return null;
}

function findBindingBodyStart(
  tokens: readonly Token[],
  name: string,
): number | null {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || !isIdentifierToken(tok) || tok.value !== name) continue;
    if (!isBindingNamePosition(tokens, i)) continue;
    let cursor = i + 1;
    while (cursor < tokens.length) {
      const cur = tokens[cursor];
      if (
        !cur ||
        cur.type === TokenType.EQ ||
        cur.type === TokenType.NEWLINE ||
        cur.type === TokenType.EOF
      ) {
        break;
      }
      cursor++;
    }
    if (tokens[cursor]?.type !== TokenType.EQ) continue;
    return skipLayoutTokens(tokens, cursor + 1);
  }
  return null;
}

function declarationHeaderPattern(
  keyword: "schema" | "service",
  name: string,
): RegExp {
  return new RegExp(
    `(?:^|\\n)[^\\S\\n]*(?:export[^\\S\\n]+)?${keyword}[^\\S\\n]+${escapeRegExp(name)}(?![\\p{ID_Continue}$])[^\\n]*?=\\s*\\{`,
    "u",
  );
}

function bindingHeaderPattern(name: string): RegExp {
  return new RegExp(
    `(?:^|\\n)[^\\S\\n]*(?:export[^\\S\\n]+)?(?:mut[^\\S\\n]+)?${escapeRegExp(name)}(?![\\p{ID_Continue}$])[^\\n]*?=\\s*\\{`,
    "u",
  );
}

function scanBracedDeclarationFallback(
  text: string,
  uri: string,
  header: RegExp,
  options: { requireDetail: boolean; trackAngles: boolean },
): ScannedMember[] {
  const match = header.exec(text);
  if (!match) return [];
  const body = text.slice(match.index + match[0].length - 1);
  const lexed = new Lexer(body, uri).tokenizeRecovering();
  if (lexed.tokens[0]?.type !== TokenType.LBRACE) return [];
  return scanBraceMembers(body, lexed.tokens, 0, options);
}

function scanUnionFallback(
  text: string,
  uri: string,
  schemaName: string,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const header = new RegExp(
    `(?:^|\\n)[^\\S\\n]*(?:export[^\\S\\n]+)?schema[^\\S\\n]+${escapeRegExp(schemaName)}(?![\\p{ID_Continue}$])[^\\n]*=\\s*(?=\\|)`,
    "u",
  ).exec(text);
  if (!header) return [];
  const body = text.slice(header.index + header[0].length);
  const lexed = new Lexer(body, uri).tokenizeRecovering();
  return scanUnionVariants(lexed.tokens, 0, schemaName);
}

function scanUnionVariants(
  tokens: readonly Token[],
  bodyStart: number,
  schemaName: string,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const variants: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  const declarationLine = tokens[bodyStart]?.span.start.line ?? 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let angleDepth = 0;
  for (let i = bodyStart; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || token.type === TokenType.EOF) break;
    if (
      token.span.start.line > declarationLine &&
      token.span.start.column === 1 &&
      token.type !== TokenType.BAR &&
      token.type !== TokenType.NEWLINE &&
      token.type !== TokenType.INDENT &&
      token.type !== TokenType.DEDENT
    ) {
      break;
    }
    if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      angleDepth === 0 &&
      token.type === TokenType.BAR
    ) {
      const next = skipLayoutTokens(tokens, i + 1);
      const candidate = tokens[next];
      if (candidate?.type === TokenType.UPPER_IDENTIFIER) {
        variants.push({
          name: candidate.value,
          kind: CompletionItemKind.EnumMember,
          detail: `${schemaName} variant`,
        });
      }
      continue;
    }
    switch (token.type) {
      case TokenType.LPAREN:
        parenDepth++;
        break;
      case TokenType.RPAREN:
        if (parenDepth > 0) parenDepth--;
        break;
      case TokenType.LBRACKET:
        bracketDepth++;
        break;
      case TokenType.RBRACKET:
        if (bracketDepth > 0) bracketDepth--;
        break;
      case TokenType.LT:
        angleDepth++;
        break;
      case TokenType.GT:
        if (angleDepth > 0) angleDepth--;
        break;
    }
  }
  return variants;
}

export function collectServiceMembersFromText(
  text: string,
  uri: string,
  serviceName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; detail: string }> {
  const ast = parseCompletionAst(text, uri, cache);
  if (ast) {
    const service = findServiceDeclaration(ast, serviceName);
    if (service) {
      return service.members.map((m) => ({
        name: m.name.name,
        detail: formatCompletionType(m.typeAnnotation),
      }));
    }
  }

  const scanOptions = { requireDetail: true, trackAngles: true };
  const tokens = completionTokens(text, uri, cache);
  const bodyStart = findDeclarationBodyStart(
    tokens,
    TokenType.SERVICE,
    serviceName,
  );
  if (bodyStart !== null && tokens[bodyStart]?.type === TokenType.LBRACE) {
    const members = scanBraceMembers(text, tokens, bodyStart, scanOptions);
    if (members.length > 0) return members;
  }
  return scanBracedDeclarationFallback(
    text,
    uri,
    declarationHeaderPattern("service", serviceName),
    scanOptions,
  );
}

export function collectSchemaMembersFromText(
  text: string,
  uri: string,
  schemaName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const ast = parseCompletionAst(text, uri, cache);
  if (ast) {
    const schema = findSchemaDeclaration(ast, schemaName);
    if (schema) {
      if (schema.body.kind === "RecordSchema") {
        return schema.body.fields.map((f) => ({
          name: f.name.name,
          kind: CompletionItemKind.Field,
          detail: formatCompletionType(f.typeAnnotation),
        }));
      }
      if (schema.body.kind === "TaggedUnionSchema") {
        return schema.body.variants.map((v) => ({
          name: v.name.name,
          kind: CompletionItemKind.EnumMember,
          detail: `${schemaName} variant`,
        }));
      }
      return [];
    }
  }

  const scanOptions = { requireDetail: true, trackAngles: true };
  const tokens = completionTokens(text, uri, cache);
  const bodyStart = findDeclarationBodyStart(
    tokens,
    TokenType.SCHEMA,
    schemaName,
  );
  if (bodyStart !== null && tokens[bodyStart]?.type === TokenType.LBRACE) {
    const fields = scanBraceMembers(text, tokens, bodyStart, scanOptions);
    if (fields.length > 0) {
      return fields.map((field) => ({
        name: field.name,
        kind: CompletionItemKind.Field,
        detail: field.detail,
      }));
    }
  }
  if (bodyStart !== null && tokens[bodyStart]?.type === TokenType.BAR) {
    const variants = scanUnionVariants(tokens, bodyStart, schemaName);
    if (variants.length > 0) return variants;
  }
  const fields = scanBracedDeclarationFallback(
    text,
    uri,
    declarationHeaderPattern("schema", schemaName),
    scanOptions,
  );
  if (fields.length > 0) {
    return fields.map((field) => ({
      name: field.name,
      kind: CompletionItemKind.Field,
      detail: field.detail,
    }));
  }
  return scanUnionFallback(text, uri, schemaName);
}

function inferExprDetail(expr: Expression): string {
  switch (expr.kind) {
    case "FunctionExpression": {
      const params = expr.params
        .map((p) =>
          p.typeAnnotation
            ? `${formatBindingTarget(p.name)}: ${formatCompletionType(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      const ret = expr.returnType
        ? formatCompletionType(expr.returnType)
        : "JSX.Element";
      return `(${params}) => ${ret}`;
    }
    case "RecordExpression":
      return "{ ... }";
    case "NumberLiteral":
      return "number";
    case "StringLiteral":
      return "string";
    case "RegexLiteral":
      return "RegExp";
    case "BooleanLiteral":
      return "boolean";
    default:
      return "property";
  }
}

function extractRecordFieldsFromRecordExpr(
  expr: RecordExpression,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  for (const entry of expr.entries) {
    if (entry.kind === "FieldEntry") {
      results.push({
        name: entry.key.name,
        kind:
          entry.value.kind === "FunctionExpression"
            ? CompletionItemKind.Function
            : CompletionItemKind.Property,
        detail: inferExprDetail(entry.value),
      });
    }
  }
  return results;
}

export function collectRecordBindingMembersFromText(
  text: string,
  uri: string,
  bindingName: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const ast = parseCompletionAst(text, uri, cache);
  if (ast) {
    const binding = findBindingDeclaration(ast, bindingName);
    if (binding) {
      if (binding.init.kind === "RecordExpression") {
        return extractRecordFieldsFromRecordExpr(binding.init);
      }
      if (binding.typeAnnotation?.kind === "RecordTypeNode") {
        return binding.typeAnnotation.fields.map((f) => ({
          name: f.name.name,
          kind: CompletionItemKind.Field,
          detail: formatCompletionType(f.typeAnnotation),
        }));
      }
      if (binding.typeAnnotation?.kind === "TypeReferenceNode") {
        return collectSchemaMembersFromText(
          text,
          uri,
          binding.typeAnnotation.name.name,
          cache,
        );
      }
    }
  }

  const scanOptions = { requireDetail: false, trackAngles: false };
  const tokens = completionTokens(text, uri, cache);
  const bodyStart = findBindingBodyStart(tokens, bindingName);
  if (bodyStart !== null && tokens[bodyStart]?.type === TokenType.LBRACE) {
    const members = scanBraceMembers(text, tokens, bodyStart, scanOptions);
    if (members.length > 0) {
      return members.map((member) => ({
        name: member.name,
        kind: CompletionItemKind.Property,
        detail: "property",
      }));
    }
  }
  return scanBracedDeclarationFallback(
    text,
    uri,
    bindingHeaderPattern(bindingName),
    scanOptions,
  ).map((member) => ({
    name: member.name,
    kind: CompletionItemKind.Property,
    detail: "property",
  }));
}

export function collectExportedSymbolsFromText(
  text: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Array<{ name: string; kind: CompletionItemKind; detail: string }> {
  const parsed = getParsedDocument(text, uri, cache);
  const program = parsed.ast ?? parsed.partialAst;
  const results: Array<{
    name: string;
    kind: CompletionItemKind;
    detail: string;
  }> = [];
  const seen = new Set<string>();
  if (program) {
    for (const top of program.body) {
      if (top.kind !== "ExportDeclaration") continue;
      const decl = top.declaration;
      if (decl.kind === "BindingDeclaration" && "name" in decl.id) {
        results.push({
          name: decl.id.name,
          kind:
            decl.init.kind === "FunctionExpression"
              ? CompletionItemKind.Function
              : CompletionItemKind.Variable,
          detail: inferExprDetail(decl.init),
        });
        seen.add(decl.id.name);
      } else if (decl.kind === "SchemaDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Struct,
          detail: "schema",
        });
        seen.add(decl.id.name);
      } else if (decl.kind === "ServiceDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Interface,
          detail: "service",
        });
        seen.add(decl.id.name);
      } else if (decl.kind === "ErrorDeclaration") {
        results.push({
          name: decl.id.name,
          kind: CompletionItemKind.Class,
          detail: "error",
        });
        seen.add(decl.id.name);
      }
    }
    if (parsed.ast) return results;
  }

  for (const found of text.matchAll(
    /^\s*export\s+(?:(?:schema|error|service|tailrec)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)/gmu,
  )) {
    const name = found[1];
    if (!name || seen.has(name)) continue;
    results.push({
      name,
      kind: CompletionItemKind.Variable,
      detail: "export",
    });
  }
  return results;
}

export function collectNamespaceImports(
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Map<string, { doc: IndexedDocument; modulePath: string }> {
  const namespaces = new Map<
    string,
    { doc: IndexedDocument; modulePath: string }
  >();
  for (const match of source.matchAll(
    /^\s*import\s+\*\s+as\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)\s+from\s+["']([^"']+)["']/gmu,
  )) {
    const localName = match[1];
    const modulePath = match[2];
    if (!localName || !modulePath) continue;
    const targetDoc = resolveModuleDoc(uri, modulePath, documents);
    if (targetDoc) {
      namespaces.set(localName, { doc: targetDoc, modulePath });
    }
  }
  return namespaces;
}

export function collectImportedSymbols(
  source: string,
  uri: string,
  documents: IndexedDocument[],
): Map<
  string,
  { doc: IndexedDocument; exportedName: string; modulePath: string }
> {
  const imported = new Map<
    string,
    { doc: IndexedDocument; exportedName: string; modulePath: string }
  >();
  for (const match of source.matchAll(
    /^\s*import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']([^"']+)["']/gm,
  )) {
    const specList = match[1];
    const modulePath = match[2];
    if (!specList || !modulePath) continue;
    const targetDoc = resolveModuleDoc(uri, modulePath, documents);
    if (!targetDoc) continue;
    for (const rawSpec of specList.split(",")) {
      const cleaned = rawSpec.trim().replace(/^type\s+/, "");
      if (!cleaned) continue;
      const aliasMatch =
        /^([\p{ID_Start}_$][\p{ID_Continue}$]*)\s+as\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)$/u.exec(
          cleaned,
        );
      const exportedName = aliasMatch?.[1] ?? cleaned;
      const localName = aliasMatch?.[2] ?? cleaned;
      imported.set(localName, { doc: targetDoc, exportedName, modulePath });
    }
  }
  return imported;
}
