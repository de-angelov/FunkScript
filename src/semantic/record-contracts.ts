import * as Schema from "effect/Schema";
import { isJSNullishType } from "../ast/fields.js";
import type {
  RecordSchema,
  TaggedUnionSchema,
  RecordTypeNode,
  Span,
  TypeNode,
} from "../ast/types.js";

export const RECORD_CONTRACT_BRAND = "$funkscriptRecordContract";

export interface CheckedDecoderSkip {
  span: Span;
  reason: string;
}

/** Keep qualified Effect decoders distinct from static types such as Schema.Codec<A>. */
export function isEffectSchemaValue(type: TypeNode): boolean {
  return (
    type.kind === "QualifiedTypeReferenceNode" &&
    type.parts.length === 2 &&
    type.parts[0]?.name === "Schema" &&
    type.parts[1] !== undefined &&
    !type.typeArgs?.length &&
    Schema.isSchema(Reflect.get(Schema, type.parts[1].name))
  );
}

/** Records and tagged unions with static payloads cannot validate those fields at runtime. */
export function isRecordContract(
  schema: RecordSchema | TaggedUnionSchema,
  staticTypeNames?: ReadonlySet<string>,
  unverifiedTypeImports?: ReadonlySet<string>,
  runtimeSchemaNames?: ReadonlySet<string>,
): boolean {
  const isStatic = (type: TypeNode): boolean => {
    if (
      type.kind === "FunctionTypeNode" ||
      type.kind === "EffectTypeNode" ||
      (type.kind === "QualifiedTypeReferenceNode" &&
        !isEffectSchemaValue(type) &&
        !(
          !type.typeArgs?.length &&
          type.parts[0] !== undefined &&
          runtimeSchemaNames?.has(type.parts[0].name) === true
        )) ||
      type.kind === "TypeQueryNode" ||
      type.kind === "IndexedAccessTypeNode"
    )
      return true;
    if (type.kind === "ParenthesizedTypeNode") return isStatic(type.typeNode);
    if (type.kind === "RecordTypeNode")
      return type.fields.some((field) => isStatic(field.typeAnnotation));
    if (type.kind === "ArrayTypeNode") return isStatic(type.elementType);
    if (type.kind === "UnionTypeNode" || type.kind === "IntersectionTypeNode")
      return type.types.some(isStatic);
    if (type.kind === "TypeReferenceNode") {
      // A type-only import alone does not establish a generic contract.
      // Let runtime schema derivation diagnose unsupported instantiations.
      if (
        staticTypeNames?.has(type.name.name) &&
        !(type.typeArgs?.length && unverifiedTypeImports?.has(type.name.name))
      )
        return true;
      return type.typeArgs?.some(isStatic) ?? false;
    }
    return false;
  };
  if (schema.kind === "TaggedUnionSchema")
    return schema.variants.some((variant) =>
      variant.fields.some((field) => isStatic(field.typeAnnotation)),
    );
  return schema.fields.some((field) => isStatic(field.typeAnnotation));
}

export function recordContractType(schema: RecordSchema): RecordTypeNode {
  return {
    kind: "RecordTypeNode",
    fields: schema.fields.map((field) => ({
      kind: "RecordTypeField",
      name: field.name,
      typeAnnotation: field.typeAnnotation,
      // Contract access uses this flag to wrap optional reads in Option.
      // JSNullish properties keep raw values and get their ? in type emission.
      optional: field.optional && !isJSNullishType(field.typeAnnotation),
      defaultValue: field.defaultValue,
      span: field.span,
    })),
    span: schema.span,
  };
}
