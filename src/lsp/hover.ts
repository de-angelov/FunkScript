import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as Effect from "effect/Effect";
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
  ErrorField,
  ExportDeclaration,
  Expression,
  FieldEntry,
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
  TypeParameter,
  VariantDeclaration,
  VariantField,
} from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { compileString, type CompileResult } from "../compiler.js";
import { pipelineCompanionCandidates } from "../compiler/pipelines/catalog.js";
import { inferPipelineCompanions } from "../compiler/pipelines/companions.js";
import { resolveImportedSchemas } from "../compiler/schemas/imported-schemas.js";
import { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { Emitter } from "../emitter/emitter.js";
import { renderImport } from "../emitter/imports.js";
import {
  FunScriptError,
  isExpectedUriError,
  isFileNotFoundError,
} from "../errors.js";
import {
  BANNED_KEYWORDS,
  BANNED_SYMBOLS,
  TokenType,
  type Token,
} from "../lexer/tokens.js";
import { detectJsxContext } from "./completion.js";
import {
  DefinitionFinder,
  findDefinition,
  isPositionInSpan,
  spanToRange,
} from "./definition.js";
import { getHoverDocumentation } from "./docs.js";
import {
  collectImportSources,
  sourcesFromDocuments,
} from "./import-sources.js";
import { getParsedDocument, ParsedDocumentCache } from "./parsed-documents.js";
import {
  createTextDocument,
  lineTextAt,
  type TextDocument,
} from "./text-document.js";
import {
  hoverSymbolTypeScript7,
  importedSchemaTypeTypeScript7,
  schemaDeclarationShapeTypeScript7,
} from "./hover-ts7.js";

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
  | VariantField
  | ErrorField
  | Parameter
  | TypeParameter
  | EffectBindStatement;

function isExpectedHoverError(error: unknown): boolean {
  return error instanceof FunScriptError || error instanceof URIError;
}

function isWordChar(ch: string): boolean {
  return /[\p{ID_Continue}$]/u.test(ch);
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
      // Always show all three channels so shorthand and inferred Effect types
      // read the same way.
      const parts = [
        formatTypeNode(typeNode.success),
        typeNode.error ? formatTypeNode(typeNode.error) : "Never",
        typeNode.requirements ? formatTypeNode(typeNode.requirements) : "Never",
      ];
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

/** Normalize a native TypeScript type into FunkScript spelling for the FunScript view. */
export function formatTsTypeForFun(type: string): string {
  const quoted: string[] = [];
  let result = type.replace(
    /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
    (match) => {
      quoted.push(match);
      // Private-use delimiter so quoted literals survive identifier rewrites.
      return `\uE000${quoted.length - 1}\uE000`;
    },
  );
  result = result
    .replace(/\bEffect\.Effect\s*</g, "Effect<")
    .replace(/\bReadonlyArray\s*</g, "Array<")
    .replace(/\b([A-Za-z_$][\w$.]*(?:<[^<>]*>)?)\[\]/g, "Array<$1>");
  const primitives: Record<string, string> = {
    string: "String",
    number: "Number",
    boolean: "Boolean",
    bigint: "BigInt",
    symbol: "Symbol",
    never: "Never",
    unknown: "Unknown",
    void: "Void",
    any: "Unknown",
  };
  result = result.replace(
    /\b(string|number|boolean|bigint|symbol|never|unknown|void|any)\b/g,
    (word) => primitives[word] ?? word,
  );
  result = result.replace(
    /\uE000(\d+)\uE000/g,
    (_match, index: string) => quoted[Number(index)] ?? "",
  );
  return result.replace(/\s+/g, " ").trim();
}

function isCoarseInferredType(type: string): boolean {
  return (
    type === "unknown" ||
    type === "Array<unknown>" ||
    type === "Effect<...>" ||
    type === "{ ... }"
  );
}

function inferQuickExprType(
  expr: Expression,
  locals?: ReadonlyMap<string, string>,
): string {
  switch (expr.kind) {
    case "Identifier":
    case "UpperIdentifier":
      return locals?.get(expr.name) ?? "unknown";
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
    case "EffectBlockExpression": {
      const success = inferQuickExprType(expr.finalExpression, locals);
      return `Effect<${success}, unknown, unknown>`;
    }
    case "JSXElement":
    case "JSXSelfClosingElement":
      return "JSX.Element";
    case "FunctionExpression":
      return formatFunctionSignature("fn", expr).replace(/^fn = /, "");
    case "ServiceLayerExpression":
      return formatServiceName(expr.service);
    case "BinaryExpression": {
      switch (expr.operator) {
        case "or":
        case "and":
        case "#=":
        case "#!":
        case "@=":
        case "@!":
        case "<":
        case "<=":
        case ">":
        case ">=":
          return "boolean";
        case "+": {
          const left = inferQuickExprType(expr.left, locals);
          const right = inferQuickExprType(expr.right, locals);
          const isString = (type: string) =>
            type === "string" || type === "String";
          const isNumber = (type: string) =>
            type === "number" || type === "Number";
          if (isString(left) || isString(right)) return "string";
          if (isNumber(left) || isNumber(right)) return "number";
          return "unknown";
        }
        default:
          return "number";
      }
    }
    case "UnaryExpression":
      return expr.operator === "not" ? "boolean" : "number";
    case "TemplateLiteral":
      return "string";
    default:
      return "unknown";
  }
}

function formatServiceName(service: Expression): string {
  if (service.kind === "Identifier" || service.kind === "UpperIdentifier")
    return service.name;
  if (service.kind === "MemberExpression")
    return `${formatServiceName(service.object)}.${service.property.name}`;
  return "Service";
}

function formatFunctionSignature(
  name: string,
  fn: FunctionExpression,
  explicitType?: TypeNode,
  fallback?: { parameterTypes: string[]; returnType: string },
): string {
  if (explicitType) {
    return `${name}: ${formatTypeNode(explicitType)}`;
  }
  const tp =
    fn.typeParams && fn.typeParams.length > 0
      ? `<${fn.typeParams.map((p) => p.name.name).join(", ")}>`
      : "";
  const locals = new Map<string, string>();
  fn.params.forEach((param, index) => {
    if (
      param.name.kind !== "Identifier" &&
      param.name.kind !== "UpperIdentifier"
    )
      return;
    if (param.typeAnnotation) {
      locals.set(param.name.name, formatTypeNode(param.typeAnnotation));
      return;
    }
    const inferred = fallback?.parameterTypes[index];
    if (inferred) {
      locals.set(param.name.name, formatTsTypeForFun(inferred));
    }
  });
  const params = fn.params
    .map((p, index) => {
      const target = formatBindingTarget(p.name);
      if (p.typeAnnotation)
        return `${target}: ${formatTypeNode(p.typeAnnotation)}`;
      const inferred = fallback?.parameterTypes[index];
      return inferred ? `${target}: ${formatTsTypeForFun(inferred)}` : target;
    })
    .join(", ");
  const ret = fn.returnType
    ? formatTypeNode(fn.returnType)
    : fallback?.returnType
      ? formatTsTypeForFun(fallback.returnType)
      : fn.body.kind === "BlockStatement"
        ? fn.body.statements.length === 0 && fn.body.finalExpression
          ? formatTsTypeForFun(
              inferQuickExprType(fn.body.finalExpression, locals),
            )
          : "unknown"
        : formatTsTypeForFun(inferQuickExprType(fn.body, locals));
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
  tsType?: string,
): string {
  const parts = [`\`\`\`funscript\n${signature}\n\`\`\``, "***"];
  const header = originInfo
    ? `**${kindLabel}** \`${name}\` — ${originInfo}`
    : `**${kindLabel}** \`${name}\``;
  parts.push(header);
  if (docComment) {
    parts.push(docComment);
  }
  if (tsType) {
    parts.push(`**TypeScript:** \`${tsType.replace(/\s+/g, " ").trim()}\``);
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
        program: targetAst,
        modulePath,
        outer: found.outer,
        decl: found.decl,
      };
    }
  }
  return null;
}

function collectSchemaDeclarations(
  program: Program,
): Map<string, SchemaDeclaration> {
  const schemas = new Map<string, SchemaDeclaration>();
  for (const top of program.body) {
    const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (decl.kind === "SchemaDeclaration") schemas.set(decl.id.name, decl);
  }
  return schemas;
}

function isContractType(
  typeNode: TypeNode,
  schemas: ReadonlyMap<string, SchemaDeclaration>,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  switch (typeNode.kind) {
    case "FunctionTypeNode":
    case "EffectTypeNode":
      return true;
    case "TypeReferenceNode": {
      const name = typeNode.name.name;
      const target = schemas.get(name);
      if (target) {
        if (seen.has(name)) return false;
        const next = new Set(seen).add(name);
        switch (target.body.kind) {
          case "TypeSignatureSchema":
            return isContractType(target.body.signature, schemas, next);
          case "RecordSchema":
            return target.body.fields.some((field) =>
              isContractType(field.typeAnnotation, schemas, next),
            );
          case "TaggedUnionSchema":
            return target.body.variants.some((variant) =>
              variant.fields.some((field) =>
                isContractType(field.typeAnnotation, schemas, next),
              ),
            );
          case "StructuralUnionSchema":
            return target.body.members.some((member) =>
              isContractType(member, schemas, next),
            );
          case "RefinementSchema":
            return isContractType(target.body.baseType, schemas, next);
          case "TsDerivedSchema":
          case "ImportedTsSchema":
            return false;
        }
      }
      return (typeNode.typeArgs ?? []).some((arg) =>
        isContractType(arg, schemas, seen),
      );
    }
    case "QualifiedTypeReferenceNode":
      return (typeNode.typeArgs ?? []).some((arg) =>
        isContractType(arg, schemas, seen),
      );
    case "RecordTypeNode":
      return typeNode.fields.some((field) =>
        isContractType(field.typeAnnotation, schemas, seen),
      );
    case "ArrayTypeNode":
      return isContractType(typeNode.elementType, schemas, seen);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return typeNode.types.some((type) => isContractType(type, schemas, seen));
    case "ParenthesizedTypeNode":
      return isContractType(typeNode.typeNode, schemas, seen);
    case "IndexedAccessTypeNode":
      return isContractType(typeNode.objectType, schemas, seen);
    default:
      return false;
  }
}

function usesTypeParameter(
  typeNode: TypeNode,
  typeParams: ReadonlySet<string>,
): boolean {
  switch (typeNode.kind) {
    case "TypeReferenceNode":
      return (
        typeParams.has(typeNode.name.name) ||
        (typeNode.typeArgs ?? []).some((arg) =>
          usesTypeParameter(arg, typeParams),
        )
      );
    case "QualifiedTypeReferenceNode":
      return (typeNode.typeArgs ?? []).some((arg) =>
        usesTypeParameter(arg, typeParams),
      );
    case "FunctionTypeNode":
      return (
        typeNode.params.some(
          (param) =>
            param.typeAnnotation !== undefined &&
            usesTypeParameter(param.typeAnnotation, typeParams),
        ) || usesTypeParameter(typeNode.returnType, typeParams)
      );
    case "EffectTypeNode":
      return (
        usesTypeParameter(typeNode.success, typeParams) ||
        (typeNode.error !== undefined &&
          usesTypeParameter(typeNode.error, typeParams)) ||
        (typeNode.requirements !== undefined &&
          usesTypeParameter(typeNode.requirements, typeParams))
      );
    case "RecordTypeNode":
      return typeNode.fields.some((field) =>
        usesTypeParameter(field.typeAnnotation, typeParams),
      );
    case "ArrayTypeNode":
      return usesTypeParameter(typeNode.elementType, typeParams);
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      return typeNode.types.some((type) => usesTypeParameter(type, typeParams));
    case "ParenthesizedTypeNode":
      return usesTypeParameter(typeNode.typeNode, typeParams);
    case "IndexedAccessTypeNode":
      return (
        usesTypeParameter(typeNode.objectType, typeParams) ||
        usesTypeParameter(typeNode.indexType, typeParams)
      );
    default:
      return false;
  }
}

function schemaHoverSummary(
  decl: SchemaDeclaration,
  program?: Program,
): string | null {
  if (!program) return null;
  switch (decl.body.kind) {
    case "TaggedUnionSchema": {
      const schemas = collectSchemaDeclarations(program);
      const fields = decl.body.variants.flatMap((variant) => variant.fields);
      if (
        fields.some((field) => isContractType(field.typeAnnotation, schemas))
      ) {
        return `**Compile-time contract** \`${decl.id.name}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
      }
      const typeParams = decl.typeParams?.map((param) => param.name.name) ?? [];
      const paramSet = new Set(typeParams);
      if (
        typeParams.length > 0 &&
        fields.some((field) =>
          usesTypeParameter(field.typeAnnotation, paramSet),
        )
      ) {
        const name = `${decl.id.name}<${typeParams.join(", ")}>`;
        return `**Generic tagged union schema** \`${name}\`\n\nCall \`${decl.id.name}(${typeParams.map((param) => `schemaFor${param}`).join(", ")})\` with runtime schemas to create a decoder. The type describes decoded data.`;
      }
      return `**Tagged union schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime decoder over tagged variants.`;
    }
    case "StructuralUnionSchema":
      return `**Union schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime decoder for the listed member types.`;
    case "RefinementSchema":
      return `**Refined schema** \`${decl.id.name}\`\n\nThis declaration applies a runtime refinement to a base type.`;
    case "TypeSignatureSchema":
      return `**Compile-time contract** \`${decl.id.name}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
    case "TsDerivedSchema":
    case "ImportedTsSchema":
      return `**TypeScript-derived schema** \`${decl.id.name}\`\n\nThis declaration derives its runtime schema from TypeScript type information.`;
    case "RecordSchema":
      break;
    default:
      return null;
  }
  const schemas = collectSchemaDeclarations(program);
  if (
    decl.body.fields.some((field) =>
      isContractType(field.typeAnnotation, schemas),
    )
  ) {
    return `**Compile-time contract** \`${decl.id.name}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
  }
  const typeParams = decl.typeParams?.map((param) => param.name.name) ?? [];
  const paramSet = new Set(typeParams);
  if (
    typeParams.length > 0 &&
    decl.body.fields.some((field) =>
      usesTypeParameter(field.typeAnnotation, paramSet),
    )
  ) {
    const name = `${decl.id.name}<${typeParams.join(", ")}>`;
    return `**Generic data schema** \`${name}\`\n\nCall \`${decl.id.name}(${typeParams.map((param) => `schemaFor${param}`).join(", ")})\` with runtime schemas to create a decoder. The type describes decoded data.`;
  }
  return `**Data schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime schema and a decoded data type.`;
}

function formatSchemaHover(
  signature: string,
  decl: SchemaDeclaration,
  program: Program | undefined,
  docComment: string | null,
  originInfo?: string,
): string {
  const summary = schemaHoverSummary(decl, program);
  const parts = [`\`\`\`funscript\n${signature}\n\`\`\``, "***"];
  if (summary) parts.push(summary);
  if (originInfo) parts.push(originInfo);
  if (docComment) parts.push(docComment);
  return parts.join("\n\n");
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
    .map((m) => `  ${formatServiceMemberSignature(m)}`)
    .join("\n");
  return `${prefix}service ${decl.id.name}\n${members}`;
}

function formatServiceMemberSignature(member: ServiceMember): string {
  return `${member.name.name}: ${formatTypeNode(member.signature)}`;
}

function formatFieldSignature(
  field: RecordFieldSchema | VariantField | ErrorField,
): string {
  return `${field.name.name}: ${formatTypeNode(field.typeAnnotation)}`;
}

function formatParameterSignature(parameter: Parameter): string {
  const name = `${parameter.isRest ? "..." : ""}${formatBindingTarget(parameter.name)}`;
  return parameter.typeAnnotation
    ? `${name}: ${formatTypeNode(parameter.typeAnnotation)}`
    : name;
}

function formatVariantSignature(decl: VariantDeclaration): string {
  if (decl.fields.length === 0) return `| ${decl.name.name}`;
  const fields = decl.fields
    .map((field) => formatFieldSignature(field))
    .join(", ");
  return `| ${decl.name.name}(${fields})`;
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
  program?: Program,
): string {
  const isExported = outer.kind === "ExportDeclaration";
  const docComment = extractLeadingDocComment(source, outer.span.start.line);

  switch (decl.kind) {
    case "SchemaDeclaration": {
      const signature = source
        .slice(outer.span.start.offset, outer.span.end.offset)
        .trim();
      return formatSchemaHover(
        signature,
        decl,
        program,
        docComment,
        originInfo,
      );
    }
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
      if (decl.init.kind === "ServiceLayerExpression") {
        return formatMarkdownHover(
          `${prefix}${bindingName} = ${formatServiceName(decl.init.service)} { ... }`,
          "service layer",
          bindingName,
          docComment,
          originInfo,
        );
      }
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
      const inferred = inferQuickExprType(decl.init);
      const typeStr = decl.typeAnnotation
        ? `: ${formatTypeNode(decl.typeAnnotation)}`
        : `: ${formatTsTypeForFun(inferred)}`;
      const hint =
        !decl.typeAnnotation && isCoarseInferredType(inferred)
          ? "Type could not be inferred; annotate the binding or validate the value."
          : null;
      return formatMarkdownHover(
        `${prefix}${bindingName}${typeStr}`,
        "binding",
        bindingName,
        [docComment, hint].filter(Boolean).join("\n\n") || null,
        originInfo,
      );
    }
  }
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

function findHoverInAst(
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

function findMemberHover(
  source: string,
  uri: string,
  tokens: Token[],
  matchedIndex: number,
  documents?: HoverDocument[],
  cache?: ParsedDocumentCache,
): Hover | null {
  if (
    matchedIndex < 2 ||
    tokens[matchedIndex - 1].type !== TokenType.DOT ||
    (tokens[matchedIndex - 2].type !== TokenType.IDENTIFIER &&
      tokens[matchedIndex - 2].type !== TokenType.UPPER_IDENTIFIER)
  )
    return null;
  const objectToken = tokens[matchedIndex - 2];
  const memberToken = tokens[matchedIndex];
  const program = tryParseProgram(source, uri, tokens, cache);
  if (!program) return null;
  const definition = new DefinitionFinder(
    objectToken.span.start.line,
    objectToken.span.start.column,
  ).find(program);
  const declNode = definition?.declarationNode as AstDeclNode | undefined;
  if (!declNode) return null;
  const raw =
    declNode.kind === "ExportDeclaration" ? declNode.declaration : declNode;
  const fullName = `${objectToken.value}.${memberToken.value}`;

  if (raw.kind === "ServiceDeclaration") {
    const member = raw.members.find((m) => m.name.name === memberToken.value);
    if (!member) return null;
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: formatMarkdownHover(
          formatServiceMemberSignature(member),
          "service member",
          fullName,
          extractLeadingDocComment(source, member.span.start.line),
        ),
      },
      range: spanToRange(memberToken.span),
    };
  }

  if (raw.kind === "BindingDeclaration" || raw.kind === "Parameter") {
    const typeNode = raw.typeAnnotation;
    if (typeNode) {
      const prop = findPropInTypeNode(
        typeNode,
        memberToken.value,
        program,
        source,
        uri,
        documents,
        cache,
      );
      if (prop) {
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              `${fullName}: ${prop.typeText}`,
              "property",
              fullName,
              prop.docComment,
            ),
          },
          range: spanToRange(memberToken.span),
        };
      }
    }
    if (
      raw.kind === "BindingDeclaration" &&
      raw.init.kind === "RecordExpression"
    ) {
      const entry = raw.init.entries.find(
        (item): item is FieldEntry =>
          item.kind === "FieldEntry" && item.key.name === memberToken.value,
      );
      if (entry) {
        const inferred = inferQuickExprType(entry.value);
        if (
          entry.value.kind !== "FunctionExpression" &&
          isCoarseInferredType(inferred)
        )
          return null;
        const signature =
          entry.value.kind === "FunctionExpression"
            ? formatFunctionSignature(fullName, entry.value)
            : `${fullName}: ${formatTsTypeForFun(inferred)}`;
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              signature,
              entry.value.kind === "FunctionExpression"
                ? "function"
                : "property",
              fullName,
              extractLeadingDocComment(source, entry.value.span.start.line),
            ),
          },
          range: spanToRange(memberToken.span),
        };
      }
    }
    if (raw.kind === "BindingDeclaration" || raw.kind === "Parameter") {
      const arrayMember = nativeArrayMemberHover(
        uri,
        objectToken,
        memberToken,
        raw,
      );
      if (arrayMember) return arrayMember;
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

function findRecordEntryAtPosition(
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
  for (const top of program.body) {
    const decl = top.kind === "ExportDeclaration" ? top.declaration : top;
    if (decl.kind !== "ServiceDeclaration") continue;
    for (const member of decl.members)
      for (const parameter of member.signature.params)
        if (isPositionInSpan(posLine, posCol, parameter.name.span))
          return parameter;
  }
  return null;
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
      true,
    );
    if (astHover) return astHover;
  } else {
    // Lowercase intrinsic JSX tag (e.g. `<div>`, `<span>`)
    return null;
  }

  if (!skipSymbol && posCol < token.span.end.column) {
    return symbolHover(source, uri, token, undefined, documents);
  }
  return null;
}

function symbolHover(
  source: string,
  uri: string,
  token: Token,
  companion?: string,
  documents?: HoverDocument[],
): Hover | null {
  if (
    token.type !== TokenType.IDENTIFIER &&
    token.type !== TokenType.UPPER_IDENTIFIER
  )
    return null;
  try {
    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const { virtualSources, auxiliary } = collectImportSources(
      filename,
      source,
      sourcesFromDocuments(documents),
    );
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

function findTopLevelBindingAtToken(
  source: string,
  result: CompileResult,
  token: Token,
): { decl: BindingDeclaration; outer: TopLevelDeclaration } | null {
  const direct = result.ast.body.flatMap((entry) => {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    return decl.kind === "BindingDeclaration" &&
      decl.id.span.start.offset === token.span.start.offset
      ? [{ decl, outer: entry }]
      : [];
  });
  if (direct.length === 1) return direct[0];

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
  if (!target) return null;
  const resolved = result.ast.body.flatMap((entry) => {
    const decl = entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    return decl.kind === "BindingDeclaration" &&
      decl.id.span.start.line - 1 === target.line &&
      decl.id.span.start.column - 1 === target.character
      ? [{ decl, outer: entry }]
      : [];
  });
  return resolved.length === 1 ? resolved[0] : null;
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

function findParameterAtToken(
  program: Program,
  token: Token,
): Parameter | null {
  let found: Parameter | null = null;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      node.kind === "Parameter" &&
      node.name.span.start.offset === token.span.start.offset
    ) {
      found = node;
      return false;
    }
    return true;
  });
  return found;
}

/** Whether a name belongs to a local binding or parameter (rather than an import). */
function isLocalValueName(program: Program, name: string): boolean {
  let found = false;
  walkAst(program, (node) => {
    if (found) return false;
    if (
      (node.kind === "BindingDeclaration" &&
        "name" in node.id &&
        node.id.name === name) ||
      (node.kind === "Parameter" &&
        "name" in node.name &&
        node.name.name === name)
    ) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

function memberAccessOwnerBefore(source: string, token: Token): string | null {
  const before = source.slice(0, token.span.start.offset);
  return (
    /([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*\.\s*$/u.exec(before)?.[1] ?? null
  );
}

function toNativeTypeScriptType(type: string): string {
  const primitives: Record<string, string> = {
    String: "string",
    Number: "number",
    Boolean: "boolean",
    BigInt: "bigint",
    Symbol: "symbol",
    Never: "never",
    Unknown: "unknown",
    Void: "void",
  };
  return type.replace(
    /\b(String|Number|Boolean|BigInt|Symbol|Never|Unknown|Void)\b/g,
    (word) => primitives[word] ?? word,
  );
}

function arrayTypeForHover(
  declaration: BindingDeclaration | Parameter,
): string | null {
  const annotation = declaration.typeAnnotation;
  if (annotation?.kind === "ArrayTypeNode") {
    return `ReadonlyArray<${toNativeTypeScriptType(formatTypeNode(annotation.elementType))}>`;
  }
  if (
    annotation?.kind === "TypeReferenceNode" &&
    ["Array", "ReadonlyArray"].includes(annotation.name.name) &&
    annotation.typeArgs?.[0]
  ) {
    return `ReadonlyArray<${toNativeTypeScriptType(formatTypeNode(annotation.typeArgs[0]))}>`;
  }
  if (
    declaration.kind !== "BindingDeclaration" ||
    declaration.init.kind !== "ArrayExpression"
  )
    return null;
  const elementTypes = [
    ...new Set(
      declaration.init.elements
        .map((element) => inferQuickExprType(element))
        .filter((type) => type !== "unknown" && type !== "Array<unknown>"),
    ),
  ];
  return `Array<${elementTypes.length ? elementTypes.join(" | ") : "unknown"}>`;
}

function nativeArrayMemberHover(
  uri: string,
  objectToken: Token,
  memberToken: Token,
  declaration: BindingDeclaration | Parameter,
): Hover | null {
  const arrayType = arrayTypeForHover(declaration);
  if (!arrayType) return null;
  const owner = "__funscript_hover_array";
  const probe = `declare const ${owner}: ${arrayType};\n${owner}.${memberToken.value};`;
  const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
  const native = hoverSymbolTypeScript7(
    `${filename}.ts`,
    probe,
    memberToken.value,
    { line: 1, character: owner.length + 1 },
  );
  if (!native || native.unresolved) return null;
  return nativePropertyHover(
    `${objectToken.value}.${memberToken.value}`,
    native.type,
    memberToken,
    [native.docs, native.tags].filter(Boolean).join("\n\n") || null,
  );
}

function splitTopLevelSemicolons(text: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | undefined;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "<") angle++;
    else if (ch === ">" && text[i - 1] !== "=") angle = Math.max(0, angle - 1);
    else if (ch === "{") brace++;
    else if (ch === "}") brace = Math.max(0, brace - 1);
    else if (ch === "(") paren++;
    else if (ch === ")") paren = Math.max(0, paren - 1);
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket = Math.max(0, bracket - 1);
    else if (
      ch === ";" &&
      angle === 0 &&
      brace === 0 &&
      paren === 0 &&
      bracket === 0
    ) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

export function collapseNativeOverloads(type: string): {
  display: string;
  note: string | null;
} {
  const trimmed = type.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return { display: type, note: null };
  }
  const parts = splitTopLevelSemicolons(trimmed.slice(1, -1).trim());
  if (parts.length <= 1) return { display: type, note: null };
  // Only call signatures overload; a record with several properties is not an
  // overload set and must keep its full shape.
  if (!parts.every((part) => /^(?:new\s+)?(?:<[^>]*>\s*)?\(/.test(part))) {
    return { display: type, note: null };
  }
  const remaining = parts.length - 1;
  return {
    display: `{ ${parts[0]}; … ${remaining} more overload${remaining === 1 ? "" : "s"} }`,
    note: `Native TypeScript · ${parts.length} overloads`,
  };
}

function nativePropertyHover(
  name: string,
  type: string,
  token: Token,
  docs: string | null = null,
): Hover {
  const summary = collapseNativeOverloads(type);
  const documentation = [docs, summary.note ? `**${summary.note}**` : null]
    .filter(Boolean)
    .join("\n\n");
  return {
    contents: {
      kind: MarkupKind.Markdown,
      value: formatMarkdownHover(
        `${name}: ${formatTsTypeForFun(summary.display)}`,
        "property",
        name,
        documentation || null,
        undefined,
        type,
      ),
    },
    range: spanToRange(token.span),
  };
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
          value: formatSchemaHover(
            `schema ${signature}`,
            decl,
            result.ast,
            null,
          ),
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
      const { hasType } = schemaDeclarationShapeTypeScript7(
        result.typescript,
        decl.id.name,
      );
      if (hasType) {
        const signature = source.slice(
          decl.id.span.start.offset,
          decl.body.span.end.offset,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatSchemaHover(
              `schema ${signature}`,
              decl,
              result.ast,
              null,
            ),
          },
          range: spanToRange(token.span),
        };
      }
    }
    const native = hoverSymbolTypeScript7(
      context.getNormalizedFilename(),
      result.typescript,
      token.value,
      {
        line: token.span.start.line - 1,
        character: token.span.start.column - 1,
      },
      companion,
      context.getAuxiliarySources(),
    );
    if (!native) return null;
    if (native.needsSchemaFallback) {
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
    // A failed native module/type lookup is not a user-visible `any` type.
    if (native.unresolved) return null;
    // Unannotated parameters are deliberately left to the native checker so
    // hover can show an inferred type. Render that type in FunScript spelling
    // instead of falling through to the raw TypeScript hover below.
    const parameter = findParameterAtToken(result.ast, token);
    if (parameter) {
      const name = formatBindingTarget(parameter.name);
      const implicitAny =
        native.type === "any"
          ? "Implicit `any` — annotate this parameter to give it a concrete type."
          : null;
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: formatMarkdownHover(
            `${name}: ${formatTsTypeForFun(native.type)}`,
            "parameter",
            name,
            implicitAny,
          ),
        },
        range: spanToRange(token.span),
      };
    }
    // Coarse record property values (nested records, arrays, Effect blocks)
    // deliberately fall through to the native checker. Render that result as a
    // FunScript property instead of falling through to the raw TS hover.
    const recordEntry = findRecordEntryAtPosition(
      result.ast,
      token.span.start.line,
      token.span.start.column,
    );
    if (recordEntry) {
      return nativePropertyHover(
        recordEntry.key.name,
        native.type,
        token,
        extractLeadingDocComment(source, recordEntry.key.span.start.line),
      );
    }
    const owner = memberAccessOwnerBefore(source, token);
    if (owner && isLocalValueName(result.ast, owner)) {
      return nativePropertyHover(`${owner}.${token.value}`, native.type, token);
    }
    const binding = findTopLevelBindingAtToken(source, result, token);
    if (binding) {
      const prefix = `${
        binding.outer.kind === "ExportDeclaration" ? "export " : ""
      }${binding.decl.isMut ? "mut " : ""}`;
      const name = formatBindingTarget(binding.decl.id);
      const docComment = extractLeadingDocComment(
        source,
        binding.outer.span.start.line,
      );
      if (binding.decl.init.kind === "FunctionExpression") {
        const signature = formatFunctionSignature(
          name,
          binding.decl.init,
          binding.decl.typeAnnotation,
          native.signature,
        );
        return {
          contents: {
            kind: MarkupKind.Markdown,
            value: formatMarkdownHover(
              `${prefix}${signature}`,
              "function",
              name,
              docComment,
              undefined,
              native.type,
            ),
          },
          range: spanToRange(token.span),
        };
      }
      const funType = formatTsTypeForFun(native.type);
      return {
        contents: {
          kind: MarkupKind.Markdown,
          value: formatMarkdownHover(
            `${prefix}${name}: ${funType}`,
            "binding",
            name,
            docComment,
            undefined,
            funType === native.type.trim() ? undefined : native.type,
          ),
        },
        range: spanToRange(token.span),
      };
    }
    const type = native.type;
    let docs = native.docs;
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
    const tags = native.tags;
    const details = [docs, tags].filter(Boolean).join("\n\n");
    const summary = collapseNativeOverloads(type);
    const note = summary.note ? `**${summary.note}**` : "**Native TypeScript**";
    return {
      contents: {
        kind: MarkupKind.Markdown,
        value: `\`\`\`ts\n${token.value}: ${summary.display}\n\`\`\`${
          [note, details].filter(Boolean).length
            ? `\n\n${[note, details].filter(Boolean).join("\n\n")}`
            : ""
        }`,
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

    const filename = uri.startsWith("file:") ? fileURLToPath(uri) : uri;
    const context = new TypeScriptCompilationContext(filename);
    const schemas = resolveImportedSchemas(program, context);
    const emitter = new Emitter(program, undefined, {
      importedSchemas: schemas,
    });
    emitter.emit();
    // Schema derivation normalizes extensionless relative TypeScript imports
    // to their emitted .js form; use the same probe imports for hover.
    const probe = program.body
      .flatMap((item) => {
        if (item.kind === "ImportDeclaration") {
          let specifier = item.source.raw.slice(1, -1);
          if (specifier.startsWith(".") && !/\.[a-zA-Z0-9]+$/.test(specifier))
            specifier += ".js";
          return [renderImport(item, JSON.stringify(specifier))];
        }
        return item.kind === "TsEscapeDeclaration" ? [item.code] : [];
      })
      .join("\n");
    const typeName =
      target.body.kind === "ImportedTsSchema"
        ? emitter.emitTypeNode(target.body.typeNode)
        : target.id.name;
    const structure = importedSchemaTypeTypeScript7(
      context.getNormalizedFilename(),
      probe,
      typeName,
    );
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
  const isMemberAccess =
    matchedIndex >= 2 && tokens[matchedIndex - 1].type === TokenType.DOT;
  const isOnToken =
    posCol >= token.span.start.column && posCol < token.span.end.column;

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
    // A locally bound value's member must win over a same-named catalog entry
    // such as `Layer.scoped` or `Effect.map`.
    if (isOnToken) {
      const memberHover = findMemberHover(
        source,
        uri,
        tokens,
        matchedIndex,
        documents,
        cache,
      );
      if (memberHover) return memberHover;
    }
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
      const tsHover = symbolHover(source, uri, token, undefined, documents);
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
              : symbolHover(source, uri, token, resolution.module, documents);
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

  if (isMemberAccess && isOnToken) {
    const memberHover = findMemberHover(
      source,
      uri,
      tokens,
      matchedIndex,
      documents,
      cache,
    );
    if (memberHover) return memberHover;
  }

  // Prefer the parsed declaration for local identifiers. This keeps hover
  // available when unrelated code fails type-checking and gives declarations
  // one consistent FunScript signature instead of a raw TS type.
  if (
    isOnToken &&
    !isMemberAccess &&
    (token.type === TokenType.IDENTIFIER ||
      token.type === TokenType.UPPER_IDENTIFIER)
  ) {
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
  }

  // Try TypeScript symbol hover before static DOC_CATALOG fallback so user
  // identifiers/member accesses named `map`, `filter`, `fail`, `record`, `error`,
  // etc. show their inferred TS type instead of static Effect docs.
  if (!skipSymbol && posCol < token.span.end.column) {
    const tsHover = symbolHover(source, uri, token, undefined, documents);
    if (tsHover) return tsHover;
  }

  // A known local declaration must not lose to the static docs catalog just
  // because its type could not be inferred. Fall back to the AST formatter with
  // an inferred signature (e.g. `result: Unknown`) before showing language docs.
  if (
    isOnToken &&
    !isMemberAccess &&
    (token.type === TokenType.IDENTIFIER ||
      token.type === TokenType.UPPER_IDENTIFIER)
  ) {
    const inferredHover = findHoverInAst(
      source,
      uri,
      posLine,
      posCol,
      tokens,
      documents,
      cache,
      true,
    );
    if (inferredHover) return inferredHover;
  }

  // Case D: Individual keyword, operator, primitive, or Effect function.
  // A member name without its prefix (e.g. `map` in `values.map`) must not
  // inherit unrelated catalog docs.
  if (!isMemberAccess) {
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

    // Check if the word itself has hover docs. A member name without its
    // prefix (e.g. `map` in `values.map`) must not inherit unrelated docs.
    const isMemberWord = start > 1 && currentLine[start - 1] === ".";
    if (!isMemberWord) {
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
  documents?: HoverDocument[],
): Promise<Hover | null> {
  const resolvedCache = cache ?? new ParsedDocumentCache();
  if (!/\bas[ \t]*\{/.test(source))
    return findHover(source, uri, position, false, documents, resolvedCache);
  const immediate = findHover(
    source,
    uri,
    position,
    true,
    documents,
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
    const { virtualSources, auxiliary } = collectImportSources(
      filename,
      source,
      sourcesFromDocuments(documents),
    );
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
