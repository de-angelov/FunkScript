import { isEffectSchemaValue } from "../semantic/record-contracts.js";
import { isJSNullishType } from "../ast/fields.js";
import type { TypeNode } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import { PRIMITIVE_TYPES, emitPropertyKey } from "./types.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import { extractOptionInnerType } from "./schema-utils.js";
import {
  builtinContainerArity,
  isEmitterSchemaNameShadowed,
  isGenericSchemaPrimitive,
} from "../semantic/schema-type-names.js";

interface GenericSchemaInfo {
  arity: number;
  imported: boolean;
}

function genericSchemaInfo(
  ctx: SchemaEmitterContext,
  name: string,
): GenericSchemaInfo | undefined {
  const local = ctx.genericDataSchemas.get(name);
  if (local !== undefined) return { arity: local, imported: false };
  const imported = ctx.options.importedGenericDataSchemas?.get(name);
  return imported === undefined
    ? undefined
    : { arity: imported, imported: true };
}

function requireGenericSchemaArity(
  name: string,
  info: GenericSchemaInfo,
  typeNode: { typeArgs?: TypeNode[] | undefined; span: TypeNode["span"] },
): TypeNode[] {
  const args = typeNode.typeArgs ?? [];
  if (args.length !== info.arity)
    throw new FunkScriptError(
      `Generic data schema '${name}' requires ${info.arity} schema argument(s).`,
      typeNode.span,
    );
  return args;
}

export interface SchemaTypeFieldOptions {
  deferRuntimeReferences?: boolean | undefined;
  /** The compiler verified every nested argument while resolving an alias or union. */
  resolvedArguments?: boolean | undefined;
  onUnsupported?: ((type: TypeNode) => never) | undefined;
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
  // Members of runtime schemas such as `AppRoute.Home` are runtime codecs too.
  if (
    typeNode.kind === "QualifiedTypeReferenceNode" &&
    !typeNode.typeArgs?.length &&
    typeNode.parts[0] &&
    ctx.runtimeSchemaNames.has(typeNode.parts[0].name)
  ) {
    return runtimeReference(typeNode.parts.map((part) => part.name).join("."));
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
  if (typeNode.kind === "EffectTypeNode") {
    ctx.addEffectImport("Effect");
    ctx.addEffectImport("Schema");
    const effectType = ctx.emitTypeNode(typeNode);
    return `Schema.declare((u): u is ${effectType} => Effect.isEffect(u))`;
  }
  if (typeNode.kind === "FunctionTypeNode") {
    if (options.onUnsupported) return unsupported();
    throw new FunkScriptError(
      "Runtime schema fields cannot validate function types; use a separate type or a checked callback boundary",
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
    if (
      options.onUnsupported &&
      ctx.recursiveTaggedUnions.has(tName) &&
      !ctx.runtimeSchemaNames.has(tName)
    )
      return unsupported();
    if (ctx.activeSchemaParameters?.has(tName)) return tName;
    const shadowed = (name: string) => isEmitterSchemaNameShadowed(ctx, name);
    if (tName === "SchemaInput" && !shadowed(tName)) {
      if (options.onUnsupported) return unsupported();
      throw new FunkScriptError(
        "SchemaInput is a static input type, not a runtime schema; use the schema itself for validation",
        typeNode.span,
      );
    }
    const generic = genericSchemaInfo(ctx, tName);
    if (generic) {
      const args = requireGenericSchemaArity(tName, generic, typeNode).map(
        (arg) =>
          options.resolvedArguments
            ? emitSchemaTypeField(ctx, arg, { resolvedArguments: true })
            : emitGenericSchemaArgument(
                ctx,
                arg,
                generic.imported,
                options.onUnsupported,
              ),
      );
      const schemaExpression = `${tName}(${args.join(", ")})`;
      return runtimeReference(schemaExpression);
    }
    const errorCodec = ctx.errorCodecs.get(tName);
    if (errorCodec && !typeNode.typeArgs?.length)
      return runtimeReference(errorCodec);
    if (ctx.runtimeSchemaNames.has(tName)) {
      if (
        options.deferRuntimeReferences &&
        ctx.recursiveTaggedUnions.has(tName)
      ) {
        return `Schema.suspend((): Schema.Codec<${tName}, unknown> => ${tName})`;
      }
      return runtimeReference(tName);
    }
    if (ctx.options.importedSchemas?.has(tName))
      return ctx.options.importedSchemas.get(tName)!;
    const builtinAvailable = !shadowed(tName);
    if (builtinAvailable && (PRIMITIVE_TYPES[tName] || tName === "Duration"))
      return `Schema.${tName}`;
    if (builtinAvailable && tName === "UUID")
      return "Schema.String.check(Schema.isUUID())";
    if (builtinAvailable && tName === "Int") return "Schema.Int";
    if (builtinAvailable && tName === "Option" && typeNode.typeArgs?.[0]) {
      return `Schema.Option(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (
      builtinAvailable &&
      tName === "JSNullish" &&
      typeNode.typeArgs?.length === 1 &&
      typeNode.typeArgs[0]
    ) {
      return `Schema.NullishOr(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (tName === "JSNullish" && builtinAvailable) {
      throw new FunkScriptError(
        "JSNullish requires exactly one type argument",
        typeNode.span,
      );
    }
    if (
      builtinAvailable &&
      tName === "Array" &&
      typeNode.typeArgs?.length === 1 &&
      typeNode.typeArgs[0]
    ) {
      return `Schema.Array(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)})`;
    }
    if (
      builtinAvailable &&
      tName === "Record" &&
      typeNode.typeArgs?.length === 2 &&
      typeNode.typeArgs[0] &&
      typeNode.typeArgs[1]
    ) {
      return `Schema.Record(${emitSchemaTypeField(ctx, typeNode.typeArgs[0], options)}, ${emitSchemaTypeField(ctx, typeNode.typeArgs[1], options)})`;
    }
    if (ctx.isImportedBinding(tName, typeNode.span.start.offset)) {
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
    const shadowed = (candidate: string) =>
      isEmitterSchemaNameShadowed(ctx, candidate);
    const generic = genericSchemaInfo(ctx, name);
    if (generic) {
      const verify = verifyImports || generic.imported;
      return `${name}(${requireGenericSchemaArity(name, generic, type)
        .map((arg) => emitArgument(arg, verify))
        .join(", ")})`;
    }
    if (isGenericSchemaPrimitive(name, shadowed) && !type.typeArgs?.length)
      return emitSchemaTypeField(ctx, type);
    const containerArity = builtinContainerArity(name, shadowed);
    if (
      (name === "Option" || name === "Array") &&
      containerArity === 1 &&
      type.typeArgs?.length === 1 &&
      type.typeArgs[0]
    ) {
      return `Schema.${name}(${emitArgument(type.typeArgs[0])})`;
    }
    if (
      name === "Record" &&
      containerArity === 2 &&
      type.typeArgs?.length === 2 &&
      type.typeArgs[0] &&
      type.typeArgs[1]
    ) {
      return `Schema.Record(${emitArgument(type.typeArgs[0])}, ${emitArgument(type.typeArgs[1])})`;
    }
    if (
      !type.typeArgs?.length &&
      (ctx.runtimeSchemaNames.has(name) ||
        ctx.recordContracts.has(name) ||
        (ctx.isImportedBinding(name, type.span.start.offset) &&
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
