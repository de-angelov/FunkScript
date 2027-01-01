import { resolveSchemaUnions } from "../semantic/runtime-unions.js";
import { FunkScriptError } from "../errors.js";
import type {
  BindingDeclaration,
  EffectBindStatement,
  ErrorDeclaration,
  ErrorField,
  ExportDeclaration,
  Expression,
  FunctionExpression,
  ImportSpecifier,
  JSXAttribute,
  JSXTagName,
  Parameter,
  Program,
  RecordFieldSchema,
  SchemaDeclaration,
  ServiceDeclaration,
  ServiceLayerExpression,
  ServiceMember,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
  VariantDeclaration,
  VariantField,
} from "../ast/types.js";
import { formatBindingTarget, formatTypeNode } from "./format-type.js";
import { createTextDocument, lineTextAt } from "./text-document.js";

export interface HoverDocument {
  uri: string;
  text: string;
}

export type JsxAttrHit = { tagName: JSXTagName; attr: JSXAttribute };

export type AstDeclNode =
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

export function isExpectedHoverError(error: unknown): boolean {
  return error instanceof FunkScriptError || error instanceof URIError;
}

export function stripImportQualifiers(type: string): string {
  return type.replace(
    /\bimport\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\)\.|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
    (token) => (token.startsWith("import(") ? "" : token),
  );
}

/** Normalize a native TypeScript type into FunkScript spelling for the FunkScript view. */
export function formatTsTypeForFun(type: string): string {
  const quoted: string[] = [];
  let result = stripImportQualifiers(type).replace(
    /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
    (match) => {
      quoted.push(match);
      // Private-use delimiter so quoted literals survive identifier rewrites.
      return `\uE000${quoted.length - 1}\uE000`;
    },
  );
  result = result
    .replace(/\bEffect\.Effect\s*</g, "Effect<")
    .replace(/\bOption\.Option\s*</g, "Option<")
    .replace(/\bResult\.Result\s*</g, "Result<")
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
  return result
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /\uE000(\d+)\uE000/g,
      (_match, index: string) => quoted[Number(index)] ?? "",
    );
}

export function isCoarseInferredType(type: string): boolean {
  return (
    type === "unknown" ||
    type === "Array<unknown>" ||
    type === "Effect<...>" ||
    type === "{ ... }"
  );
}

const LAYER_PRESERVING_STAGES = new Set([
  "provide",
  "provideMerge",
  "merge",
  "fresh",
  "orDie",
  "catch",
  "catchAll",
  "tapError",
  "tapErrorCause",
]);

function isLayerPreservingStage(stage: Expression): boolean {
  const callee = stage.kind === "CallExpression" ? stage.callee : stage;
  if (callee.kind === "Identifier") {
    return LAYER_PRESERVING_STAGES.has(callee.name);
  }
  if (
    callee.kind === "MemberExpression" &&
    callee.object.kind === "UpperIdentifier" &&
    callee.object.name === "Layer"
  ) {
    return LAYER_PRESERVING_STAGES.has(callee.property.name);
  }
  return false;
}

/** Unwrap a service layer piped through Layer-preserving stages such as `|> provide(...)`. */
export function unwrapServiceLayerExpression(
  expr: Expression,
): ServiceLayerExpression | undefined {
  let current: Expression = expr;
  while (current.kind === "PipelineExpression") {
    if (!isLayerPreservingStage(current.right)) return undefined;
    current = current.left;
  }
  return current.kind === "ServiceLayerExpression" ? current : undefined;
}

export function inferQuickExprType(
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
    case "RegexLiteral":
      return "RegExp";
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
    case "PipelineExpression": {
      const layer = unwrapServiceLayerExpression(expr);
      return layer ? formatServiceName(layer.service) : "unknown";
    }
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

export function formatServiceName(service: Expression): string {
  if (service.kind === "Identifier" || service.kind === "UpperIdentifier")
    return service.name;
  if (service.kind === "MemberExpression")
    return `${formatServiceName(service.object)}.${service.property.name}`;
  return "Service";
}

export function formatFunctionSignature(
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

export function extractLeadingDocComment(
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

/**
 * Return `tsType` only when FunkScript normalization lost information that
 * matters for JS/TS interop (e.g. TypeScript `any` normalized to `Unknown`).
 */
function lossyTypeScriptType(tsType: string): string | undefined {
  const withoutStrings = tsType.replace(
    /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
    '""',
  );
  return /\bany\b/.test(withoutStrings) ? tsType : undefined;
}

export function formatMarkdownHover(
  signature: string,
  kindLabel: string,
  name: string,
  docComment: string | null,
  originInfo?: string,
  tsType?: string,
): string {
  const parts = [`\`\`\`funkscript\n${signature}\n\`\`\``, "***"];
  const header = originInfo
    ? `**${kindLabel}** \`${name}\` — ${originInfo}`
    : `**${kindLabel}** \`${name}\``;
  parts.push(header);
  if (docComment) {
    parts.push(docComment);
  }
  const meaningfulTsType = tsType ? lossyTypeScriptType(tsType) : undefined;
  if (meaningfulTsType) {
    parts.push(
      `**TypeScript:** \`${meaningfulTsType.replace(/\s+/g, " ").trim()}\``,
    );
  }
  return parts.join("\n\n");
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
  const { program: resolved, kinds } = resolveSchemaUnions(program);
  const schemaName = decl.id.name;
  const kind = kinds.get(schemaName);
  if (kind === "static") {
    return `**Compile-time contract** \`${schemaName}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
  }
  for (const entry of resolved.body) {
    const target =
      entry.kind === "ExportDeclaration" ? entry.declaration : entry;
    if (target.kind === "SchemaDeclaration" && target.id.name === schemaName) {
      decl = target;
      break;
    }
  }
  if (
    decl.body.kind === "TaggedUnionSchema" &&
    decl.body.variants.every((v) => kinds.get(v.name.name) === "error")
  )
    return `**Union schema** \`${schemaName}\`\n\nThe runtime decoder reuses the original error classes and payloads.`;
  if (typeof kind === "number" && decl.body.kind === "StructuralUnionSchema")
    return `**Generic union schema** \`${schemaName}\`\n\nCall this schema factory with ${kind} runtime schema argument(s) to create a decoder.`;
  switch (decl.body.kind) {
    case "TaggedUnionSchema": {
      const fields = decl.body.variants.flatMap((variant) => variant.fields);
      const typeParams = decl.typeParams?.map((param) => param.name.name) ?? [];
      const paramSet = new Set(typeParams);
      if (
        typeParams.length > 0 &&
        fields.some((field) =>
          usesTypeParameter(field.typeAnnotation, paramSet),
        )
      ) {
        const name = `${decl.id.name}<${typeParams.join(", ")}>`;
        return `**Generic tagged union schema** \`${name}\`\n\nCall the schema factory \`${decl.id.name}(${typeParams.map((param) => `schemaFor${param}`).join(", ")})\` with runtime schemas to create a decoder. The type describes decoded data.`;
      }
      return `**Tagged union schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime decoder over tagged variants.`;
    }
    case "StructuralUnionSchema":
      return `**Union schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime decoder for the listed member types.`;
    case "RefinementSchema":
      return `**Refined schema** \`${decl.id.name}\`\n\nThis declaration applies a runtime refinement to a base type.`;
    case "TypeSignatureSchema":
      if (decl.body.runtimeAlias)
        return typeof kind === "number"
          ? `**Generic schema alias** \`${schemaName}\`\n\nCall this schema factory with ${kind} runtime schema argument(s) to create a decoder.`
          : `**Schema alias** \`${schemaName}\`\n\nThis alias provides a runtime decoder for the underlying type.`;
      return `**Compile-time contract** \`${decl.id.name}\`\n\nThis declaration provides a type only. It does not validate data or callbacks at runtime.`;
    case "ImportedTsSchema":
      return `**TypeScript-derived schema** \`${decl.id.name}\`\n\nThis declaration derives its runtime schema from TypeScript type information.`;
    case "ExpressionSchema":
      return `**Runtime schema** \`${decl.id.name}\`\n\nThis declaration binds an Effect Schema value and derives its decoded type.`;
    case "RecordSchema":
      break;
    default:
      return null;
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
    return `**Generic data schema** \`${name}\`\n\nCall the schema factory \`${decl.id.name}(${typeParams.map((param) => `schemaFor${param}`).join(", ")})\` with runtime schemas to create a decoder. The type describes decoded data.`;
  }
  return `**Data schema** \`${decl.id.name}\`\n\nThis declaration provides a runtime schema and a decoded data type.`;
}

export function formatSchemaHover(
  signature: string,
  decl: SchemaDeclaration,
  program: Program | undefined,
  docComment: string | null,
  originInfo?: string,
): string {
  const summary = schemaHoverSummary(decl, program);
  const parts = [`\`\`\`funkscript\n${signature}\n\`\`\``, "***"];
  if (summary) parts.push(summary);
  if (originInfo) parts.push(originInfo);
  if (docComment) parts.push(docComment);
  return parts.join("\n\n");
}

function formatDeclarationTypeParams(
  typeParams: TypeParameter[] | undefined,
): string {
  return typeParams?.length
    ? `<${typeParams
        .map((param) =>
          param.constraint
            ? `${param.name.name} extends ${formatTypeNode(param.constraint)}`
            : param.name.name,
        )
        .join(", ")}>`
    : "";
}

function formatErrorSignature(
  decl: ErrorDeclaration,
  isExported: boolean,
): string {
  const prefix = isExported ? "export " : "";
  if (decl.payload)
    return `${prefix}error ${decl.id.name} = ${decl.payload.name.name}`;
  const typeParams = formatDeclarationTypeParams(decl.typeParams);
  if (decl.fields.length === 0) {
    return `${prefix}error ${decl.id.name}${typeParams} = {}`;
  }
  const fields = decl.fields
    .map((f) => `  ${formatFieldSignature(f)}`)
    .join("\n");
  return `${prefix}error ${decl.id.name}${typeParams} = {\n${fields}\n}`;
}

function formatServiceSignature(
  decl: ServiceDeclaration,
  isExported: boolean,
): string {
  const prefix = isExported ? "export " : "";
  const typeParams = formatDeclarationTypeParams(decl.typeParams);
  const tag = decl.customTag ? ` ${decl.customTag.raw}` : "";
  if (decl.members.length === 0) {
    return `${prefix}service ${decl.id.name}${typeParams}${tag} = {}`;
  }
  const members = decl.members
    .map((m) => `  ${formatServiceMemberSignature(m)}`)
    .join("\n");
  return `${prefix}service ${decl.id.name}${typeParams}${tag} = {\n${members}\n}`;
}

export function formatServiceMemberSignature(member: ServiceMember): string {
  return `${member.name.name}: ${formatTypeNode(member.typeAnnotation)}`;
}

export function formatFieldSignature(
  field: RecordFieldSchema | VariantField | ErrorField,
): string {
  return `${field.name.name}: ${formatTypeNode(field.typeAnnotation)}`;
}

export function formatParameterSignature(parameter: Parameter): string {
  const name = `${parameter.isRest ? "..." : ""}${formatBindingTarget(parameter.name)}`;
  return parameter.typeAnnotation
    ? `${name}: ${formatTypeNode(parameter.typeAnnotation)}`
    : name;
}

export function formatVariantSignature(decl: VariantDeclaration): string {
  if (decl.fields.length === 0) return `| ${decl.name.name}`;
  const fields = decl.fields
    .map((field) => formatFieldSignature(field))
    .join(", ");
  return `| ${decl.name.name}(${fields})`;
}

export function formatTopLevelDeclarationHover(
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
      const serviceLayer = unwrapServiceLayerExpression(decl.init);
      if (serviceLayer) {
        return formatMarkdownHover(
          `${prefix}${bindingName} = ${formatServiceName(serviceLayer.service)} { ... }`,
          "service layer",
          bindingName,
          docComment,
          originInfo,
        );
      }
      if (decl.init.kind === "FunctionExpression") {
        const sig = `${prefix}${decl.init.isTailrec ? "tailrec " : ""}${formatFunctionSignature(bindingName, decl.init, decl.typeAnnotation)}`;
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
