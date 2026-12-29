import type {
  Program,
  SchemaDeclaration,
  TypeNode,
  TypeReferenceNode,
} from "../../ast/types.js";
import { genericSchemaParametersAreSupported } from "./generic-parameters.js";
import {
  builtinContainerArity,
  collectProgramShadowedSchemaNames,
  isGenericSchemaPrimitive,
  schemaNameShadowing,
} from "./schema-type-names.js";
import { runtimeSchemaBinding, type SchemaModules } from "./schema-modules.js";
import type { createDataResolver } from "./imported-data.js";

export function genericExportResolver(
  { targetOf, schemaExport }: SchemaModules,
  resolveDataLocal: ReturnType<typeof createDataResolver>["resolveDataLocal"],
) {
  // Follow only verifiable generic factories and reject cycles and ambiguous exports.
  const genericArity = (
    program: Program,
    file: string,
    decl: SchemaDeclaration,
    seen: Set<string>,
  ): number | undefined => {
    if (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias)
      return decl.typeParams?.length;
    if (
      (decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "StructuralUnionSchema" &&
        decl.body.kind !== "TaggedUnionSchema") ||
      !decl.typeParams?.length
    )
      return undefined;
    const names = new Set(decl.typeParams.map((p) => p.name.name));
    if (!genericSchemaParametersAreSupported(decl)) return undefined;
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    if (
      declarations.some(
        (item) =>
          (item.kind === "SchemaDeclaration" && item.id.name === "Schema") ||
          (item.kind === "BindingDeclaration" &&
            "name" in item.id &&
            item.id.name === "Schema") ||
          (item.kind === "ImportDeclaration" &&
            (item.specifiers.some((spec) => spec.local.name === "Schema") ||
              item.defaultBinding?.name === "Schema" ||
              item.namespaceBinding?.name === "Schema")),
      )
    )
      return undefined;
    const shadowed = collectProgramShadowedSchemaNames(program.body);
    const isShadowed = schemaNameShadowing(shadowed);
    const factoryArity = (name: string): number | undefined => {
      const binding = runtimeSchemaBinding(program, name);
      if (!binding) return undefined;
      if ("local" in binding) {
        const { local } = binding;
        const key = `${file}\0local\0${name}`;
        if (seen.has(key)) return undefined;
        return genericArity(program, file, local, new Set(seen).add(key));
      }
      const target = targetOf(binding.item, file);
      return target
        ? resolveGenericExport(target, binding.spec.imported.name, seen)
        : undefined;
    };
    const supportsReference = (
      type: TypeReferenceNode,
      supportsNested: (type: TypeNode) => boolean,
    ): boolean => {
      const name = type.name.name;
      if (names.has(name)) return !type.typeArgs?.length;
      if (isGenericSchemaPrimitive(name, isShadowed))
        return !type.typeArgs?.length;
      const containerArity = builtinContainerArity(name, isShadowed);
      if (
        (name === "Array" || name === "Option") &&
        containerArity === 1 &&
        type.typeArgs?.length === 1
      )
        return supportsNested(type.typeArgs[0]);
      if (!type.typeArgs?.length)
        return resolveDataLocal(program, file, name, seen);
      const arity = factoryArity(name);
      return (
        arity !== undefined &&
        type.typeArgs.length === arity &&
        type.typeArgs.every(supportsArgument)
      );
    };
    const supportsArgument = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode")
        return supportsArgument(type.typeNode);
      return (
        type.kind === "TypeReferenceNode" &&
        supportsReference(type, supportsArgument)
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
            field.name.name !== "__proto__" &&
            !field.optional &&
            supports(field.typeAnnotation),
        );
      return (
        type.kind === "TypeReferenceNode" && supportsReference(type, supports)
      );
    };
    if (decl.body.kind === "RecordSchema") {
      return decl.body.fields.every(
        (field) =>
          field.name.name !== "__proto__" && supports(field.typeAnnotation),
      )
        ? decl.typeParams.length
        : undefined;
    }
    if (decl.body.kind === "TaggedUnionSchema") {
      return decl.body.variants.every((variant) =>
        variant.fields.every(
          (field) =>
            field.name.name !== "__proto__" && supports(field.typeAnnotation),
        ),
      )
        ? decl.typeParams.length
        : undefined;
    }
    return decl.body.members.every(supports)
      ? decl.typeParams.length
      : undefined;
  };

  function resolveGenericExport(
    file: string,
    name: string,
    seen = new Set<string>(),
  ): number | undefined {
    const resolved = schemaExport(file, name, "value", seen);
    return (
      resolved &&
      genericArity(
        resolved.program,
        resolved.file,
        resolved.declaration,
        resolved.seen,
      )
    );
  }
  return resolveGenericExport;
}
