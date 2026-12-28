import type {
  SchemaDeclaration,
  TaggedUnionSchema,
  TypeNode,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import { emitPropertyKey } from "./types.js";
import { genericSchemaParametersAreSupported } from "../compiler/schemas/generic-parameters.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import { extractOptionInnerType } from "./schema-utils.js";
import { emitSchemaTypeField } from "./schema-type-field.js";
import { emitRecordFieldSchema } from "./schema-fields.js";

export function emitGenericSchemaRuntimeParameters(
  name: string,
  parameters: string[],
): { typeParams: string; values: string; checks: string } {
  const args = parameters
    .map(
      (param) =>
        `${param} extends Schema.Constraint & { readonly "~type.optionality": "required"; readonly "~type.mutability": "readonly" }`,
    )
    .join(", ");
  const values = parameters.map((param) => `${param}: ${param}`).join(", ");
  const checks = parameters
    .map(
      (param) =>
        `  if (!Schema.isSchema(${param}) || $funkscriptSchemaAST.isOptional($funkscriptSchemaAST.toType(${param}.ast)) || $funkscriptSchemaAST.toType(${param}.ast).context?.isMutable) throw new TypeError(${JSON.stringify(`${name} requires a schema without optional-key or mutable-key modifiers for ${param}`)});`,
    )
    .join("\n");
  return {
    typeParams: `<${args}${parameters.length === 1 ? "," : ""}>`,
    values,
    checks,
  };
}

export function emitTaggedUnionSchemaVariants(
  ctx: SchemaEmitterContext,
  variants: TaggedUnionSchema["variants"],
  indent: string,
): string {
  return variants
    .map((variant) => {
      const fields = variant.fields
        .map(
          (field) =>
            `${emitPropertyKey(field.name.name)}: ${emitSchemaTypeField(ctx, field.typeAnnotation, { deferRuntimeReferences: true })}`,
        )
        .join(", ");
      return `${indent}${emitPropertyKey(variant.name.name)}: ${fields ? `{ ${fields} }` : "{}"}`;
    })
    .join(",\n");
}

export function emitGenericDataSchema(
  ctx: SchemaEmitterContext,
  decl: SchemaDeclaration,
  exp: string,
): string {
  if (
    (decl.body.kind !== "RecordSchema" &&
      decl.body.kind !== "StructuralUnionSchema" &&
      !(decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias)) ||
    !decl.typeParams?.length
  )
    throw new Error("Expected a generic data schema");
  const parameters = decl.typeParams.map((param) => param.name.name);
  const names = new Set(parameters);
  if (
    ctx.unsafeSchemaBinding ||
    ctx.declaredTypeNames.has("Schema") ||
    ctx.bindings.has("Schema")
  ) {
    throw new FunkScriptError(
      "Generic data schemas require 'Schema' to refer to Effect Schema; rename the conflicting declaration or import.",
      decl.span,
    );
  }
  if (!genericSchemaParametersAreSupported(decl)) {
    throw new FunkScriptError(
      "Generic data schemas require distinct, unconstrained type parameters that do not shadow built-in schema names.",
      decl.span,
    );
  }

  const visitFactory = (name: string, active: Set<string>): boolean => {
    if (active.has(name)) return false;
    const target = ctx.genericSchemaDeclarations.get(name);
    if (
      !target ||
      (target.body.kind !== "RecordSchema" &&
        target.body.kind !== "StructuralUnionSchema")
    )
      return true;
    const next = new Set(active).add(name);
    const params = new Set(target.typeParams?.map((param) => param.name.name));
    const visitType = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode")
        return visitType(type.typeNode);
      if (type.kind === "ArrayTypeNode") return visitType(type.elementType);
      if (type.kind === "UnionTypeNode") return type.types.every(visitType);
      if (type.kind === "RecordTypeNode")
        return type.fields.every((field) => visitType(field.typeAnnotation));
      if (type.kind !== "TypeReferenceNode") return true;
      return (
        (params.has(type.name.name) ||
          !ctx.genericSchemaDeclarations.has(type.name.name) ||
          visitFactory(type.name.name, next)) &&
        (type.typeArgs?.every(visitType) ?? true)
      );
    };
    if (target.body.kind === "RecordSchema") {
      return target.body.fields.every((field) =>
        visitType(field.typeAnnotation),
      );
    }
    return target.body.members.every(visitType);
  };
  if (!visitFactory(decl.id.name, new Set())) {
    throw new FunkScriptError(
      `Generic data schema '${decl.id.name}' cannot use recursive generic schema factories.`,
      decl.span,
    );
  }
  const supportsArgument = (type: TypeNode): boolean => {
    if (type.kind === "ParenthesizedTypeNode")
      return supportsArgument(type.typeNode);
    if (type.kind !== "TypeReferenceNode") return false;
    const name = type.name.name;
    if (names.has(name)) return !type.typeArgs?.length;
    if (["String", "Number", "Boolean"].includes(name))
      return !type.typeArgs?.length && !ctx.declaredTypeNames.has(name);
    if (name === "Array" || name === "Option")
      return type.typeArgs?.length === 1 && supportsArgument(type.typeArgs[0]);
    const arity =
      ctx.genericDataSchemas.get(name) ??
      ctx.options.importedGenericDataSchemas?.get(name);
    if (arity !== undefined)
      return (
        type.typeArgs?.length === arity && type.typeArgs.every(supportsArgument)
      );
    return (
      !type.typeArgs?.length &&
      ((ctx.runtimeSchemaNames.has(name) &&
        !ctx.genericDataSchemas.has(name)) ||
        ctx.options.importedDataSchemas?.has(name) === true)
    );
  };
  const supports = (type: TypeNode): boolean => {
    if (type.kind === "ParenthesizedTypeNode") return supports(type.typeNode);
    if (type.kind === "LiteralTypeNode") return true;
    if (type.kind === "ArrayTypeNode") return supports(type.elementType);
    if (type.kind === "UnionTypeNode") return type.types.every(supports);
    if (type.kind === "RecordTypeNode")
      return type.fields.every(
        (field) =>
          field.name.name !== "__proto__" && supports(field.typeAnnotation),
      );
    if (type.kind !== "TypeReferenceNode") return false;
    const name = type.name.name;
    if (names.has(name)) return !type.typeArgs?.length;
    if (["String", "Number", "Boolean"].includes(name))
      return !type.typeArgs?.length && !ctx.declaredTypeNames.has(name);
    if (name === "Array" || name === "Option" || name === "JSNullish")
      return type.typeArgs?.length === 1 && supports(type.typeArgs[0]);
    const arity =
      ctx.genericDataSchemas.get(name) ??
      ctx.options.importedGenericDataSchemas?.get(name);
    if (arity !== undefined)
      return (
        type.typeArgs?.length === arity && type.typeArgs.every(supportsArgument)
      );
    return (
      !type.typeArgs?.length &&
      ((ctx.runtimeSchemaNames.has(name) &&
        !ctx.genericDataSchemas.has(name)) ||
        ctx.options.importedDataSchemas?.has(name) === true)
    );
  };
  if (decl.body.kind === "RecordSchema") {
    for (const field of decl.body.fields) {
      if (field.name.name === "__proto__" || !supports(field.typeAnnotation)) {
        throw new FunkScriptError(
          `Generic data schema '${decl.id.name}' currently supports required, optional, or defaulted fields with primitive, local data-schema, type-parameter, array, union, verified generic application, or nested record types. Field '${field.name.name}' needs an explicit non-generic schema or contract.`,
          field.span,
        );
      }
    }
  } else if (decl.body.kind === "StructuralUnionSchema") {
    for (const member of decl.body.members) {
      if (!supports(member)) {
        throw new FunkScriptError(
          `Generic data schema '${decl.id.name}' currently supports primitive, local data-schema, type-parameter, array, union, verified generic application, or nested required-record types in union members. Member '${ctx.emitTypeNode(member)}' needs an explicit non-generic schema or contract.`,
          member.span,
        );
      }
    }
  }
  ctx.addEffectImport("Schema");
  ctx.addEffectImport("SchemaAST as $funkscriptSchemaAST");
  const body = decl.body;
  return ctx.withSchemaParameters(names, () => {
    const { typeParams, values, checks } = emitGenericSchemaRuntimeParameters(
      decl.id.name,
      parameters,
    );

    if (body.kind === "TypeSignatureSchema") {
      const codec = emitSchemaTypeField(ctx, body.signature, {
        resolvedArguments: true,
      });
      return `${exp}const ${decl.id.name} = ${typeParams}(${values}) => {\n${checks}\n  return ${codec};\n};\n${exp}type ${decl.id.name}<${parameters.join(", ")}> = ${ctx.emitTypeNode(body.signature)};`;
    }
    if (body.kind === "RecordSchema") {
      const fields = body.fields
        .map((field) => {
          const optionInner =
            !field.optional && !field.defaultValue
              ? extractOptionInnerType(field.typeAnnotation)
              : undefined;
          if (optionInner) {
            const innerSchema = emitSchemaTypeField(ctx, optionInner);
            return `  ${emitPropertyKey(field.name.name)}: Schema.OptionFromOptionalNullOr(${innerSchema}, { onNoneEncoding: "omit" })`;
          }
          const schema = emitRecordFieldSchema(ctx, field);
          if (!field.defaultValue)
            return `  ${emitPropertyKey(field.name.name)}: ${schema}`;
          ctx.addEffectImport("Effect");
          return `  ${emitPropertyKey(field.name.name)}: ${schema}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${ctx.emitExpression(field.defaultValue)})))`;
        })
        .join(",\n");
      const dataType = `{ ${body.fields
        .map((field) => {
          const type = ctx.emitTypeNode(field.typeAnnotation);
          return `readonly ${emitPropertyKey(field.name.name)}${field.optional ? "?" : ""}: ${type}`;
        })
        .join("; ")} }`;
      return `${exp}const ${decl.id.name} = ${typeParams}(${values}) => {\n${checks}\n  return Schema.Struct({\n${fields}\n  });\n};\n${exp}type ${decl.id.name}<${parameters.join(", ")}> = ${dataType};`;
    } else {
      const members = body.members
        .map((member) => emitSchemaTypeField(ctx, member))
        .join(", ");
      const dataType = body.members
        .map((member) => ctx.emitTypeNode(member))
        .join(" | ");
      return `${exp}const ${decl.id.name} = ${typeParams}(${values}) => {\n${checks}\n  return Schema.Union([${members}]);\n};\n${exp}type ${decl.id.name}<${parameters.join(", ")}> = ${dataType};`;
    }
  });
}
