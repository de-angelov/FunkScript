import { MarkupKind, type Hover } from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  BlockStatement,
  ExportDeclaration,
  Expression,
  FieldEntry,
  ImportDeclaration,
  JSXElement,
  JSXTagName,
  Parameter,
  Program,
  SchemaDeclaration,
  ServiceDeclaration,
  ServiceMember,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { TokenType, type Token } from "../lexer/tokens.js";
import {
  DefinitionFinder,
  isPositionInSpan,
  spanToRange,
} from "./definition.js";
import { formatBindingTarget, formatTypeNode } from "./format-type.js";
import {
  extractLeadingDocComment,
  formatFieldSignature,
  formatFunctionSignature,
  formatMarkdownHover,
  formatParameterSignature,
  formatServiceMemberSignature,
  formatServiceName,
  formatTopLevelDeclarationHover,
  formatTsTypeForFun,
  formatVariantSignature,
  inferQuickExprType,
  isCoarseInferredType,
  type AstDeclNode,
  type HoverDocument,
  type JsxAttrHit,
} from "./hover-format.js";
import { symbolHover } from "./hover.js";
import { resolveModuleDoc } from "./module-document.js";
import {
  getParsedDocument,
  type ParsedDocumentCache,
} from "./parsed-documents.js";

export function tryParseProgram(
  source: string,
  uri: string,
  cache?: ParsedDocumentCache,
): Program | null {
  return getParsedDocument(source, uri, cache).ast;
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

export function findImportedDeclaration(
  program: Program,
  uri: string,
  localName: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  doc: HoverDocument;
  program: Program;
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
    const targetDoc = resolveModuleDoc(uri, modulePath, documents);
    if (!targetDoc) continue;
    const targetAst = tryParseProgram(targetDoc.text, targetDoc.uri, cache);
    if (!targetAst) continue;
    const found = findExportedDeclaration(targetAst, spec.imported.name);
    if (found) {
      return {
        doc: targetDoc,
        program: targetAst,
        modulePath,
        outer: found.outer,
        decl: found.decl,
      };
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
  const importedBinding = (localName: string) => {
    const imported = findImportedDeclaration(
      program,
      uri,
      localName,
      documents,
      cache,
    );
    if (imported?.decl.kind !== "BindingDeclaration") return null;
    return {
      decl: imported.decl,
      ownerProgram: imported.program,
      ownerSource: imported.doc.text,
      ownerUri: imported.doc.uri,
      originInfo: `imported from \`${imported.modulePath}\``,
    };
  };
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
      const binding = importedBinding(localName);
      if (binding || localName === name) return binding;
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

  return importedBinding(name);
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
    ...(resolved.originInfo !== undefined
      ? { originInfo: resolved.originInfo }
      : {}),
  };
}

export function findPropInTypeNode(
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

function findServiceDeclaration(
  program: Program,
  service: Expression,
  uri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): ServiceDeclaration | null {
  if (service.kind !== "Identifier" && service.kind !== "UpperIdentifier")
    return null;
  for (const top of program.body) {
    const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (decl.kind === "ServiceDeclaration" && decl.id.name === service.name)
      return decl;
  }
  const imported = findImportedDeclaration(
    program,
    uri,
    service.name,
    documents,
    cache,
  );
  return imported?.decl.kind === "ServiceDeclaration" ? imported.decl : null;
}

function isFullyTypedBinding(decl: BindingDeclaration): boolean {
  if (decl.typeAnnotation) return true;
  if (decl.init.kind === "ServiceLayerExpression") return true;
  if (decl.init.kind !== "FunctionExpression") return false;
  return (
    decl.init.returnType !== undefined &&
    decl.init.params.every((param) => param.typeAnnotation !== undefined)
  );
}

function isComponentBinding(decl: BindingDeclaration): boolean {
  if (decl.init.kind !== "FunctionExpression") return false;
  const body = decl.init.body;
  return body.kind === "JSXElement" || body.kind === "JSXSelfClosingElement";
}

export function findHoverInAst(
  source: string,
  uri: string,
  posLine: number,
  posCol: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
  allowInferredBinding = false,
): Hover | null {
  const program = tryParseProgram(source, uri, cache);
  if (!program) return null;

  const serviceImplementation = findServiceImplementationMemberAtPosition(
    program,
    posLine,
    posCol,
    uri,
    documents,
    cache,
  );
  if (serviceImplementation) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatServiceMemberSignature(serviceImplementation.member),
          "service member",
          `${serviceImplementation.service.id.name}.${serviceImplementation.member.name.name}`,
          null,
          `implements \`${serviceImplementation.serviceName}\``,
        ),
      },
      range: spanToRange(serviceImplementation.keySpan),
    };
  }

  const recordEntry = findRecordEntryAtPosition(program, posLine, posCol);
  if (recordEntry) {
    const name = recordEntry.key.name;
    const inferred = inferQuickExprType(recordEntry.value);
    if (
      recordEntry.value.kind !== "FunctionExpression" &&
      isCoarseInferredType(inferred)
    )
      return null;
    const signature =
      recordEntry.value.kind === "FunctionExpression"
        ? formatFunctionSignature(name, recordEntry.value)
        : `${name}: ${formatTsTypeForFun(inferred)}`;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          signature,
          recordEntry.value.kind === "FunctionExpression"
            ? "function"
            : "property",
          name,
          extractLeadingDocComment(source, recordEntry.span.start.line),
        ),
      },
      range: spanToRange(recordEntry.key.span),
    };
  }

  const serviceParameter = findServiceMemberParameterAtPosition(
    program,
    posLine,
    posCol,
  );
  if (serviceParameter) {
    if (!serviceParameter.typeAnnotation) return null;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatParameterSignature(serviceParameter),
          "parameter",
          formatBindingTarget(serviceParameter.name),
          null,
        ),
      },
      range: spanToRange(serviceParameter.name.span),
    };
  }

  const typeParameter = findTypeParameterAtPosition(program, posLine, posCol);
  if (typeParameter) return formatTypeParameterHover(typeParameter);
  const typeReference = findTypeReferenceNameAtPosition(
    program,
    posLine,
    posCol,
  );
  if (typeReference) {
    const enclosing = findEnclosingTypeParameter(
      program,
      posLine,
      posCol,
      typeReference,
    );
    if (enclosing) return formatTypeParameterHover(enclosing);
  }

  const finder = new DefinitionFinder(posLine, posCol);
  const match = finder.find(program);
  if (!match) return null;

  const range = spanToRange(match.originNode.span);
  const declNode = match.declarationNode as AstDeclNode;
  const declaration =
    declNode.kind === "ExportDeclaration" ? declNode.declaration : declNode;
  // Prefer the checker for inferred bindings so hover keeps the inferred type
  // (including Effect requirements) instead of showing a coarse `unknown`.
  if (
    declaration.kind === "BindingDeclaration" &&
    !isFullyTypedBinding(declaration) &&
    !allowInferredBinding &&
    !isComponentBinding(declaration)
  )
    return null;

  if (declNode.kind === "ExportDeclaration") {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatTopLevelDeclarationHover(
          declNode.declaration,
          declNode,
          source,
          undefined,
          program,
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
        value: formatTopLevelDeclarationHover(
          declNode,
          declNode,
          source,
          undefined,
          program,
        ),
      },
      range,
    };
  }

  if (declNode.kind === "ServiceMember") {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatServiceMemberSignature(declNode),
          "service member",
          declNode.name.name,
          extractLeadingDocComment(source, declNode.span.start.line),
        ),
      },
      range,
    };
  }

  if (
    declNode.kind === "RecordFieldSchema" ||
    declNode.kind === "VariantField" ||
    declNode.kind === "ErrorField"
  ) {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatFieldSignature(declNode),
          "field",
          declNode.name.name,
          extractLeadingDocComment(source, declNode.span.start.line),
        ),
      },
      range,
    };
  }

  if (declNode.kind === "Parameter") {
    // Let the native checker infer unannotated parameters instead of showing
    // only the parameter name.
    if (!declNode.typeAnnotation) return null;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatParameterSignature(declNode),
          "parameter",
          formatBindingTarget(declNode.name),
          null,
        ),
      },
      range,
    };
  }

  if (declNode.kind === "VariantDeclaration") {
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatVariantSignature(declNode),
          "variant",
          declNode.name.name,
          extractLeadingDocComment(source, declNode.span.start.line),
        ),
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
          imported.program,
        ),
      },
      range,
    };
  }

  return null;
}

function findServiceImplementationMemberAtPosition(
  program: Program,
  posLine: number,
  posCol: number,
  uri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): {
  service: ServiceDeclaration;
  serviceName: string;
  member: ServiceMember;
  keySpan: ServiceMember["span"];
} | null {
  let result: {
    service: ServiceDeclaration;
    serviceName: string;
    member: ServiceMember;
    keySpan: ServiceMember["span"];
  } | null = null;
  walkAst(program, (node) => {
    if (result || node.kind !== "ServiceLayerExpression") return;
    let keyName: string | null = null;
    let keySpan: ServiceMember["span"] | null = null;
    walkAst(node.implementation, (inner) => {
      if (
        inner.kind === "FieldEntry" &&
        isPositionInSpan(posLine, posCol, inner.key.span)
      ) {
        keyName = inner.key.name;
        keySpan = inner.key.span;
        return false;
      }
    });
    if (!keyName || !keySpan) return;
    const service = findServiceDeclaration(
      program,
      node.service,
      uri,
      documents,
      cache,
    );
    if (!service) return;
    const member = service.members.find((item) => item.name.name === keyName);
    if (!member) return;
    result = {
      service,
      serviceName: formatServiceName(node.service),
      member,
      keySpan,
    };
    return false;
  });
  return result;
}

export function findRecordEntryAtPosition(
  program: Program,
  posLine: number,
  posCol: number,
): FieldEntry | null {
  let found: FieldEntry | null = null;
  walkAst(program, (node) => {
    if (
      node.kind === "FieldEntry" &&
      isPositionInSpan(posLine, posCol, node.key.span)
    ) {
      found = node;
      return false;
    }
  });
  return found;
}

function findServiceMemberParameterAtPosition(
  program: Program,
  posLine: number,
  posCol: number,
): Parameter | null {
  const declarations = new Map<string, ServiceDeclaration>();
  for (const top of program.body) {
    const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (decl.kind !== "ServiceDeclaration") continue;
    declarations.set(decl.id.name, decl);
    for (const member of decl.members)
      for (const parameter of member.typeAnnotation.params)
        if (isPositionInSpan(posLine, posCol, parameter.name.span))
          return parameter;
  }

  // An unannotated implementation parameter takes its type from the service
  // contract. Resolve it from the AST so hover does not depend on TypeScript
  // inferring through the layer expression.
  let fromContract: Parameter | null = null;
  walkAst(program, (node) => {
    if (fromContract || node.kind !== "ServiceLayerExpression") return;
    if (node.implementation.kind !== "RecordExpression") return;
    const service = declarations.get(formatServiceName(node.service));
    if (!service) return;
    for (const entry of node.implementation.entries) {
      if (entry.kind !== "FieldEntry" || !entry.key.name) continue;
      const implementation = entry.value;
      if (implementation.kind !== "FunctionExpression") continue;
      const parameterIndex = implementation.params.findIndex((parameter) =>
        isPositionInSpan(posLine, posCol, parameter.name.span),
      );
      if (parameterIndex < 0) continue;
      const member = service.members.find(
        (item) => item.name.name === entry.key.name,
      );
      const declared = member?.typeAnnotation.params[parameterIndex];
      if (declared?.typeAnnotation) {
        fromContract = declared;
        return false;
      }
    }
  });
  return fromContract;
}

function formatRecordMemberHover(
  tokens: Token[],
  matchedIndex: number,
  source: string,
  uri: string,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const dotTok = matchedIndex >= 1 ? tokens[matchedIndex - 1] : undefined;
  const objTok = matchedIndex >= 2 ? tokens[matchedIndex - 2] : undefined;
  const token = tokens[matchedIndex];
  if (
    !dotTok ||
    !objTok ||
    !token ||
    dotTok.type !== TokenType.DOT ||
    (objTok.type !== TokenType.UPPER_IDENTIFIER &&
      objTok.type !== TokenType.IDENTIFIER)
  ) {
    return null;
  }
  const program = tryParseProgram(source, uri, cache);
  if (!program) return null;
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
      : `${objTok.value}.${token.value}: ${formatTsTypeForFun(
          inferQuickExprType(recMember.expr),
        )}`;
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

function findTypeParameterAtPosition(
  program: Program,
  posLine: number,
  posCol: number,
): TypeParameter | null {
  let found: TypeParameter | null = null;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      node.kind === "TypeParameter" &&
      isPositionInSpan(posLine, posCol, node.name.span)
    ) {
      found = node;
      return false;
    }
    return true;
  });
  return found;
}

function findTypeReferenceNameAtPosition(
  program: Program,
  posLine: number,
  posCol: number,
): string | null {
  let found: string | null = null;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      node.kind === "TypeReferenceNode" &&
      isPositionInSpan(posLine, posCol, node.name.span)
    ) {
      found = node.name.name;
      return false;
    }
    return true;
  });
  return found;
}

function findEnclosingTypeParameter(
  program: Program,
  posLine: number,
  posCol: number,
  name: string,
): TypeParameter | null {
  let bestParam: TypeParameter | null = null;
  let bestSize = Number.POSITIVE_INFINITY;
  walkAst(program, (node) => {
    if (!("typeParams" in node) || !Array.isArray(node.typeParams)) return true;
    const param = node.typeParams.find(
      (candidate): candidate is TypeParameter =>
        candidate.kind === "TypeParameter" && candidate.name.name === name,
    );
    if (!param || !isPositionInSpan(posLine, posCol, node.span)) return true;
    const size = node.span.end.offset - node.span.start.offset;
    if (size < bestSize) {
      bestParam = param;
      bestSize = size;
    }
    return true;
  });
  return bestParam;
}

function formatTypeParameterHover(parameter: TypeParameter): Hover {
  const name = parameter.name.name;
  const signature = `type ${name}${
    parameter.constraint ? `: ${formatTypeNode(parameter.constraint)}` : ""
  }`;
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: formatMarkdownHover(signature, "type parameter", name, null),
    },
    range: spanToRange(parameter.name.span),
  };
}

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
    const midToken = tokens[middle];
    if (midToken && midToken.span.start.line < posLine) low = middle + 1;
    else high = middle;
  }
  const first = low;
  for (let index = first; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token || token.span.start.line !== posLine) break;
    if (posCol >= token.span.start.column && posCol < token.span.end.column)
      return { token, index };
  }
  for (let index = first; index < tokens.length; index++) {
    const token = tokens[index];
    if (!token || token.span.start.line !== posLine) break;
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
    !tok ||
    (tok.type !== TokenType.IDENTIFIER &&
      tok.type !== TokenType.UPPER_IDENTIFIER)
  ) {
    return false;
  }
  let i = index - 1;
  while (i >= 1 && tokens[i]?.type === TokenType.DOT) {
    const prev = tokens[i - 1];
    if (
      !prev ||
      (prev.type !== TokenType.IDENTIFIER &&
        prev.type !== TokenType.UPPER_IDENTIFIER)
    ) {
      return false;
    }
    i -= 2;
  }
  const openToken = i >= 0 ? tokens[i] : undefined;
  return (
    openToken?.type === TokenType.JSX_TAG_OPEN ||
    openToken?.type === TokenType.JSX_CLOSING_TAG_OPEN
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
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  const program = tryParseProgram(source, uri, cache);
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
  if (!token) return null;
  const isMemberSegment =
    matchedIndex >= 2 && tokens[matchedIndex - 1]?.type === TokenType.DOT;
  const hasMemberSuffix =
    matchedIndex + 2 < tokens.length &&
    tokens[matchedIndex + 1]?.type === TokenType.DOT;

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
