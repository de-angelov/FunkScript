import type {
  EffectTypeNode,
  FunctionTypeNode,
  RecordFieldSchema,
  SchemaDeclaration,
  TypeNode,
  TypeReferenceNode,
} from "../ast/types.js";
import { emitPropertyKey } from "./types.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import {
  emitRefinementStage,
  extractOptionInnerType,
  flattenPipelineStages,
} from "./schema-utils.js";
import { emitSchemaTypeField } from "./schema-type-field.js";

/** Emits a record field schema, including an inline `|>` refinement when present. */
export function emitRecordFieldSchema(
  ctx: SchemaEmitterContext,
  field: RecordFieldSchema,
): string {
  const base = emitSchemaTypeField(ctx, field.typeAnnotation);
  if (!field.refinement) return base;
  // Use the schema's `.pipe()` method rather than the generic `pipe` helper:
  // it preserves the precise schema type through each refinement stage.
  const stages = flattenPipelineStages(field.refinement).map((stage) =>
    emitRefinementStage(ctx, stage),
  );
  return `${base}.pipe(${stages.join(", ")})`;
}

export function emitCheckedRecordDecoder(
  ctx: SchemaEmitterContext,
  decl: SchemaDeclaration,
  exp: string,
): string {
  if (decl.body.kind !== "RecordSchema" || decl.typeParams?.length) return "";
  const primitive = (type: TypeNode | undefined): boolean =>
    type?.kind === "TypeReferenceNode" &&
    !type.typeArgs?.length &&
    ["String", "Number", "Boolean"].includes(type.name.name) &&
    !ctx.declaredTypeNames.has(type.name.name);
  const codec = (type: TypeNode | undefined): type is TypeReferenceNode =>
    !!type &&
    type.kind === "TypeReferenceNode" &&
    ((!type.typeArgs?.length &&
      (primitive(type) ||
        ctx.identityRecordSchemas.has(type.name.name) ||
        ctx.checkedTaggedSchemas.has(type.name.name) ||
        ctx.options.importedIdentitySchemas?.has(type.name.name) === true)) ||
      (type.name.name === "Option" &&
        type.typeArgs?.length === 1 &&
        codec(type.typeArgs[0])));
  const fields = decl.body.fields;
  const hasEffect = fields.some(
    (field) =>
      field.typeAnnotation.kind === "FunctionTypeNode" &&
      field.typeAnnotation.returnType.kind === "EffectTypeNode",
  );
  if (!fields.some((field) => field.typeAnnotation.kind === "FunctionTypeNode"))
    return "";
  for (const field of fields) {
    if (field.defaultValue || field.name.name === "__proto__") return "";
    const type = field.typeAnnotation;
    if (type.kind === "FunctionTypeNode") {
      if (
        type.typeParams?.length ||
        type.params.some(
          (param) => param.isRest || !codec(param.typeAnnotation),
        )
      )
        return "";
      if (type.returnType.kind === "EffectTypeNode") {
        if (!codec(type.returnType.success)) return "";
      } else if (
        hasEffect ||
        !(
          primitive(type.returnType) ||
          (type.returnType.kind === "TypeReferenceNode" &&
            type.returnType.name.name === "Void" &&
            !type.returnType.typeArgs?.length &&
            !ctx.declaredTypeNames.has("Void"))
        )
      )
        return "";
    } else if (!codec(type)) return "";
  }
  const name = `${decl.id.name}DecodeChecked`;
  if (
    ctx.bindings.has(name) ||
    ctx.declaredTypeNames.has(name) ||
    ctx.userImportBindings.has(name)
  ) {
    return "";
  }
  if (hasEffect) {
    const checkedName = `${decl.id.name}Checked`;
    if (
      ctx.declaredTypeNames.has(checkedName) ||
      ctx.bindings.has(checkedName) ||
      ctx.userImportBindings.has(checkedName)
    )
      return "";
  }
  ctx.addEffectImport("Schema");
  ctx.needsCheckedRecordDecoder = true;
  const checkedCodec = (type: TypeNode): string => {
    if (type.kind === "TypeReferenceNode") {
      const tagged = ctx.checkedTaggedSchemas.get(type.name.name);
      if (tagged) {
        const checks = tagged.variants
          .map((variant) => {
            const clauses = [
              `($value as { readonly _tag?: unknown })._tag === ${JSON.stringify(variant.name.name)}`,
            ];
            for (const field of variant.fields) {
              const fieldType = (field.typeAnnotation as TypeReferenceNode).name
                .name;
              const access = `($value as { readonly [key: string]: unknown })[${JSON.stringify(field.name.name)}]`;
              if (
                ctx.identityRecordSchemas.has(fieldType) ||
                ctx.options.importedIdentitySchemas?.has(fieldType)
              ) {
                clauses.push(`Schema.is(${fieldType})(${access})`);
              } else {
                clauses.push(
                  `typeof ${access} === ${JSON.stringify(fieldType.toLowerCase())}`,
                );
              }
            }
            return `(${clauses.join(" && ")})`;
          })
          .join(" || ");
        return `Schema.declare(($value: unknown): $value is ${ctx.emitTypeNode(type)} => typeof $value === "object" && $value !== null && !globalThis.Array.isArray($value) && (${checks}))`;
      }
      if (ctx.options.importedIdentitySchemas?.has(type.name.name))
        return type.name.name;
    }
    return emitSchemaTypeField(ctx, type);
  };
  const data = fields
    .filter((field) => field.typeAnnotation.kind !== "FunctionTypeNode")
    .map((field) => {
      const optionInner = extractOptionInnerType(field.typeAnnotation);
      if (optionInner) {
        return `${emitPropertyKey(field.name.name)}: Schema.OptionFromOptionalNullOr(${checkedCodec(optionInner)}, { onNoneEncoding: "omit" })`;
      }
      return `${emitPropertyKey(field.name.name)}: ${checkedCodec(field.typeAnnotation)}`;
    })
    .join(", ");
  const callbacks = fields
    .filter((field) => field.typeAnnotation.kind === "FunctionTypeNode")
    .map((field) => {
      const type = field.typeAnnotation as FunctionTypeNode;
      const args = type.params
        .map((param) => checkedCodec(param.typeAnnotation!))
        .join(", ");
      if (type.returnType.kind === "EffectTypeNode") {
        ctx.checkedCallbackKinds.add("effect");
        const callbackType = `${decl.id.name}[${JSON.stringify(field.name.name)}]`;
        return `${emitPropertyKey(field.name.name)}: ($value: unknown) => $funkscriptCheckedEffect($value as ${callbackType}, Schema.Tuple([${args}]), ${checkedCodec(type.returnType.success)})`;
      }
      if (
        type.returnType.kind === "TypeReferenceNode" &&
        type.returnType.name.name === "Void"
      ) {
        ctx.checkedCallbackKinds.add("void");
        return `${emitPropertyKey(field.name.name)}: ($value: unknown) => $funkscriptCheckedSyncVoid($value, Schema.Tuple([${args}]), ${type.params.length})`;
      }
      ctx.checkedCallbackKinds.add("sync");
      return `${emitPropertyKey(field.name.name)}: ($value: unknown) => $funkscriptCheckedSync($value, Schema.Tuple([${args}]), ${emitSchemaTypeField(ctx, type.returnType)})`;
    })
    .join(", ");
  if (hasEffect) {
    const callbackFields = fields.filter(
      (field) => field.typeAnnotation.kind === "FunctionTypeNode",
    );
    const keys = callbackFields
      .map((field) => JSON.stringify(field.name.name))
      .join(" | ");
    const checkedFields = callbackFields
      .map((field) => {
        const type = field.typeAnnotation as FunctionTypeNode;
        const output = type.returnType as EffectTypeNode;
        const params = type.params
          .map(
            (param) =>
              `${ctx.emitBindingTarget(param.name)}: ${ctx.emitTypeNode(param.typeAnnotation!)}`,
          )
          .join(", ");
        const error = output.error ? ctx.emitTypeNode(output.error) : "never";
        const requirements = output.requirements
          ? ctx.emitTypeNode(output.requirements)
          : "never";
        ctx.addEffectImport("Effect");
        return `${emitPropertyKey(field.name.name)}: (${params}) => Effect.Effect<${ctx.emitTypeNode(output.success)}, ${error} | $funkscriptCallbackBoundaryError, ${requirements}>`;
      })
      .join("; ");
    const checkedName = `${decl.id.name}Checked`;
    return `\n${exp}type ${checkedName} = Omit<${decl.id.name}, ${keys}> & { ${checkedFields} };\n${exp}const ${name} = ($input: ${decl.id.name}): ${checkedName} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${data} }), { ${callbacks} });`;
  }
  return `\n${exp}const ${name} = ($input: unknown): ${decl.id.name} => $funkscriptDecodeCheckedRecord($input, Schema.Struct({ ${data} }), { ${callbacks} }, [] as const);`;
}
