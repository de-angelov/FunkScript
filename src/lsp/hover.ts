import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as Effect from "effect/Effect";
import ts from "typescript";
import {
  MarkupKind,
  type Hover,
  type Position,
} from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  BindingTarget,
  BlockStatement,
  EffectBindStatement,
  ErrorDeclaration,
  ExportDeclaration,
  Expression,
  FunctionExpression,
  ImportDeclaration,
  ImportSpecifier,
  JSXAttribute,
  JSXElement,
  JSXTagName,
  Parameter,
  Program,
  RecordFieldSchema,
  SchemaDeclaration,
  ServiceDeclaration,
  ServiceMember,
  TopLevelDeclaration,
  TypeNode,
  VariantDeclaration,
} from "../ast/types.js";
import { compileString, type CompileResult } from "../compiler.js";
import {
  collectFunSourceGraph,
  type FunSourceGraphEntry,
} from "../compiler/modules/source-graph.js";
import { funSourceToTypeScriptFile } from "../compiler/modules/source-files.js";
import { pipelineCompanionCandidates } from "../compiler/pipelines/catalog.js";
import { inferPipelineCompanions } from "../compiler/pipelines/companions.js";
import { resolveImportedSchemas } from "../compiler/schemas/imported-schemas.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { Emitter } from "../emitter/emitter.js";
import {
  FunScriptError,
  isExpectedUriError,
  isFileNotFoundError,
} from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import {
  BANNED_KEYWORDS,
  BANNED_SYMBOLS,
  TokenType,
  type Token,
} from "../lexer/tokens.js";
import { Parser } from "../parser/parser.js";
import { detectJsxContext } from "./completion.js";
import {
  DefinitionFinder,
  findDefinition,
  isPositionInSpan,
  spanToRange,
} from "./definition.js";
import { getHoverDocumentation } from "./docs.js";
import { getParsedDocument, ParsedDocumentCache } from "./parsed-documents.js";
import {
  createTextDocument,
  lineTextAt,
  type TextDocument,
} from "./text-document.js";

export interface HoverDocument {
  uri: string;
  text: string;
}

type JsxAttrHit = { tagName: JSXTagName; attr: JSXAttribute };

type AstDeclNode =
  | ExportDeclaration
  | SchemaDeclaration
  | ErrorDeclaration
  | ServiceDeclaration
  | BindingDeclaration
  | ImportSpecifier
  | VariantDeclaration
  | ServiceMember
  | RecordFieldSchema
  | Parameter
  | EffectBindStatement;

function isExpectedHoverError(error: unknown): boolean {
  return error instanceof FunScriptError || error instanceof URIError;
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function tryParseProgram(
  source: string,
  uri: string,
  _existingTokens?: Token[] | null,
  cache?: ParsedDocumentCache,
): Program | null {
  return getParsedDocument(source, uri, cache).ast;
}

function formatBindingTarget(target: BindingTarget): string {
  if (target.kind === "Identifier" || target.kind === "UpperIdentifier") {
    return target.name;
  }
  if (target.kind === "RecordPattern") {
    return `{ ${target.fields
      .map((f) =>
        f.pattern
          ? `${f.key.name}: ${formatBindingTarget(f.pattern as BindingTarget)}`
          : f.key.name,
      )
      .join(", ")} }`;
  }
  return `[${target.elements.map((e) => ("name" in e && typeof e.name === "object" && e.name && "name" in e.name ? String(e.name.name) : "_")).join(", ")}]`;
}

function formatTypeNode(typeNode: TypeNode): string {
  switch (typeNode.kind) {
    case "TypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(formatTypeNode).join(", ")}>`
          : "";
      return `${typeNode.name.name}${args}`;
    }
    case "QualifiedTypeReferenceNode": {
      const args =
        typeNode.typeArgs && typeNode.typeArgs.length > 0
          ? `<${typeNode.typeArgs.map(formatTypeNode).join(", ")}>`
          : "";
      return `${typeNode.parts.map((p) => p.name).join(".")}${args}`;
    }
    case "FunctionTypeNode": {
      const tp =
        typeNode.typeParams && typeNode.typeParams.length > 0
          ? `<${typeNode.typeParams.map((p) => p.name.name).join(", ")}>`
          : "";
      const params = typeNode.params
        .map((p) =>
          p.typeAnnotation
            ? `${formatBindingTarget(p.name)}: ${formatTypeNode(p.typeAnnotation)}`
            : formatBindingTarget(p.name),
        )
        .join(", ");
      return `${tp}(${params}) => ${formatTypeNode(typeNode.returnType)}`;
    }
    case "EffectTypeNode": {
      const parts = [formatTypeNode(typeNode.success)];
      if (typeNode.error) parts.push(formatTypeNode(typeNode.error));
      if (typeNode.requirements) {
        if (!typeNode.error) parts.push("never");
        parts.push(formatTypeNode(typeNode.requirements));
      }
      return `Effect<${parts.join(", ")}>`;
    }
    case "RecordTypeNode": {
      if (typeNode.fields.length === 0) return "{}";
      const fields = typeNode.fields
        .map(
          (f) =>
            `${f.name.name}${f.optional ? "?" : ""}: ${formatTypeNode(f.typeAnnotation)}`,
        )
        .join(", ");
      return `{ ${fields} }`;
    }
    case "ArrayTypeNode":
      return `Array<${formatTypeNode(typeNode.elementType)}>`;
    case "UnionTypeNode":
      return typeNode.types.map(formatTypeNode).join(" | ");
    case "IntersectionTypeNode":
      return typeNode.types.map(formatTypeNode).join(" & ");
    case "LiteralTypeNode":
      return typeof typeNode.value === "string"
        ? JSON.stringify(typeNode.value)
        : String(typeNode.value);
    case "ParenthesizedTypeNode":
      return `(${formatTypeNode(typeNode.typeNode)})`;
    case "TypeQueryNode":
      return "typeof ...";
    case "IndexedAccessTypeNode":
      return `${formatTypeNode(typeNode.objectType)}[${formatTypeNode(typeNode.indexType)}]`;
    case "TsEscapeTypeNode":
      return `ts { ${typeNode.code.trim()} }`;
  }
}

function inferQuickExprType(expr: Expression): string {
  switch (expr.kind) {
    case "NumberLiteral":
      return "number";
    case "StringLiteral":
      return "string";
    case "BooleanLiteral":
      return "boolean";
    case "ArrayExpression":
      return "Array<unknown>";
    case "RecordExpression":
      return "{ ... }";
    case "EffectBlockExpression":
      return "Effect<...>";
    case "JSXElement":
    case "JSXSelfClosingElement":
      return "JSX.Element";
    case "FunctionExpression":
      return formatFunctionSignature("fn", expr).replace(/^fn = /, "");
    default:
      return "unknown";
  }
}

function formatFunctionSignature(
  name: string,
  fn: FunctionExpression,
  explicitType?: TypeNode,
): string {
  if (explicitType) {
    return `${name}: ${formatTypeNode(explicitType)}`;
  }
  const tp =
    fn.typeParams && fn.typeParams.length > 0
      ? `<${fn.typeParams.map((p) => p.name.name).join(", ")}>`
      : "";
  const params = fn.params
    .map((p) =>
      p.typeAnnotation
        ? `${formatBindingTarget(p.name)}: ${formatTypeNode(p.typeAnnotation)}`
        : formatBindingTarget(p.name),
    )
    .join(", ");
  const ret = fn.returnType
    ? formatTypeNode(fn.returnType)
    : fn.body.kind === "BlockStatement"
      ? "unknown"
      : inferQuickExprType(fn.body);
  return `${name} = ${tp}(${params}) => ${ret}`;
}

function extractLeadingDocComment(
  source: string,
  oneBasedLine: number,
): string | null {
  const doc = createTextDocument(source);
  const commentLines: string[] = [];
  let idx = oneBasedLine - 2;
  while (idx >= 0) {
    const trimmed = (lineTextAt(doc, idx) ?? "").trim();
    if (trimmed.startsWith("//")) {
      commentLines.push(trimmed.replace(/^\/\/\/?\s?/, ""));
      idx--;
      continue;
    }
    break;
  }
  if (commentLines.length === 0) return null;
  return commentLines.reverse().join("\n").trim() || null;
}

function formatMarkdownHover(
  signature: string,
  kindLabel: string,
  name: string,
  docComment: string | null,
  originInfo?: string,
): string {
  const parts = [`\`\`\`funscript\n${signature}\n\`\`\``, "***"];
  const header = originInfo
    ? `**${kindLabel}** \`${name}\` — ${originInfo}`
    : `**${kindLabel}** \`${name}\``;
  parts.push(header);
  if (docComment) {
    parts.push(docComment);
  }
  return parts.join("\n\n");
}

function resolveRelativeModule(
  fromUri: string,
  modulePath: string,
  documents?: HoverDocument[],
): HoverDocument | null {
  if (!modulePath.startsWith(".")) return null;
  let base: string;
  try {
    base = resolve(dirname(fileURLToPath(fromUri)), modulePath);
  } catch (error) {
    if (!isExpectedUriError(error)) throw error;
    return null;
  }

  const candidates = [
    base,
    `${base}.fun`,
    `${base}.funs`,
    `${base}.funx`,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, "index.fun"),
    resolve(base, "index.funs"),
    resolve(base, "index.funx"),
  ];

  if (documents) {
    for (const doc of documents) {
      try {
        if (candidates.includes(fileURLToPath(doc.uri))) {
          return doc;
        }
      } catch (error) {
        if (!isExpectedUriError(error)) throw error;
      }
    }
  }

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        return {
          uri: pathToFileURL(candidate).href,
          text: readFileSync(candidate, "utf8"),
        };
      }
    } catch (error) {
      if (!isFileNotFoundError(error) && !isExpectedUriError(error))
        throw error;
    }
  }

  return null;
}

function findExportedDeclaration(
  program: Program,
  name: string,
): { outer: ExportDeclaration; decl: ExportDeclaration["declaration"] } | null {
  for (const entry of program.body) {
    if (entry.kind !== "ExportDeclaration") continue;
    if (
      "id" in entry.declaration &&
      "name" in entry.declaration.id &&
      entry.declaration.id.name === name
    ) {
      return { outer: entry, decl: entry.declaration };
    }
  }
  return null;
}

function findImportedDeclaration(
  program: Program,
  uri: string,
  localName: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  doc: HoverDocument;
  modulePath: string;
  outer: ExportDeclaration;
  decl: ExportDeclaration["declaration"];
} | null {
  for (const item of program.body) {
    if (item.kind !== "ImportDeclaration") continue;
    const spec = item.specifiers.find(
      (s) => (s.local ?? s.imported).name === localName,
    );
    if (!spec) continue;
    const modulePath = item.source.parts
      .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
      .join("");
    const targetDoc = resolveRelativeModule(uri, modulePath, documents);
    if (!targetDoc) continue;
    const targetAst = tryParseProgram(
      targetDoc.text,
      targetDoc.uri,
      null,
      cache,
    );
    if (!targetAst) continue;
    const found = findExportedDeclaration(targetAst, spec.imported.name);
    if (found) {
      return {
        doc: targetDoc,
        modulePath,
        outer: found.outer,
        decl: found.decl,
      };
    }
  }
  return null;
}

function formatSchemaSignature(
  decl: SchemaDeclaration,
  isExported: boolean,
): string {
  const prefix = isExported ? "export " : "";
  const tp =
    decl.typeParams && decl.typeParams.length > 0
      ? `<${decl.typeParams.map((p) => p.name.name).join(", ")}>`
      : "";
  const header = `${prefix}schema ${decl.id.name}${tp}`;
  switch (decl.body.kind) {
    case "RecordSchema": {
      if (decl.body.fields.length === 0) return `${header} = {}`;
      const fields = decl.body.fields
        .map((f) => `  ${f.name.name}: ${formatTypeNode(f.typeAnnotation)}`)
        .join("\n");
      return `${header} = {\n${fields}\n}`;
    }
    case "TaggedUnionSchema": {
      const variants = decl.body.variants
        .map((v) => {
          if (v.fields.length === 0) return `  | ${v.name.name}`;
          const fields = v.fields
            .map((f) => `${f.name.name}: ${formatTypeNode(f.typeAnnotation)}`)
            .join(", ");
          return `  | ${v.name.name}(${fields})`;
        })
        .join("\n");
      return `${header} =\n${variants}`;
    }
    case "StructuralUnionSchema":
      return `${header} = ${decl.body.members.map(formatTypeNode).join(" | ")}`;
    case "RefinementSchema":
      return `${header} = ${formatTypeNode(decl.body.baseType)} |> ...`;
    case "TypeSignatureSchema":
      return `${header} = ${formatTypeNode(decl.body.signature)}`;
    case "TsDerivedSchema":
      return `${header} = ts ${formatTypeNode(decl.body.targetType)}`;
    case "ImportedTsSchema":
      return `${header} = from ts<${formatTypeNode(decl.body.typeNode)}>`;
  }
}

function formatErrorSignature(
  decl: ErrorDeclaration,
  isExported: boolean,
): string {
  const prefix = isExported ? "export " : "";
  if (decl.fields.length === 0) {
    return `${prefix}error ${decl.id.name}`;
  }
  const fields = decl.fields
    .map((f) => `${f.name.name}: ${formatTypeNode(f.typeAnnotation)}`)
    .join(", ");
  return `${prefix}error ${decl.id.name}(${fields})`;
}

function formatServiceSignature(
  decl: ServiceDeclaration,
  isExported: boolean,
): string {
  const prefix = isExported ? "export " : "";
  if (decl.members.length === 0) {
    return `${prefix}service ${decl.id.name}`;
  }
  const members = decl.members
    .map((m) => `  ${m.name.name}: ${formatTypeNode(m.signature)}`)
    .join("\n");
  return `${prefix}service ${decl.id.name}\n${members}`;
}

function formatTopLevelDeclarationHover(
  decl:
    | SchemaDeclaration
    | ErrorDeclaration
    | ServiceDeclaration
    | BindingDeclaration,
  outer: TopLevelDeclaration,
  source: string,
  originInfo?: string,
): string {
  const isExported = outer.kind === "ExportDeclaration";
  const docComment = extractLeadingDocComment(source, outer.span.start.line);

  switch (decl.kind) {
    case "SchemaDeclaration":
      return formatMarkdownHover(
        formatSchemaSignature(decl, isExported),
        "schema",
        decl.id.name,
        docComment,
        originInfo,
      );
    case "ErrorDeclaration":
      return formatMarkdownHover(
        formatErrorSignature(decl, isExported),
        "error",
        decl.id.name,
        docComment,
        originInfo,
      );
    case "ServiceDeclaration":
      return formatMarkdownHover(
        formatServiceSignature(decl, isExported),
        "service",
        decl.id.name,
        docComment,
        originInfo,
      );
    case "BindingDeclaration": {
      const bindingName = formatBindingTarget(decl.id);
      const prefix = `${isExported ? "export " : ""}${decl.isMut ? "mut " : ""}`;
      if (decl.init.kind === "FunctionExpression") {
        const sig = `${prefix}${formatFunctionSignature(bindingName, decl.init, decl.typeAnnotation)}`;
        return formatMarkdownHover(
          sig,
          "function",
          bindingName,
          docComment,
          originInfo,
        );
      }
      const typeStr = decl.typeAnnotation
        ? `: ${formatTypeNode(decl.typeAnnotation)}`
        : ` = ${inferQuickExprType(decl.init)}`;
      return formatMarkdownHover(
        `${prefix}${bindingName}${typeStr}`,
        "binding",
        bindingName,
        docComment,
        originInfo,
      );
    }
  }
}

function findHoverInAst(
  source: string,
  uri: string,
  posLine: number,
  posCol: number,
  tokens?: Token[] | null,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const program = tryParseProgram(source, uri, tokens, cache);
  if (!program) return null;

  const finder = new DefinitionFinder(posLine, posCol);
  const match = finder.find(program);
  if (!match) return null;

  const range = spanToRange(match.originNode.span);
  const declNode = match.declarationNode as AstDeclNode;

  if (declNode.kind === "ExportDeclaration") {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatTopLevelDeclarationHover(
          declNode.declaration,
          declNode,
          source,
        ),
      },
      range,
    };
  }

  if (
    declNode.kind === "SchemaDeclaration" ||
    declNode.kind === "ErrorDeclaration" ||
    declNode.kind === "ServiceDeclaration" ||
    declNode.kind === "BindingDeclaration"
  ) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatTopLevelDeclarationHover(declNode, declNode, source),
      },
      range,
    };
  }

  if (declNode.kind === "ImportSpecifier") {
    const spec = declNode;
    const importDecl = program.body.find(
      (entry): entry is ImportDeclaration =>
        entry.kind === "ImportDeclaration" && entry.specifiers.includes(spec),
    );
    if (!importDecl) return null;
    const localName = (spec.local ?? spec.imported).name;
    const imported = findImportedDeclaration(
      program,
      uri,
      localName,
      documents,
      cache,
    );
    if (!imported) return null;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatTopLevelDeclarationHover(
          imported.decl,
          imported.outer,
          imported.doc.text,
          `imported from \`${imported.modulePath}\``,
        ),
      },
      range,
    };
  }

  return null;
}

function findTokenAtPosition(
  tokens: Token[],
  posLine: number,
  posCol: number,
): { token: Token; index: number } | null {
  const lineTokens: { token: Token; index: number }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.span.start.line === posLine) {
      lineTokens.push({ token: t, index: i });
    }
  }
  if (lineTokens.length === 0) return null;

  for (const entry of lineTokens) {
    if (
      posCol >= entry.token.span.start.column &&
      posCol < entry.token.span.end.column
    ) {
      return entry;
    }
  }
  for (const entry of lineTokens) {
    if (posCol === entry.token.span.end.column) {
      return entry;
    }
  }
  return null;
}

function isJsxPunctuationOrTextToken(type: TokenType): boolean {
  return (
    type === TokenType.JSX_TEXT ||
    type === TokenType.JSX_TAG_OPEN ||
    type === TokenType.JSX_TAG_CLOSE ||
    type === TokenType.JSX_SLASH_CLOSE ||
    type === TokenType.JSX_CLOSING_TAG_OPEN ||
    type === TokenType.JSX_ATTRIBUTE_NAME
  );
}

function isJsxTagNameToken(tokens: Token[], index: number): boolean {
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

function resolveBindingDeclaration(
  program: Program,
  source: string,
  uri: string,
  name: string,
  usageLine: number,
  usageCol: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  decl: BindingDeclaration;
  ownerProgram: Program;
  ownerSource: string;
  ownerUri: string;
  originInfo?: string;
} | null {
  const def = new DefinitionFinder(usageLine, usageCol).find(program);
  if (def) {
    const declNode = def.declarationNode as AstDeclNode;
    const raw =
      declNode.kind === "ExportDeclaration" ? declNode.declaration : declNode;
    if (raw.kind === "BindingDeclaration") {
      return {
        decl: raw,
        ownerProgram: program,
        ownerSource: source,
        ownerUri: uri,
      };
    }
    if (raw.kind === "ImportSpecifier") {
      const localName = (raw.local ?? raw.imported).name;
      const imported = findImportedDeclaration(
        program,
        uri,
        localName,
        documents,
        cache,
      );
      if (imported && imported.decl.kind === "BindingDeclaration") {
        const ownerProgram = tryParseProgram(
          imported.doc.text,
          imported.doc.uri,
          null,
          cache,
        );
        if (ownerProgram) {
          return {
            decl: imported.decl,
            ownerProgram,
            ownerSource: imported.doc.text,
            ownerUri: imported.doc.uri,
            originInfo: `imported from \`${imported.modulePath}\``,
          };
        }
      }
    }
  }

  for (const top of program.body) {
    const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (
      inner.kind === "BindingDeclaration" &&
      "name" in inner.id &&
      inner.id.name === name
    ) {
      return {
        decl: inner,
        ownerProgram: program,
        ownerSource: source,
        ownerUri: uri,
      };
    }
  }

  const imported = findImportedDeclaration(
    program,
    uri,
    name,
    documents,
    cache,
  );
  if (imported && imported.decl.kind === "BindingDeclaration") {
    const ownerProgram = tryParseProgram(
      imported.doc.text,
      imported.doc.uri,
      null,
      cache,
    );
    if (ownerProgram) {
      return {
        decl: imported.decl,
        ownerProgram,
        ownerSource: imported.doc.text,
        ownerUri: imported.doc.uri,
        originInfo: `imported from \`${imported.modulePath}\``,
      };
    }
  }
  return null;
}

function resolveRecordMemberEntry(
  program: Program,
  source: string,
  uri: string,
  objectName: string,
  memberName: string,
  usageLine: number,
  usageCol: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  expr: Expression;
  ownerProgram: Program;
  ownerSource: string;
  ownerUri: string;
  originInfo?: string;
} | null {
  const resolved = resolveBindingDeclaration(
    program,
    source,
    uri,
    objectName,
    usageLine,
    usageCol,
    documents,
    cache,
  );
  if (!resolved || resolved.decl.init.kind !== "RecordExpression") {
    return null;
  }
  const rec = resolved.decl.init;
  const field = rec.entries.find(
    (e) => e.kind === "FieldEntry" && e.key.name === memberName,
  );
  if (!field || field.kind !== "FieldEntry") {
    return null;
  }
  return {
    expr: field.value,
    ownerProgram: resolved.ownerProgram,
    ownerSource: resolved.ownerSource,
    ownerUri: resolved.ownerUri,
    originInfo: resolved.originInfo,
  };
}

function findPropInTypeNode(
  typeNode: TypeNode,
  propName: string,
  ownerProgram: Program,
  ownerSource: string,
  ownerUri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): { typeText: string; docComment: string | null } | null {
  if (typeNode.kind === "RecordTypeNode") {
    const field = typeNode.fields.find((f) => f.name.name === propName);
    if (!field) return null;
    return {
      typeText: formatTypeNode(field.typeAnnotation),
      docComment: extractLeadingDocComment(ownerSource, field.span.start.line),
    };
  }
  if (typeNode.kind === "TypeReferenceNode") {
    const schemaName = typeNode.name.name;
    let targetSchema: SchemaDeclaration | null = null;
    let schemaSource = ownerSource;

    for (const top of ownerProgram.body) {
      const inner = top.kind === "ExportDeclaration" ? top.declaration : top;
      if (inner.kind === "SchemaDeclaration" && inner.id.name === schemaName) {
        targetSchema = inner;
        break;
      }
    }

    if (!targetSchema) {
      const imported = findImportedDeclaration(
        ownerProgram,
        ownerUri,
        schemaName,
        documents,
        cache,
      );
      if (imported && imported.decl.kind === "SchemaDeclaration") {
        targetSchema = imported.decl;
        schemaSource = imported.doc.text;
      }
    }

    if (!targetSchema) return null;
    if (targetSchema.body.kind === "RecordSchema") {
      const field = targetSchema.body.fields.find(
        (f) => f.name.name === propName,
      );
      if (!field) return null;
      return {
        typeText: formatTypeNode(field.typeAnnotation),
        docComment: extractLeadingDocComment(
          schemaSource,
          field.span.start.line,
        ),
      };
    }
  }
  return null;
}

function findJsxAttributeHover(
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

function formatRecordMemberHover(
  tokens: Token[],
  matchedIndex: number,
  source: string,
  uri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (
    matchedIndex < 2 ||
    tokens[matchedIndex - 1].type !== TokenType.DOT ||
    (tokens[matchedIndex - 2].type !== TokenType.UPPER_IDENTIFIER &&
      tokens[matchedIndex - 2].type !== TokenType.IDENTIFIER)
  ) {
    return null;
  }
  const program = tryParseProgram(source, uri, tokens, cache);
  if (!program) return null;
  const objTok = tokens[matchedIndex - 2];
  const token = tokens[matchedIndex];
  const recMember = resolveRecordMemberEntry(
    program,
    source,
    uri,
    objTok.value,
    token.value,
    objTok.span.start.line,
    objTok.span.start.column,
    documents,
    cache,
  );
  if (!recMember) return null;
  const sig =
    recMember.expr.kind === "FunctionExpression"
      ? formatFunctionSignature(
          `${objTok.value}.${token.value}`,
          recMember.expr,
        )
      : `${objTok.value}.${token.value}: ${inferQuickExprType(recMember.expr)}`;
  const docComment = extractLeadingDocComment(
    recMember.ownerSource,
    recMember.expr.span.start.line,
  );
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: formatMarkdownHover(
        sig,
        recMember.expr.kind === "FunctionExpression" ? "function" : "property",
        `${objTok.value}.${token.value}`,
        docComment,
        recMember.originInfo,
      ),
    },
    range: spanToRange(token.span),
  };
}

function findJsxTagHover(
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
    );
    if (astHover) return astHover;
  } else {
    // Lowercase intrinsic JSX tag (e.g. `<div>`, `<span>`)
    return null;
  }

  if (!skipSymbol && posCol < token.span.end.column) {
    return symbolHover(source, uri, token);
  }
  return null;
}

function collectHoverSources(
  filename: string,
  source: string,
): {
  virtualSources: ReadonlyMap<string, string>;
  auxiliary: ReadonlyMap<string, string>;
} {
  const absolute = resolve(filename);
  let graph: FunSourceGraphEntry[];
  try {
    graph = collectFunSourceGraph([absolute], {
      cwd: dirname(absolute),
      sources: new Map([[absolute, source]]),
    });
  } catch {
    graph = [{ file: absolute, source }];
  }

  const virtualSources = new Map(
    graph.map((entry) => [entry.file, entry.source]),
  );
  const auxiliary = new Map<string, string>();
  for (const entry of graph) {
    if (entry.file === absolute) continue;
    const virtualFile = funSourceToTypeScriptFile(entry.file);
    if (!virtualFile) continue;
    try {
      const ast = new Parser(
        new Lexer(entry.source, entry.file).tokenize(),
        entry.file,
        entry.source,
      ).parse();
      auxiliary.set(
        virtualFile,
        new Emitter(ast, undefined, {
          allowAmbiguousPipeline: true,
          isJsx: entry.file.endsWith(".funx"),
        }).emit(),
      );
    } catch (error) {
      if (!(error instanceof FunScriptError)) throw error;
    }
  }

  return { virtualSources, auxiliary };
}

function symbolHover(
  source: string,
  uri: string,
  token: Token,
  companion?: string,
): Hover | null {
  if (
    token.type !== TokenType.IDENTIFIER &&
    token.type !== TokenType.UPPER_IDENTIFIER
  )
    return null;
  try {
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const { virtualSources, auxiliary } = collectHoverSources(filename, source);
    const context = new TypeScriptCompilationContext(filename);
    const result = Effect.runSync(
      compileString(source, filename, {
        context,
        sourcemap: false,
        virtualSources,
      }),
    );
    context.setAuxiliarySources(auxiliary);
    return symbolHoverFromResult(source, token, context, result, companion);
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

function symbolHoverFromResult(
  source: string,
  token: Token,
  context: TypeScriptCompilationContext,
  result: CompileResult,
  companion?: string,
): Hover | null {
  try {
    const schemaDeclaration = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "ImportedTsSchema" &&
        decl.id.span.start.offset === token.span.start.offset
        ? [decl]
        : [];
    });
    if (schemaDeclaration.length === 1) {
      const decl = schemaDeclaration[0];
      const signature = source.slice(
        decl.id.span.start.offset,
        decl.body.span.end.offset,
      );
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: `\`\`\`funscript\nschema ${signature}\n\`\`\``,
        },
        range: spanToRange(token.span),
      };
    }
    const schema = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "RecordSchema" &&
        decl.id.span.start.offset === token.span.start.offset
        ? [decl]
        : [];
    });
    if (schema.length === 1) {
      const decl = schema[0];
      const generated = ts.createSourceFile(
        "hover.tsx",
        result.typescript,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const hasValue = generated.statements.some(
        (statement) =>
          ts.isVariableStatement(statement) &&
          statement.declarationList.declarations.some(
            (binding) =>
              ts.isIdentifier(binding.name) &&
              binding.name.text === decl.id.name,
          ),
      );
      const hasType = generated.statements.some(
        (statement) =>
          ts.isTypeAliasDeclaration(statement) &&
          statement.name.text === decl.id.name,
      );
      if (hasType) {
        const params = decl.typeParams?.map((param) => param.name.name) ?? [];
        const name = `${decl.id.name}${params.length ? `<${params.join(", ")}>` : ""}`;
        const detail = hasValue
          ? params.length
            ? `**Generic data schema** \`${name}\`\n\nCall \`${decl.id.name}(${params.map((param) => `schemaFor${param}`).join(", ")})\` with runtime schemas to create a decoder. The type describes decoded data.`
            : `**Data schema** \`${name}\`\n\nThis declaration provides a runtime schema and a decoded data type.`
          : `**Compile-time contract** \`${name}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
        return {
          contents: { kind: MarkupKind.Markdown, value: detail },
          range: spanToRange(token.span),
        };
      }
    }
    const checked = context.check(result.typescript);
    if (!checked) return null;
    const found = new Map<ts.Symbol, ts.Identifier>();
    const candidates: Array<{
      symbol: ts.Symbol;
      node: ts.Identifier;
      line: number;
      character: number;
    }> = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        node.text === token.value &&
        (!companion ||
          (ts.isPropertyAccessExpression(node.parent) &&
            node.parent.name === node &&
            ts.isIdentifier(node.parent.expression) &&
            node.parent.expression.text === companion))
      ) {
        const symbol = checked.checker.getSymbolAtLocation(node);
        if (symbol) {
          found.set(symbol, node);
          const pos = checked.sourceFile.getLineAndCharacterOfPosition(
            node.getStart(checked.sourceFile),
          );
          candidates.push({
            symbol,
            node,
            line: pos.line,
            character: pos.character,
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(checked.sourceFile);
    if (candidates.length === 0) return null;
    let symbol: ts.Symbol;
    let node: ts.Identifier;
    if (found.size === 1) {
      [symbol, node] = [...found.entries()][0];
    } else {
      const targetLine = token.span.start.line - 1;
      const targetChar = token.span.start.column - 1;
      candidates.sort((a, b) => {
        const lineDiff =
          Math.abs(a.line - targetLine) - Math.abs(b.line - targetLine);
        if (lineDiff !== 0) return lineDiff;
        return (
          Math.abs(a.character - targetChar) -
          Math.abs(b.character - targetChar)
        );
      });
      symbol = candidates[0].symbol;
      node = candidates[0].node;
    }
    const valueType = checked.checker.getTypeOfSymbolAtLocation(symbol, node);
    const resolvedType =
      valueType.flags & ts.TypeFlags.Any &&
      symbol.flags & ts.SymbolFlags.TypeAlias
        ? checked.checker.getDeclaredTypeOfSymbol(symbol)
        : valueType;
    if (
      resolvedType.flags & ts.TypeFlags.Any ||
      checked.checker.typeToString(resolvedType, node) === token.value ||
      checked.checker
        .typeToString(resolvedType, node)
        .startsWith(`${token.value}<`)
    ) {
      const location = findDefinition(
        source,
        "file:///hover.fun",
        {
          line: token.span.start.line - 1,
          character: token.span.start.column - 1,
        },
        true,
      );
      const target = Array.isArray(location)
        ? location[0]?.targetSelectionRange.start
        : undefined;
      const declaration = result.ast.body.flatMap((entry) => {
        const decl =
          entry.kind === "ExportDeclaration" ? entry.declaration : entry;
        return decl.kind === "SchemaDeclaration" &&
          target &&
          decl.id.span.start.line - 1 === target.line &&
          decl.id.span.start.column - 1 === target.character
          ? [decl]
          : [];
      });
      if (declaration.length === 1) {
        const decl = declaration[0];
        const signature = source.slice(
          decl.id.span.start.offset,
          decl.body.span.end.offset,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: `\`\`\`funscript\nschema ${signature}\n\`\`\``,
          },
          range: spanToRange(token.span),
        };
      }
    }
    const type = checked.checker.typeToString(
      resolvedType,
      node,
      ts.TypeFormatFlags.NoTruncation,
    );
    const documented =
      symbol.flags & ts.SymbolFlags.Alias
        ? checked.checker.getAliasedSymbol(symbol)
        : symbol;
    let docs = ts.displayPartsToString(
      documented.getDocumentationComment(checked.checker),
    );
    // FunkScript comments are not emitted into TypeScript; recover a doc block
    // only when this name has one unambiguous top-level declaration.
    const declarations = result.ast.body.flatMap((entry) => {
      const decl =
        entry.kind === "ExportDeclaration" ? entry.declaration : entry;
      return decl.kind === "BindingDeclaration" &&
        "name" in decl.id &&
        decl.id.name === token.value
        ? [entry]
        : [];
    });
    if (declarations.length === 1) {
      const before = source.slice(0, declarations[0].span.start.offset);
      const comment = before.match(
        /(?:^|\n)((?:[ \t]*\/\/\/[^\n]*\n)+)[ \t]*$/,
      );
      if (comment)
        docs = comment[1]
          .split("\n")
          .map((line) => line.replace(/^\s*\/\/\/ ?/, ""))
          .join("\n")
          .trim();
    }
    const tags = documented
      .getJsDocTags(checked.checker)
      .map(
        (tag) =>
          `@${tag.name}${tag.text ? ` ${ts.displayPartsToString(tag.text)}` : ""}`,
      )
      .join("\n");
    const details = [docs, tags].filter(Boolean).join("\n\n");
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `\`\`\`ts\n${token.value}: ${type}\n\`\`\`${details ? `\n\n${details}` : ""}`,
      },
      range: spanToRange(token.span),
    };
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

function importedSchemaHover(
  source: string,
  uri: string,
  position: Position,
  cache?: ParsedDocumentCache,
): Hover | null {
  try {
    const program = getParsedDocument(source, uri, cache).ast;
    if (!program) return null;
    const decls = program.body.flatMap((item) => {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      return decl.kind === "SchemaDeclaration" &&
        decl.body.kind === "ImportedTsSchema"
        ? [decl]
        : [];
    });
    const target = decls.find((decl) => {
      const p = decl.id.span.start;
      const e = decl.id.span.end;
      return (
        position.line === p.line - 1 &&
        position.character >= p.column - 1 &&
        position.character <= e.column - 1
      );
    });
    if (!target) return null;

    const context = new TypeScriptCompilationContext(uri);
    const schemas = resolveImportedSchemas(program, context);
    const checked = context.check(
      new Emitter(program, undefined, { importedSchemas: schemas }).emit(),
    );
    if (!checked) return null;
    const typeName =
      target.body.kind === "ImportedTsSchema" &&
      target.body.typeNode.kind === "TypeReferenceNode"
        ? target.body.typeNode.name.name
        : target.id.name;
    const alias = checked.sourceFile.statements.find(
      (node): node is ts.TypeAliasDeclaration =>
        ts.isTypeAliasDeclaration(node) && node.name.text === typeName,
    );
    const importedType = alias
      ? checked.checker.getTypeFromTypeNode(alias.type)
      : undefined;
    const structure =
      importedType && importedType.getProperties().length > 0
        ? `{ ${importedType
            .getProperties()
            .map(
              (property) =>
                `${property.name}${property.flags & ts.SymbolFlags.Optional ? "?" : ""}: ${checked.checker.typeToString(checked.checker.getTypeOfSymbolAtLocation(property, alias!), alias, ts.TypeFormatFlags.NoTruncation)}`,
            )
            .join("; ")} }`
        : importedType
          ? checked.checker.typeToString(
              importedType,
              alias,
              ts.TypeFormatFlags.NoTruncation,
            )
          : "unknown";
    const schema = schemas.get(target.id.name);
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `**${target.id.name}**\n\nTypeScript type:\n\n\`\`\`ts\n${structure}\n\`\`\`\n\nEffect Schema:\n\n\`\`\`ts\n${schema ?? "Schema.Unknown"}\n\`\`\``,
      },
      range: spanToRange(target.id.span),
    };
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}

function findHoverInTokens(
  tokens: Token[],
  posLine: number,
  posCol: number,
  currentLine: string,
  source: string,
  uri: string,
  skipSymbol = false,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const matched = findTokenAtPosition(tokens, posLine, posCol);
  if (!matched) {
    return null;
  }

  const { token, index: matchedIndex } = matched;

  if (token.type === TokenType.JSX_ATTRIBUTE_NAME) {
    return findJsxAttributeHover(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
    );
  }

  if (isJsxPunctuationOrTextToken(token.type)) {
    return null;
  }

  if (isJsxTagNameToken(tokens, matchedIndex)) {
    return findJsxTagHover(
      tokens,
      matchedIndex,
      posLine,
      posCol,
      source,
      uri,
      skipSymbol,
      documents,
      cache,
    );
  }

  // Case A: token is a member after a dot (e.g. `succeed` in `Effect.succeed` or `scoped` in `Layer.scoped`)
  if (
    matchedIndex >= 2 &&
    tokens[matchedIndex - 1].type === TokenType.DOT &&
    (tokens[matchedIndex - 2].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex - 2].type === TokenType.IDENTIFIER)
  ) {
    const prefix = tokens[matchedIndex - 2].value;
    const qualified = `${prefix}.${token.value}`;
    const doc = getHoverDocumentation(qualified);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: tokens[matchedIndex - 2].span.start,
          end: token.span.end,
        }),
      };
    }
  }

  // Case B: cursor is directly on the DOT between prefix and member (e.g. `.` in `Effect.succeed`)
  if (
    token.type === TokenType.DOT &&
    matchedIndex >= 1 &&
    matchedIndex + 1 < tokens.length &&
    (tokens[matchedIndex - 1].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex - 1].type === TokenType.IDENTIFIER) &&
    (tokens[matchedIndex + 1].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex + 1].type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${tokens[matchedIndex - 1].value}.${tokens[matchedIndex + 1].value}`;
    const doc = getHoverDocumentation(qualified);
    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: tokens[matchedIndex - 1].span.start,
          end: tokens[matchedIndex + 1].span.end,
        }),
      };
    }
  }

  // Case C: cursor is on prefix followed by DOT and member (e.g. `Effect` in `Effect.succeed`)
  if (
    matchedIndex + 2 < tokens.length &&
    tokens[matchedIndex + 1].type === TokenType.DOT &&
    (tokens[matchedIndex + 2].type === TokenType.UPPER_IDENTIFIER ||
      tokens[matchedIndex + 2].type === TokenType.IDENTIFIER)
  ) {
    const qualified = `${token.value}.${tokens[matchedIndex + 2].value}`;
    const doc = getHoverDocumentation(qualified);

    // If the token itself has documentation (like `Effect` or `Layer`), prioritize the token's own doc
    // when the qualified access is also a known catalog entry; otherwise prefer user symbol hover.
    const ownDoc = getHoverDocumentation(token.value);
    if (ownDoc && doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: ownDoc,
        },
        range: spanToRange(token.span),
      };
    }

    if (doc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: doc,
        },
        range: spanToRange({
          start: token.span.start,
          end: tokens[matchedIndex + 2].span.end,
        }),
      };
    }

    if (!skipSymbol && posCol < token.span.end.column) {
      const tsHover = symbolHover(source, uri, token);
      if (tsHover) return tsHover;
    }

    if (ownDoc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: ownDoc,
        },
        range: spanToRange(token.span),
      };
    }
  }

  // Check banned keywords
  if (BANNED_KEYWORDS[token.value]) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `**Disallowed in FunkScript**: ${BANNED_KEYWORDS[token.value]}`,
      },
      range: spanToRange(token.span),
    };
  }

  // A bare stage can be legal only when the source proves its companion. Give
  // the user the exact explicit alternatives before they invoke the compiler.
  if (currentLine.slice(0, token.span.start.column - 1).includes("|>")) {
    const candidates = pipelineCompanionCandidates(token.value);
    if (candidates.length > 1) {
      try {
        const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
        const ast = tryParseProgram(source, uri, tokens, cache);
        if (ast) {
          const resolution = inferPipelineCompanions(
            ast,
            new TypeScriptCompilationContext(filename),
          ).stageResolutions.get(token.span.start.offset);
          if (resolution) {
            const resolved = `${resolution.module}.${resolution.method}`;
            const typedHover = skipSymbol
              ? null
              : symbolHover(source, uri, token, resolution.module);
            const typedDetails = typedHover?.contents;
            return {
              contents: {
                kind: MarkupKind.Markdown,
                value: `Resolves to \`${resolved}\`.${typeof typedDetails === "object" && "value" in typedDetails ? `\n\n${typedDetails.value}` : ""}`,
              },
              range: spanToRange(token.span),
            };
          }
        }
      } catch (error) {
        // Incomplete or ambiguous documents still get the candidate guidance.
        if (!isExpectedHoverError(error)) throw error;
      }
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: `**Potentially ambiguous pipeline stage** \`${token.value}\` is provided by ${candidates.map((module) => `\`${module}.${token.value}\``).join(", ")}. If the pipeline source cannot prove one module, write an explicit namespace.`,
        },
        range: spanToRange(token.span),
      };
    }
  }

  // Try TypeScript symbol hover before static DOC_CATALOG fallback so user
  // identifiers/member accesses named `map`, `filter`, `fail`, `record`, `error`,
  // etc. show their inferred TS type instead of static Effect docs.
  if (!skipSymbol && posCol < token.span.end.column) {
    const tsHover = symbolHover(source, uri, token);
    if (tsHover) return tsHover;
  }

  // Case D: Individual keyword, operator, primitive, or Effect function
  const doc = getHoverDocumentation(token.value);
  if (doc) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: doc,
      },
      range: spanToRange(token.span),
    };
  }

  return null;
}

function isSuppressedInFunxLineFallback(
  doc: TextDocument,
  lineIndex: number,
  charIndex: number,
  uri: string,
): boolean {
  if (!uri.endsWith(".funx")) return false;
  const currentLine = lineTextAt(doc, lineIndex) ?? "";
  const upToCursor = doc.getText({
    start: { line: 0, character: 0 },
    end: { line: lineIndex, character: charIndex },
  });
  const ctx = detectJsxContext(upToCursor);
  if (ctx.kind !== "normal") return true;
  if (charIndex < currentLine.length) {
    const throughChar = doc.getText({
      start: { line: 0, character: 0 },
      end: { line: lineIndex, character: charIndex + 1 },
    });
    if (detectJsxContext(throughChar).kind !== "normal") {
      return true;
    }
  }
  return false;
}

function findHoverInLineText(
  currentLine: string,
  lineIndex: number,
  charIndex: number,
  doc?: TextDocument,
  uri?: string,
): Hover | null {
  if (
    doc &&
    uri &&
    isSuppressedInFunxLineFallback(doc, lineIndex, charIndex, uri)
  ) {
    return null;
  }

  // 1. Check multi-character operators first (e.g. `???`, `|>`, `<-`, `=>`, and banned symbols)
  const bannedOps = Object.keys(BANNED_SYMBOLS);
  const operators = [
    "???",
    "|>>",
    "|>",
    "<-",
    "=>",
    "#=",
    "#!",
    "@=",
    "@!",
    "<=",
    ">=",
    "<",
    ">",
    ...bannedOps,
  ].sort((a, b) => b.length - a.length);
  for (const op of operators) {
    let searchIdx = 0;
    while (searchIdx < currentLine.length) {
      const idx = currentLine.indexOf(op, searchIdx);
      if (idx === -1) break;
      const opEnd = idx + op.length;
      if (charIndex >= idx && charIndex < opEnd) {
        if (BANNED_SYMBOLS[op]) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: `**Disallowed in FunkScript**: ${BANNED_SYMBOLS[op]}`,
            },
            range: {
              start: { line: lineIndex, character: idx },
              end: { line: lineIndex, character: opEnd },
            },
          };
        }
        const doc = getHoverDocumentation(op);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: idx },
              end: { line: lineIndex, character: opEnd },
            },
          };
        }
      }
      searchIdx = idx + 1;
    }
  }

  // 2. Check if cursor is on a dot between two words (e.g. `Effect.succeed`)
  if (charIndex < currentLine.length && currentLine[charIndex] === ".") {
    let prefixStart = charIndex;
    while (prefixStart > 0 && isWordChar(currentLine[prefixStart - 1])) {
      prefixStart--;
    }
    let suffixEnd = charIndex + 1;
    while (
      suffixEnd < currentLine.length &&
      isWordChar(currentLine[suffixEnd])
    ) {
      suffixEnd++;
    }
    const prefix = currentLine.slice(prefixStart, charIndex);
    const suffix = currentLine.slice(charIndex + 1, suffixEnd);
    if (prefix.length > 0 && suffix.length > 0) {
      const qualified = `${prefix}.${suffix}`;
      const doc = getHoverDocumentation(qualified);
      if (doc) {
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: doc,
          },
          range: {
            start: { line: lineIndex, character: prefixStart },
            end: { line: lineIndex, character: suffixEnd },
          },
        };
      }
    }
  }

  // 3. Find word boundaries at cursor
  let start = charIndex;
  while (start > 0 && isWordChar(currentLine[start - 1])) {
    start--;
  }
  let end = charIndex;
  while (end < currentLine.length && isWordChar(currentLine[end])) {
    end++;
  }

  // If charIndex was right after a word boundary
  if (
    start === end &&
    charIndex > 0 &&
    isWordChar(currentLine[charIndex - 1])
  ) {
    end = charIndex;
    start = charIndex - 1;
    while (start > 0 && isWordChar(currentLine[start - 1])) {
      start--;
    }
  }

  if (start < end) {
    const word = currentLine.slice(start, end);

    // Check banned keywords
    if (BANNED_KEYWORDS[word]) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: `**Disallowed in FunkScript**: ${BANNED_KEYWORDS[word]}`,
        },
        range: {
          start: { line: lineIndex, character: start },
          end: { line: lineIndex, character: end },
        },
      };
    }

    // Check if preceded by a dot: `Prefix.Word`
    if (start > 1 && currentLine[start - 1] === ".") {
      let prefixStart = start - 1;
      while (prefixStart > 0 && isWordChar(currentLine[prefixStart - 1])) {
        prefixStart--;
      }
      const prefix = currentLine.slice(prefixStart, start - 1);
      if (prefix.length > 0) {
        const qualified = `${prefix}.${word}`;
        const doc = getHoverDocumentation(qualified);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: prefixStart },
              end: { line: lineIndex, character: end },
            },
          };
        }
      }
    }

    // Check if the word itself has hover docs
    const ownDoc = getHoverDocumentation(word);
    if (ownDoc) {
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: ownDoc,
        },
        range: {
          start: { line: lineIndex, character: start },
          end: { line: lineIndex, character: end },
        },
      };
    }

    // Check if followed by a dot: `Word.Suffix`
    if (end < currentLine.length && currentLine[end] === ".") {
      let suffixEnd = end + 1;
      while (
        suffixEnd < currentLine.length &&
        isWordChar(currentLine[suffixEnd])
      ) {
        suffixEnd++;
      }
      const suffix = currentLine.slice(end + 1, suffixEnd);
      if (suffix.length > 0) {
        const qualified = `${word}.${suffix}`;
        const doc = getHoverDocumentation(qualified);
        if (doc) {
          return {
            contents: {
              kind: MarkupKind.Markdown,
              value: doc,
            },
            range: {
              start: { line: lineIndex, character: start },
              end: { line: lineIndex, character: suffixEnd },
            },
          };
        }
      }
    }
  }

  return null;
}

export function findHover(
  source: string,
  uri: string,
  position: Position,
  skipSymbolOrDocuments: boolean | HoverDocument[] = false,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (!source || source.trim().length === 0) {
    return null;
  }

  const skipSymbol =
    typeof skipSymbolOrDocuments === "boolean" ? skipSymbolOrDocuments : false;
  const resolvedDocuments = Array.isArray(skipSymbolOrDocuments)
    ? skipSymbolOrDocuments
    : documents;
  const resolvedCache = cache ?? new ParsedDocumentCache();

  const doc = createTextDocument(source, uri);
  const lineIndex = position.line;
  const charIndex = position.character;

  const currentLine = lineTextAt(doc, lineIndex);
  if (currentLine === undefined) {
    return null;
  }

  if (charIndex < 0 || charIndex > currentLine.length) {
    return null;
  }

  const posLine = lineIndex + 1;
  const posCol = charIndex + 1;

  // 1. Try cached tokens first if the file lexes cleanly
  const tokens = getParsedDocument(source, uri, resolvedCache).tokens;

  if (tokens && tokens.length > 0) {
    const importedHover = importedSchemaHover(
      source,
      uri,
      position,
      resolvedCache,
    );
    if (importedHover) return importedHover;
    const hoverFromTokens = findHoverInTokens(
      tokens,
      posLine,
      posCol,
      currentLine,
      source,
      uri,
      skipSymbol,
      resolvedDocuments,
      resolvedCache,
    );
    if (hoverFromTokens) {
      return hoverFromTokens;
    }

    const matched = findTokenAtPosition(tokens, posLine, posCol);
    if (
      matched &&
      (isJsxPunctuationOrTextToken(matched.token.type) ||
        isJsxTagNameToken(tokens, matched.index) ||
        matched.token.type === TokenType.STRING ||
        matched.token.type === TokenType.STRING_PART)
    ) {
      return null;
    }
  }

  // 2. Fallback to line text-based inspection (e.g. if lexer threw or comments/unparsed code)
  return findHoverInLineText(currentLine, lineIndex, charIndex, doc, uri);
}

/** Async hover retains synchronous behavior for ordinary sources and compiles Wasm blocks when needed. */
export async function findHoverAsync(
  source: string,
  uri: string,
  position: Position,
  cache?: ParsedDocumentCache,
): Promise<Hover | null> {
  const resolvedCache = cache ?? new ParsedDocumentCache();
  if (!/\bas[ \t]*\{/.test(source))
    return findHover(source, uri, position, false, undefined, resolvedCache);
  const immediate = findHover(
    source,
    uri,
    position,
    true,
    undefined,
    resolvedCache,
  );
  if (immediate) return immediate;
  try {
    const tokens = getParsedDocument(source, uri, resolvedCache).tokens ?? [];
    const token = tokens.find(
      (t) =>
        t.span.start.line === position.line + 1 &&
        t.span.start.column <= position.character + 1 &&
        t.span.end.column > position.character + 1,
    );
    if (
      !token ||
      (token.type !== TokenType.IDENTIFIER &&
        token.type !== TokenType.UPPER_IDENTIFIER)
    )
      return null;
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const { virtualSources, auxiliary } = collectHoverSources(filename, source);
    const context = new TypeScriptCompilationContext(filename);
    const result = await Effect.runPromise(
      compileString(source, filename, {
        context,
        sourcemap: false,
        virtualSources,
      }),
    );
    context.setAuxiliarySources(auxiliary);
    return symbolHoverFromResult(source, token, context, result);
  } catch (error) {
    if (!isExpectedHoverError(error)) throw error;
    return null;
  }
}
