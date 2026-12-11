import { MarkupKind, type Hover } from "vscode-languageserver/node";
import type {
  BindingDeclaration,
  FieldEntry,
  ImportDeclaration,
  Parameter,
  Program,
  ServiceDeclaration,
  ServiceMember,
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
} from "./hover-format.js";
import {
  findImportedDeclaration,
  findServiceDeclaration,
  resolveRecordMemberEntry,
  tryParseProgram,
} from "./hover-resolve.js";
import type { AstDeclNode, HoverDocument } from "./hover-types.js";
import type { ParsedDocumentCache } from "./parsed-documents.js";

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
  tokens?: Token[] | null,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
  allowInferredBinding = false,
): Hover | null {
  const program = tryParseProgram(source, uri, tokens, cache);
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

export function formatRecordMemberHover(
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
