import { isEffectSchemaValue } from "../compiler/record-contracts.js";
import { isJSNullishType } from "../ast/fields.js";
import type { TypeNode } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import { PRIMITIVE_TYPES, emitPropertyKey } from "./types.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import { extractOptionInnerType } from "./schema-utils.js";

export interface SchemaTypeFieldOptions {
  deferRuntimeReferences?: boolean;
  /** The compiler verified every nested argument while resolving an alias or union. */
  resolvedArguments?: boolean;
  onUnsupported?: (type: TypeNode) => never;
}

export function emitSchemaTypeField(
  ctx: SchemaEmitterContext,
  typeNode: TypeNode,
  options: SchemaTypeFieldOptions = {},
): string {
  const unsupported = (): never => {
    if (options.onUnsupported) return options.onUnsupported(typeNode);
    throw new FunkScriptError(
      `Cannot validate '${ctx.emitTypeNode(typeNode)}' without a runtime schema. Provide a decoder or explicitly use Unknown.`,
      typeNode.span,
    );
  };
  const runtimeReference = (expression: string): string =>
    options.deferRuntimeReferences
      ? `Schema.suspend(() => ${expression})`
      : expression;
  // Effect schema values such as Schema.Trim are decoders, not opaque TS types.
  if (
    typeNode.kind === "QualifiedTypeReferenceNode" &&
    isEffectSchemaValue(typeNode)
  ) {
    ctx.addEffectImport("Schema");
    return typeNode.parts.map((part) => part.name).join(".");
  }
  if (
    typeNode.kind === "QualifiedTypeReferenceNode" ||
    typeNode.kind === "TypeQueryNode" ||
    typeNode.kind === "IndexedAccessTypeNode"
  ) {
    return unsupported();
  }
  if (typeNode.kind === "ParenthesizedTypeNode") {
    return emitSchemaTypeField(ctx, typeNode.typeNode, options);
  }
  ctx.addEffectImport("Schema");
  if (typeNode.kind === "LiteralTypeNode")
    return `Schema.Literal(${JSON.stringify(typeNode.value)})`;
  if (
    typeNode.kind === "FunctionTypeNode" ||
    typeNode.kind === "EffectTypeNode"
  ) {
    if (options.onUnsupported) return unsupported();
    throw new FunkScriptError(
      "Runtime schema fields cannot validate function or Effect types; use a separate type or an explicit schema",
      typeNode.span,
    );
  }
  if (typeNode.kind === "RecordTypeNode") {
    const inner = typeNode.fields
      .map((f) => {
        const fieldKey = emitPropertyKey(f.name.name);
        const optionInner = !f.defaultValue
          ? extractOptionInnerType(f.typeAnnotation)
          : undefined;
        if (optionInner) {
          const innerSchema = emitSchemaTypeField(ctx, optionInner, options);
          return `  ${fieldKey}: Schema.OptionFromOptionalNullOr(${innerSchema}, { onNoneEncoding: "omit" })`;
        }
        const schema = emitSchemaTypeField(ctx, f.typeAnnotation, options);
        if (f.defaultValue) {
          ctx.addEffectImport("Effect");
          return `  ${fieldKey}: ${schema}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${ctx.emitExpression(f.defaultValue)})))`;
        }
        if (isJSNullishType(f.typeAnnotation))
          return `  ${fieldKey}: Schema.optionalKey(${schema})`;
        return `  ${fieldKey}: ${schema}`;
      })
      .join(",\n");
    return `Schema.Struct({\n${inner}\n})`;
  }
  if (typeNode.kind === "ArrayTypeNode") {
    return `Schema.Array(${emitSchemaTypeField(ctx, typeNode.elementType, options)})`;
  }
  if (typeNode.kind === "UnionTypeNode") {
    return `Schema.Union([${typeNode.types.map((type) => emitSchemaTypeField(ctx, type, options)).join(", ")}])`;
  }
  if (typeNode.kind === "TypeReferenceNode") {
    const tName = typeNode.name.name;
    if (options.onUnsupported && ctx.recursiveTaggedUnions.has(tName))
      return unsupported();
    if (ctx.activeSchemaParameters?.has(tName)) return tName;
    if (tName === "SchemaInput" && !ctx.declaredTypeNames.has(tName)) {
      if (options.onUnsupported) return unsupported();
      throw new Error(
        "SchemaInput is a static input type, not a runtime schema; use the schema itself for validation",
      );
    }
    const genericArity =
      ctx.genericDataSchemas.get(tName) ??
      ctx.options.importedGenericDataSchemas?.get(tName);
    if (genericArity !== undefined) {
      if (typeNode.typeArgs?.length !== genericArity)
        throw new FunkScriptError(
          `Generic data schema '${tName}' requires ${genericArity} schema argument(s).`,
          typeNode.span,
        );
      const imported =
        ctx.options.importedGenericDataSchemas?.has(tName) === true;
      const args = typeNode.typeArgs.map((arg) =>
        options.resolvedArguments
          ? emitSchemaTypeField(ctx, arg, { resolvedArguments: true })
          : emitGenericSchemaArgument(
              ctx,
              arg,
              imported,
              options.onUnsupported,
            ),
      );
      const schemaExpression = `${tName}(${args.join(", ")})`;
      return runtimeReference(schemaExpression);
    }
    const errorCodec = ctx.errorCodecs.get(tName);
    if (errorCodec && !typeNode.typeArgs?.length)
      return runtimeReference(errorCodec);
    if (ctx.runtimeSchemaNames.has(tName)) return runtimeReference(tName);
    if (ctx.options.importedSchemas?.has(tName))
      return ctx.options.importedSchemas.get(tName)!;
    if (PRIMITIVE_TYPES[tName] || tName === "Duration")
      return `Schema.${tName}`;
    if (
      tName === "UUID" &&
      !ctx.declaredTypeNames.has(tName) &&
      !ctx.userImportBindings.has(tName)
    )
      return "Schema.String.check(Schema.isUUID())";
    if (
      tName === "Int" &&
      !ctx.declaredTypeNames.has(tName) &&
      !ctx.userImportBindings.has(tName)
    )
      return "Schema.Int";
    if (tName === "Option" && typeNode.typeArgs) {
      return `Schema.Option(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (tName === "JSNullish" && typeNode.typeArgs?.length === 1) {
      return `Schema.NullishOr(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (tName === "JSNullish") {
      throw new FunkScriptError(
        "JSNullish requires exactly one type argument",
        typeNode.span,
      );
    }
    if (tName === "Array" && typeNode.typeArgs?.length === 1) {
      return `Schema.Array(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (tName === "Record" && typeNode.typeArgs?.length === 2) {
      return `Schema.Record(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)}, ${emitSchemaTypeField(ctx, typeNode.typeArgs[1], options)})`;
    }
    if (ctx.userImportBindings.has(tName)) {
      if (typeNode.typeArgs?.length)
        throw new FunkScriptError(
          `Cannot derive a runtime schema for imported generic '${tName}' here. Instantiate its schema factory explicitly.`,
          typeNode.span,
        );
      return tName;
    }
    if (ctx.recordContracts.has(tName)) {
      const contract = ctx.recordContracts.get(tName)!;
      return emitSchemaTypeField(ctx, contract, options);
    }
    if (typeNode.typeArgs?.length)
      throw new FunkScriptError(
        `Cannot derive a runtime schema for generic '${tName}' here. Provide a concrete runtime schema explicitly.`,
        typeNode.span,
      );
    return unsupported();
  }
  if (options.onUnsupported) return options.onUnsupported(typeNode);
  return ctx.emitTypeNode(typeNode);
}

function emitGenericSchemaArgument(
  ctx: SchemaEmitterContext,
  type: TypeNode,
  verifyImports = false,
  onUnsupported?: SchemaTypeFieldOptions["onUnsupported"],
): string {
  const emitArgument = (arg: TypeNode, verify = verifyImports): string =>
    emitGenericSchemaArgument(ctx, arg, verify, onUnsupported);
  if (type.kind === "ParenthesizedTypeNode") return emitArgument(type.typeNode);
  if (type.kind === "LiteralTypeNode")
    return `Schema.Literal(${JSON.stringify(type.value)})`;
  if (type.kind === "RecordTypeNode" || type.kind === "UnionTypeNode") {
    return emitSchemaTypeField(ctx, type, { onUnsupported });
  }
  if (type.kind === "TypeReferenceNode") {
    const name = type.name.name;
    if (ctx.activeSchemaParameters?.has(name) && !type.typeArgs?.length)
      return name;
    if (
      ["String", "Number", "Boolean"].includes(name) &&
      !type.typeArgs?.length &&
      !ctx.declaredTypeNames.has(name)
    )
      return emitSchemaTypeField(ctx, type);
    if (name === "Option" && type.typeArgs?.length === 1)
      return `Schema.Option(${emitArgument(type.typeArgs[0])})`;
    if (name === "Array" && type.typeArgs?.length === 1)
      return `Schema.Array(${emitArgument(type.typeArgs[0])})`;
    if (name === "Record" && type.typeArgs?.length === 2)
      return `Schema.Record(${emitArgument(type.typeArgs[0])}, ${emitArgument(type.typeArgs[1])})`;
    const arity =
      ctx.genericDataSchemas.get(name) ??
      ctx.options.importedGenericDataSchemas?.get(name);
    if (arity !== undefined && type.typeArgs?.length === arity)
      return `${name}(${type.typeArgs.map((arg) => emitArgument(arg, verifyImports || ctx.options.importedGenericDataSchemas?.has(name) === true)).join(", ")})`;
    if (
      !type.typeArgs?.length &&
      (ctx.runtimeSchemaNames.has(name) ||
        ctx.recordContracts.has(name) ||
        (ctx.userImportBindings.has(name) &&
          (!verifyImports || ctx.options.importedDataSchemas?.has(name))))
    )
      return emitSchemaTypeField(ctx, type, { onUnsupported });
  }
  if (onUnsupported) return onUnsupported(type);
  throw new FunkScriptError(
    "Generic data schema arguments must name a runtime data schema or supported primitive; compile-time contracts and unknown types cannot validate data.",
    type.span,
  );
}
