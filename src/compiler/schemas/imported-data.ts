import type { Program, SchemaDeclaration, TypeNode } from "../../ast/types.js";
import {
  builtinContainerArity,
  collectProgramShadowedSchemaNames,
  isGenericSchemaPrimitive,
  schemaNameShadowing,
} from "./schema-type-names.js";
import { runtimeSchemaBinding, type SchemaModules } from "./schema-modules.js";

export const isIdentityRecord = (
  program: Program,
  declaration: SchemaDeclaration,
): boolean => {
  if (
    declaration.body.kind !== "RecordSchema" ||
    declaration.typeParams?.length
  )
    return false;
  const shadowed = collectProgramShadowedSchemaNames(program.body);
  const isShadowed = schemaNameShadowing(shadowed);
  const identity = (type: TypeNode): boolean => {
    if (type.kind === "LiteralTypeNode") return true;
    if (type.kind === "UnionTypeNode") return type.types.every(identity);
    if (type.kind === "ParenthesizedTypeNode") return identity(type.typeNode);
    return (
      type.kind === "TypeReferenceNode" &&
      !type.typeArgs?.length &&
      isGenericSchemaPrimitive(type.name.name, isShadowed)
    );
  };
  return declaration.body.fields.every(
    (field) => !field.defaultValue && identity(field.typeAnnotation),
  );
};

export function createDataResolver({ targetOf, schemaExport }: SchemaModules) {
  // Concrete codecs are verified independently of the stricter identity-codec
  // check used for callback adapters: optional fields can transform safely here.
  const dataDeclaration = (
    program: Program,
    file: string,
    decl: SchemaDeclaration,
    seen: Set<string>,
  ): boolean => {
    if (decl.body.kind === "TypeSignatureSchema" && decl.body.runtimeAlias)
      return !decl.typeParams?.length;
    if (
      (decl.body.kind !== "RecordSchema" &&
        decl.body.kind !== "StructuralUnionSchema" &&
        decl.body.kind !== "RefinementSchema") ||
      decl.typeParams?.length
    )
      return false;
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    const shadowed = collectProgramShadowedSchemaNames(program.body);
    const isShadowed = schemaNameShadowing(shadowed);
    if (
      shadowed.has("Schema") ||
      declarations.some(
        (item) =>
          item.kind === "BindingDeclaration" &&
          "name" in item.id &&
          item.id.name === "Schema",
      )
    )
      return false;
    const supports = (type: TypeNode): boolean => {
      if (type.kind === "ParenthesizedTypeNode") return supports(type.typeNode);
      if (type.kind === "LiteralTypeNode") return true;
      if (type.kind === "ArrayTypeNode") return supports(type.elementType);
      if (type.kind === "UnionTypeNode") return type.types.every(supports);
      if (type.kind === "RecordTypeNode")
        return type.fields.every(
          (field) =>
            field.name.name !== "__proto__" &&
            !field.defaultValue &&
            supports(field.typeAnnotation),
        );
      if (type.kind !== "TypeReferenceNode") return false;
      const name = type.name.name;
      if (isGenericSchemaPrimitive(name, isShadowed))
        return !type.typeArgs?.length;
      const containerArity = builtinContainerArity(name, isShadowed);
      if (
        (name === "Array" || name === "Option") &&
        containerArity === 1 &&
        type.typeArgs?.length === 1
      )
        return supports(type.typeArgs[0]);
      if (
        name === "Record" &&
        containerArity === 2 &&
        type.typeArgs?.length === 2
      )
        return supports(type.typeArgs[0]) && supports(type.typeArgs[1]);
      return (
        !type.typeArgs?.length &&
        resolveDataLocal(program, file, name, seen, decl)
      );
    };
    if (decl.body.kind === "RefinementSchema")
      return supports(decl.body.baseType);
    if (decl.body.kind === "RecordSchema") {
      return decl.body.fields.every(
        (field) =>
          field.name.name !== "__proto__" &&
          !field.defaultValue &&
          supports(field.typeAnnotation),
      );
    }
    return decl.body.members.every(supports);
  };
  const resolveDataLocal = (
    program: Program,
    file: string,
    name: string,
    seen: Set<string>,
    eagerOwner?: SchemaDeclaration,
  ): boolean => {
    const declarations = program.body.map((item) =>
      item.kind === "ExportDeclaration" ? item.declaration : item,
    );
    const binding = runtimeSchemaBinding(program, name);
    if (!binding) return false;
    if ("local" in binding) {
      const { local } = binding;
      // Concrete records are initialized eagerly, so forward local references
      // would hit the JavaScript temporal dead zone.
      if (
        eagerOwner &&
        declarations.indexOf(local) >= declarations.indexOf(eagerOwner)
      )
        return false;
      const key = `${file}\0data-local\0${name}`;
      if (seen.has(key)) return false;
      return dataDeclaration(program, file, local, new Set(seen).add(key));
    }
    const target = targetOf(binding.item, file);
    return (
      target !== undefined &&
      resolveDataExport(target, binding.spec.imported.name, seen)
    );
  };

  function resolveDataExport(
    file: string,
    name: string,
    seen = new Set<string>(),
  ): boolean {
    const resolved = schemaExport(file, name, "data", seen);
    return (
      !!resolved &&
      dataDeclaration(
        resolved.program,
        resolved.file,
        resolved.declaration,
        resolved.seen,
      )
    );
  }
  return { resolveDataLocal, resolveDataExport };
}
