import type {
  RecordSchema,
  SchemaDeclaration,
  SchemaExpression,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import {
  RECORD_CONTRACT_BRAND,
  recordContractType,
} from "../semantic/record-contracts.js";
import { FunkScriptError } from "../errors.js";
import { emitPropertyKey } from "./types.js";
import { isEmitterSchemaNameShadowed } from "../semantic/schema-type-names.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import {
  emitCheckedRecordDecoder,
  emitRecordFieldSchema,
} from "./schema-fields.js";
import {
  emitSchemaPipeline,
  isMapFieldsStage,
  extractBrandNames,
  extractOptionInnerType,
  flattenPipelineStages,
} from "./schema-utils.js";
import { emitSchemaTypeField } from "./schema-type-field.js";
import {
  emitGenericDataSchema,
  emitGenericSchemaRuntimeParameters,
  emitTaggedUnionSchemaVariants,
} from "./schema-generics.js";

export type { SchemaEmitterContext } from "./schema-context.js";
export { emitSchemaTypeField } from "./schema-type-field.js";

function emitRecordSchemaStruct(
  ctx: SchemaEmitterContext,
  record: RecordSchema,
): string {
  ctx.addEffectImport("Schema");
  if (record.fields.length === 0) return "Schema.Struct({})";
  const schemaFields = record.fields
    .map((f) => {
      const fieldKey =
        emitPropertyKey(f.name.name) === f.name.name
          ? ctx.emitBindingTarget(f.name)
          : emitPropertyKey(f.name.name);
      const optionInner =
        !f.optional && !f.defaultValue
          ? extractOptionInnerType(f.typeAnnotation)
          : undefined;
      if (optionInner) {
        const innerSchema = emitSchemaTypeField(ctx, optionInner);
        return `  ${fieldKey}: Schema.OptionFromOptionalNullOr(${innerSchema}, { onNoneEncoding: "omit" })`;
      }
      const schema = emitRecordFieldSchema(ctx, f);
      if (!f.defaultValue) return `  ${fieldKey}: ${schema}`;
      ctx.addEffectImport("Effect");
      return `  ${fieldKey}: ${schema}.pipe(Schema.withDecodingDefaultType(Effect.sync(() => ${ctx.emitExpression(f.defaultValue)})))`;
    })
    .join(",\n");
  return `Schema.Struct({\n${schemaFields}\n})`;
}

export function emitSchemaExpression(
  ctx: SchemaEmitterContext,
  expr: SchemaExpression,
): string {
  ctx.addEffectImport("Schema");
  if (expr.body.kind === "RecordSchema") {
    return emitRecordSchemaStruct(ctx, expr.body);
  }
  return emitSchemaTypeField(ctx, expr.body);
}

export function emitSchemaDeclaration(
  ctx: SchemaEmitterContext,
  decl: SchemaDeclaration,
  isExport: boolean,
): string {
  const name = decl.id.name;
  const exp = isExport ? "export " : "";

  const errors = ctx.declaredErrorUnions.get(name);
  if (errors) {
    ctx.addEffectImport("Schema");
    const codecs = errors.map(
      (error) => `Schema.suspend(() => ${error.id.name}$Class)`,
    );
    return `${exp}const ${name} = Schema.Union([${codecs.join(", ")}]);\n${exp}type ${name} = typeof ${name}.Type;`;
  }

  if (
    decl.typeParams?.length &&
    decl.body.kind !== "TypeSignatureSchema" &&
    decl.body.kind !== "TaggedUnionSchema" &&
    decl.body.kind !== "RecordSchema" &&
    decl.body.kind !== "StructuralUnionSchema"
  ) {
    throw new FunkScriptError(
      "Generic runtime schemas are not supported yet; use a TypeScript type alias",
      decl.span,
    );
  }

  switch (decl.body.kind) {
    case "RecordSchema": {
      if (ctx.recordContracts.has(name)) {
        const brand = `${RECORD_CONTRACT_BRAND}$${name}`;
        const typeParamsStr = ctx.emitTypeParameters(decl.typeParams);
        const contract = `declare const ${brand}: unique symbol;\n${exp}type ${name}${typeParamsStr} = ${ctx.emitTypeNode(recordContractType(decl.body))} & { readonly [${brand}]?: never };`;
        return contract + emitCheckedRecordDecoder(ctx, decl, exp);
      }
      if (decl.typeParams?.length) return emitGenericDataSchema(ctx, decl, exp);
      return `${exp}const ${ctx.emitBindingTarget(decl.id)} = ${emitRecordSchemaStruct(ctx, decl.body)};\n${exp}type ${name} = typeof ${name}.Type;`;
    }
    case "TaggedUnionSchema": {
      ctx.addEffectImport("Data");
      const typeParams = ctx.emitTypeParameters(decl.typeParams);
      const hasTypeParams = Boolean(
        decl.typeParams && decl.typeParams.length > 0,
      );
      const anyArgs = hasTypeParams
        ? `<${decl.typeParams!.map(() => "any").join(", ")}>`
        : "";
      const neverArgs = hasTypeParams
        ? `<${decl.typeParams!.map(() => "never").join(", ")}>`
        : "";
      const typeArgs = hasTypeParams
        ? `<${decl.typeParams!.map((tp) => tp.name.name).join(", ")}>`
        : "";

      const collectTypeParamNames = (type: TypeNode): Set<string> => {
        const names = new Set<string>();
        const walk = (t: TypeNode | undefined): void => {
          if (!t) return;
          if (t.kind === "TypeReferenceNode") {
            names.add(t.name.name);
            if (t.typeArgs) t.typeArgs.forEach(walk);
          } else if (t.kind === "FunctionTypeNode") {
            t.params.forEach((p) => walk(p.typeAnnotation));
            walk(t.returnType);
          } else if (t.kind === "EffectTypeNode") {
            walk(t.success);
            walk(t.error);
            walk(t.requirements);
          } else if (t.kind === "RecordTypeNode") {
            t.fields.forEach((f) => walk(f.typeAnnotation));
          } else if (t.kind === "IntersectionTypeNode") {
            t.types.forEach(walk);
          }
        };
        walk(type);
        return names;
      };

      const typeVariants = decl.body.variants
        .map((v) => {
          if (v.fields.length === 0) {
            return `  ${v.name.name}: {}`;
          }
          const fields = v.fields
            .map(
              (f) =>
                `readonly ${f.name.name}: ${ctx.emitTypeNode(f.typeAnnotation)}`,
            )
            .join("; ");
          return `  ${v.name.name}: { ${fields} }`;
        })
        .join(";\n");

      const constructors = decl.body.variants
        .map((v) => {
          if (v.fields.length === 0) {
            const unionType = hasTypeParams ? `${name}${neverArgs}` : name;
            const retType = `${unionType} & { readonly _tag: ${JSON.stringify(v.name.name)} }`;
            return `${exp}const ${v.name.name}: ${retType} = $${name}.${v.name.name}();`;
          }
          const usedParams = new Set<string>();
          for (const f of v.fields) {
            for (const pName of collectTypeParamNames(f.typeAnnotation)) {
              usedParams.add(pName);
            }
          }
          let constrTypeParams = "";
          if (hasTypeParams) {
            const requiredParams = decl.typeParams!.filter((tp) =>
              usedParams.has(tp.name.name),
            );
            const optionalParams = decl.typeParams!.filter(
              (tp) => !usedParams.has(tp.name.name),
            );
            const typeParameter = (tp: TypeParameter, optional: boolean) => {
              const base = tp.constraint
                ? `${tp.name.name} extends ${ctx.emitTypeNode(tp.constraint)}`
                : tp.name.name;
              return optional ? `${base} = never` : base;
            };
            const paramsList = [
              ...requiredParams.map((tp) => typeParameter(tp, false)),
              ...optionalParams.map((tp) => typeParameter(tp, true)),
            ];
            // A trailing comma disambiguates a single generic parameter from
            // a JSX opening tag in emitted TSX files.
            constrTypeParams = `<${paramsList.join(", ")}${paramsList.length === 1 ? "," : ""}>`;
          }
          const params = v.fields
            .map((f) => `${f.name.name}: ${ctx.emitTypeNode(f.typeAnnotation)}`)
            .join(", ");
          const args = v.fields.map((f) => f.name.name).join(", ");
          const unionType = hasTypeParams ? `${name}${typeArgs}` : name;
          const retType = `${unionType} & { readonly _tag: ${JSON.stringify(v.name.name)} }`;
          return `${exp}const ${v.name.name} = ${constrTypeParams}(${params}): ${retType} => $${name}.${v.name.name}({ ${args} });`;
        })
        .join("\n");

      let runtimeSchema = "";
      if (!hasTypeParams && ctx.runtimeSchemaNames.has(name)) {
        ctx.addEffectImport("Schema");
        const schemaVariants = emitTaggedUnionSchemaVariants(
          ctx,
          decl.body.variants,
          "  ",
        );
        const typeAnnot = ctx.recursiveTaggedUnions.has(name)
          ? `: Schema.Codec<${name}, unknown>`
          : "";
        runtimeSchema = `\n${exp}const ${name}${typeAnnot} = Schema.TaggedUnion({\n${schemaVariants}\n});`;
      } else if (hasTypeParams && ctx.genericDataSchemas.has(name)) {
        ctx.addEffectImport("Schema");
        ctx.addEffectImport("SchemaAST as $funkscriptSchemaAST");
        const parameters = decl.typeParams!.map((param) => param.name.name);
        const parameterSet = new Set(parameters);
        const {
          typeParams: factoryTypeParams,
          values,
          checks,
        } = emitGenericSchemaRuntimeParameters(name, parameters);
        const variants = decl.body.variants;
        const schemaVariants = ctx.withSchemaParameters(parameterSet, () =>
          emitTaggedUnionSchemaVariants(ctx, variants, "    "),
        );
        runtimeSchema = `\n\n${exp}const ${name} = ${factoryTypeParams}(${values}) => {\n${checks}\n  return Schema.TaggedUnion({\n${schemaVariants}\n  });\n};`;
      }

      return `${exp}type ${name}${typeParams} = Data.TaggedEnum<{\n${typeVariants}\n}>;\nconst $${name} = Data.taggedEnum<${name}${anyArgs}>();\n${constructors}${runtimeSchema}`;
    }
    case "StructuralUnionSchema": {
      if (decl.typeParams?.length) return emitGenericDataSchema(ctx, decl, exp);
      ctx.addEffectImport("Schema");
      const members = decl.body.members
        .map((member) =>
          emitSchemaTypeField(ctx, member, {
            deferRuntimeReferences: true,
            resolvedArguments: true,
          }),
        )
        .join(", ");
      return `${exp}const ${name} = Schema.Union([${members}]);\n${exp}type ${name} = typeof ${name}.Type;`;
    }
    case "RefinementSchema": {
      const stages = flattenPipelineStages(decl.body.refinement);
      ctx.addEffectImport("Schema");
      const baseSchema = emitSchemaTypeField(ctx, decl.body.baseType, {
        onUnsupported(type) {
          throw new FunkScriptError(
            `Cannot resolve '${ctx.emitTypeNode(type)}' to a runtime schema. Start the pipeline with a decoder or a schema binding.`,
            type.span,
          );
        },
      });
      const refined = emitSchemaPipeline(ctx, baseSchema, stages);
      const brands = extractBrandNames(stages);
      // A projection changes the base type. Infer its branded output from the schema.
      let typeDef = `typeof ${name}.Type`;
      if (
        brands.length > 0 &&
        decl.body.baseType.kind !== "QualifiedTypeReferenceNode" &&
        !stages.some((stage) => isMapFieldsStage(ctx, stage))
      ) {
        ctx.addEffectImport("Brand");
        const baseTypeName =
          decl.body.baseType.kind === "TypeReferenceNode" &&
          decl.body.baseType.name.name === "Int" &&
          !isEmitterSchemaNameShadowed(ctx, "Int")
            ? "number"
            : ctx.emitTypeNode(decl.body.baseType);

        const brandTypeStr = brands
          .map((b) => `Brand.Brand<${JSON.stringify(b)}>`)
          .join(" & ");
        typeDef = `${baseTypeName} & ${brandTypeStr}`;
      }
      return `${exp}const ${name} = ${refined};\n${exp}type ${name} = ${typeDef};`;
    }
    case "TypeSignatureSchema": {
      if (decl.body.runtimeAlias) {
        if (decl.typeParams?.length)
          return emitGenericDataSchema(ctx, decl, exp);
        const codec = emitSchemaTypeField(ctx, decl.body.signature, {
          deferRuntimeReferences: true,
          resolvedArguments: true,
        });
        return `${exp}const ${name} = ${codec};\n${exp}type ${name} = typeof ${name}.Type;`;
      }
      return `${exp}type ${name}${ctx.emitTypeParameters(decl.typeParams)} = ${ctx.emitTypeNode(decl.body.signature)};`;
    }
    case "ImportedTsSchema": {
      ctx.addEffectImport("Schema");
      const resolved = ctx.options.importedSchemas?.get(decl.id.name);
      // Type inference probes run before TypeScript schema derivation.
      if (
        !resolved &&
        (ctx.options.importedSchemas || !ctx.options.allowAmbiguousPipeline)
      )
        throw new FunkScriptError(
          `Cannot resolve fromTs schema '${name}' to a runtime decoder.`,
          decl.span,
        );
      // Even if a probe is evaluated accidentally it cannot accept arbitrary input.
      const schemaExpr =
        resolved ??
        `(Schema.Never as unknown as Schema.Codec<${ctx.emitTypeNode(decl.body.typeNode)}>)`;
      ctx.needsCallableSchema = true;
      return `${exp}const ${name} = $funkscriptCallableSchema(${schemaExpr});\n${exp}type ${name} = typeof ${name}.Type;`;
    }
    case "ExpressionSchema": {
      ctx.addEffectImport("Schema");
      const raw = ctx.emitExpression(decl.body.expression);
      const expr =
        decl.body.expression.kind === "CallExpression" ||
        decl.body.expression.kind === "PipelineExpression"
          ? raw
          : `(${raw})`;
      return `${exp}const ${name} = ${expr} satisfies Schema.Top;\n${exp}type ${name} = typeof ${name}.Type;`;
    }
  }
}
