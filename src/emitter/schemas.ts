import type {
  SchemaDeclaration,
  TopLevelDeclaration,
  TypeNode,
  TypeParameter,
} from "../ast/types.js";
import {
  RECORD_CONTRACT_BRAND,
  recordContractType,
} from "../compiler/record-contracts.js";
import { FunkScriptError } from "../errors.js";
import { PRIMITIVE_TYPES, emitPropertyKey } from "./types.js";
import type { SchemaEmitterContext } from "./schema-context.js";
import {
  emitCheckedRecordDecoder,
  emitRecordFieldSchema,
} from "./schema-fields.js";
import {
  emitRefinementStage,
  emitUnknownSchemaCast,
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
    return `${exp}const ${name} = Schema.Union([${codecs.join(", ")}]);\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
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
      ctx.addEffectImport("Schema");
      const schemaFields = decl.body.fields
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
      return `${exp}const ${ctx.emitBindingTarget(decl.id)} = Schema.Struct({\n${schemaFields}\n});\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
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
      if (!hasTypeParams && !ctx.recursiveTaggedUnions.has(name)) {
        ctx.addEffectImport("Schema");
        const schemaVariants = emitTaggedUnionSchemaVariants(
          ctx,
          decl.body.variants,
          "  ",
        );
        runtimeSchema = `\n${exp}const ${name} = Schema.TaggedUnion({\n${schemaVariants}\n});\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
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
        .map((member) => emitSchemaTypeField(ctx, member))
        .join(", ");
      return `${exp}const ${name} = Schema.Union([${members}]);\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
    }
    case "RefinementSchema": {
      const stages = flattenPipelineStages(decl.body.refinement);
      const brands = extractBrandNames(stages);

      if (brands.length > 0) {
        ctx.addEffectImport("Schema");
        ctx.addEffectImport("Brand");
        const baseSchema = emitSchemaTypeField(ctx, decl.body.baseType);
        const emittedStages = stages.map((s) => emitRefinementStage(ctx, s));

        const baseTypeName =
          decl.body.baseType.kind === "TypeReferenceNode" &&
          decl.body.baseType.name.name === "Int"
            ? "number"
            : ctx.emitTypeNode(decl.body.baseType);

        const brandTypeStr = brands
          .map((b) => `Brand.Brand<${JSON.stringify(b)}>`)
          .join(" & ");
        const typeDef = `${baseTypeName} & ${brandTypeStr}`;

        return `${exp}const ${name} = ${baseSchema}.pipe(${emittedStages.join(", ")});\n${exp}type ${name} = ${typeDef};\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
      }

      ctx.addEffectImport("Schema");
      const baseSchema = emitSchemaTypeField(ctx, decl.body.baseType);
      const refinementStages = flattenPipelineStages(decl.body.refinement).map(
        (stage) => emitRefinementStage(ctx, stage),
      );
      return `${exp}const ${name} = ${baseSchema}.pipe(${refinementStages.join(", ")});\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
    }
    case "TypeSignatureSchema": {
      return `${exp}type ${name}${ctx.emitTypeParameters(decl.typeParams)} = ${ctx.emitTypeNode(decl.body.signature)};`;
    }
    case "TsDerivedSchema": {
      ctx.addEffectImport("Schema");
      let schemaExpr: string;
      const targetType = decl.body.targetType;
      if (
        targetType.kind === "TypeReferenceNode" &&
        ctx.options.importedSchemas?.has(decl.id.name)
      ) {
        schemaExpr = ctx.options.importedSchemas.get(decl.id.name)!;
      } else if (
        targetType.kind === "TypeReferenceNode" &&
        ctx.recordContracts.has(targetType.name.name)
      ) {
        schemaExpr = emitSchemaTypeField(ctx, targetType);
      } else if (
        targetType.kind === "TypeReferenceNode" &&
        !PRIMITIVE_TYPES[targetType.name.name] &&
        targetType.name.name !== "Duration" &&
        targetType.name.name !== "UUID" &&
        !ctx.declaredTypeNames.has(targetType.name.name) &&
        targetType.name.name !== "Option" &&
        targetType.name.name !== "Array" &&
        targetType.name.name !== "Record"
      ) {
        schemaExpr =
          ctx.options.importedSchemas?.get(decl.id.name) ??
          emitUnknownSchemaCast(ctx, targetType);
      } else {
        schemaExpr =
          ctx.options.importedSchemas?.get(decl.id.name) ??
          emitSchemaTypeField(ctx, targetType);
      }
      return `${exp}const ${name} = ${schemaExpr};\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
    }
    case "ImportedTsSchema": {
      ctx.addEffectImport("Schema");
      const schemaExpr =
        ctx.options.importedSchemas?.get(decl.id.name) ??
        emitUnknownSchemaCast(ctx, decl.body.typeNode);
      if (decl.body.adapterName) {
        ctx.needsCallableSchema = true;
        return `${exp}const ${name} = $funkscriptCallableSchema(${schemaExpr});\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => ${name}(input);`;
      }
      return `${exp}const ${name} = ${schemaExpr};\n${exp}type ${name} = typeof ${name}.Type;\n${exp}const ${name}FromUnknown = (input: unknown): ${name} => Schema.decodeUnknownSync(${name})(input);`;
    }
  }
}

export function findRecursiveTaggedUnions(
  items: readonly TopLevelDeclaration[],
): Set<string> {
  const recursive = new Set<string>();
  const taggedUnionDependencies = new Map<string, Set<string>>();
  for (const item of items) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind !== "SchemaDeclaration" ||
      decl.body.kind !== "TaggedUnionSchema"
    )
      continue;
    const dependencies = new Set<string>();
    for (const variant of decl.body.variants)
      for (const field of variant.fields)
        collectTypeReferenceNames(field.typeAnnotation, dependencies);
    taggedUnionDependencies.set(decl.id.name, dependencies);
  }
  const taggedUnionVisitState = new Map<string, "visiting" | "done">();
  const taggedUnionStack: string[] = [];
  const visitTaggedUnion = (name: string): void => {
    const state = taggedUnionVisitState.get(name);
    if (state === "done") return;
    if (state === "visiting") {
      const start = taggedUnionStack.indexOf(name);
      if (start !== -1)
        for (const cycleName of taggedUnionStack.slice(start))
          recursive.add(cycleName);
      return;
    }
    taggedUnionVisitState.set(name, "visiting");
    taggedUnionStack.push(name);
    for (const dependency of taggedUnionDependencies.get(name) ?? [])
      if (taggedUnionDependencies.has(dependency)) visitTaggedUnion(dependency);
    taggedUnionStack.pop();
    taggedUnionVisitState.set(name, "done");
  };
  for (const name of taggedUnionDependencies.keys()) visitTaggedUnion(name);
  return recursive;
}

function collectTypeReferenceNames(
  type: TypeNode | undefined,
  names: Set<string>,
): void {
  if (!type) return;
  switch (type.kind) {
    case "TypeReferenceNode":
      names.add(type.name.name);
      for (const arg of type.typeArgs ?? [])
        collectTypeReferenceNames(arg, names);
      break;
    case "ArrayTypeNode":
      collectTypeReferenceNames(type.elementType, names);
      break;
    case "UnionTypeNode":
    case "IntersectionTypeNode":
      for (const member of type.types) collectTypeReferenceNames(member, names);
      break;
    case "RecordTypeNode":
      for (const field of type.fields)
        collectTypeReferenceNames(field.typeAnnotation, names);
      break;
    case "ParenthesizedTypeNode":
      collectTypeReferenceNames(type.typeNode, names);
      break;
    case "FunctionTypeNode":
      for (const param of type.params)
        collectTypeReferenceNames(param.typeAnnotation, names);
      collectTypeReferenceNames(type.returnType, names);
      break;
    case "EffectTypeNode":
      collectTypeReferenceNames(type.success, names);
      collectTypeReferenceNames(type.error, names);
      collectTypeReferenceNames(type.requirements, names);
      break;
  }
}
