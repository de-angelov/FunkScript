import type { Program, SchemaDeclaration, TypeNode } from "../../ast/types.js";
import { isEffectSchemaValue, isRecordContract } from "../record-contracts.js";
import { genericSchemaParametersAreSupported } from "./generic-parameters.js";
import { findRecursiveTaggedUnions } from "../../emitter/schemas.js";

/** A number is the arity of a schema factory. */
export type SchemaKind = "runtime" | "static" | "error" | number;
const primitives = new Set([
  "String",
  "Number",
  "Boolean",
  "Int",
  "UUID",
  "Duration",
  "Unknown",
  "Never",
  "Void",
]);

function ungroup(type: TypeNode): TypeNode {
  while (type.kind === "ParenthesizedTypeNode") type = type.typeNode;
  return type;
}

/** Resolve references after collecting declarations, without changing the parser's source tree. */
export function resolveSchemaUnions(
  program: Program,
  imports: ReadonlyMap<string, SchemaKind> = new Map(),
) {
  const declarations = new Map<string, SchemaDeclaration>();
  const errors = new Set<string>();
  const kinds = new Map(imports);
  const known = new Set(imports.keys());
  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "ImportDeclaration") {
      for (const spec of decl.specifiers) {
        // An Effect companion import leaves the built-in type decoder in scope.
        if (decl.isTypeOnly || spec.isTypeOnly)
          kinds.set(spec.local.name, "static");
        else if (
          spec.local.name === spec.imported.name &&
          decl.source.parts.length === 1 &&
          decl.source.parts[0].kind === "StringRawPart" &&
          decl.source.parts[0].value === "effect"
        )
          continue;
        known.add(spec.local.name);
      }
    }
    if (decl.kind === "ErrorDeclaration") {
      known.add(decl.id.name);
      if (!decl.typeParams?.length) {
        errors.add(decl.id.name);
        kinds.set(decl.id.name, "error");
      }
    }
    if (decl.kind === "SchemaDeclaration") {
      declarations.set(decl.id.name, decl);
      known.add(decl.id.name);
    }
  }
  const recursive = findRecursiveTaggedUnions(program.body);
  const resolved = new Map<string, SchemaDeclaration>();
  const visiting = new Set<string>();
  // Retain the emitter's diagnostics for unresolved fields and recursive factories.
  const invalidStructural = new Set<string>();
  const resolve = (name: string): SchemaKind | undefined => {
    if (kinds.has(name)) return kinds.get(name);
    const decl = declarations.get(name);
    if (!decl)
      return primitives.has(name) && !known.has(name) ? "runtime" : undefined;
    if (visiting.has(name)) {
      const path = [...visiting];
      for (const member of path.slice(path.indexOf(name)))
        if (declarations.get(member)?.typeParams?.length)
          invalidStructural.add(member);
      return "static";
    }
    visiting.add(name);
    const params = new Set(decl.typeParams?.map((p) => p.name.name));
    const supported = (type: TypeNode): boolean => {
      switch (type.kind) {
        case "LiteralTypeNode":
          return true;
        case "ParenthesizedTypeNode":
          return supported(type.typeNode);
        case "ArrayTypeNode":
          return supported(type.elementType);
        case "UnionTypeNode":
          return type.types.every(supported);
        case "RecordTypeNode":
          return type.fields.every((f) => supported(f.typeAnnotation));
        case "QualifiedTypeReferenceNode":
          return !params.size && isEffectSchemaValue(type);
        case "TypeReferenceNode": {
          const key = type.name.name;
          const args = type.typeArgs ?? [];
          if (params.has(key)) return !args.length;
          // Generic union factories accept a narrower set of type arguments.
          if (
            params.size &&
            !known.has(key) &&
            (key === "Record" ||
              (primitives.has(key) &&
                !["String", "Number", "Boolean"].includes(key)))
          )
            return false;
          if (
            !known.has(key) &&
            ["Array", "Option", "JSNullish", "Record"].includes(key)
          )
            return (
              args.length === (key === "Record" ? 2 : 1) &&
              args.every(supported)
            );
          const kind = resolve(key);
          if (kind === undefined) invalidStructural.add(name);
          if (typeof kind === "number")
            return args.length === kind && args.every(supported);
          return (
            !args.length &&
            (kind === "runtime" || (kind === "error" && !params.size))
          );
        }
        default:
          return false;
      }
    };
    const { body } = decl;
    let kind: SchemaKind = params.size || "runtime";
    if (
      recursive.has(name) ||
      (params.size && !genericSchemaParametersAreSupported(decl))
    )
      kind = "static";
    let members: TypeNode[] | undefined;
    if (body.kind === "StructuralUnionSchema")
      members = body.members.map(ungroup);
    if (body.kind === "TypeSignatureSchema") {
      const signature = ungroup(body.signature);
      if (signature.kind === "UnionTypeNode")
        members = signature.types.map(ungroup);
    }
    if (
      body.kind === "TaggedUnionSchema" &&
      body.variants.length > 1 &&
      body.variants.every(
        (v) =>
          !v.fields.length &&
          (known.has(v.name.name) ||
            primitives.has(v.name.name) ||
            params.has(v.name.name)),
      )
    ) {
      members = body.variants.map((v) => ({
        kind: "TypeReferenceNode",
        name: v.name,
        span: v.span,
      }));
    }
    if (members) {
      if (!members.every(supported)) kind = "static";
      const names = members.flatMap((t) =>
        t.kind === "TypeReferenceNode" &&
        t.name.kind === "UpperIdentifier" &&
        errors.has(t.name.name)
          ? [t.name]
          : [],
      );
      if (kind === "static") {
        if (
          body.kind !== "StructuralUnionSchema" ||
          !invalidStructural.has(name)
        )
          resolved.set(name, {
            ...decl,
            body: {
              kind: "TypeSignatureSchema",
              signature: {
                kind: "UnionTypeNode",
                types: members,
                span: body.span,
              },
              span: body.span,
            },
          });
      } else if (
        !params.size &&
        names.length === members.length &&
        new Set(names.map((n) => n.name)).size === names.length
      ) {
        // Retain positional pattern metadata for unions of local tagged errors.
        resolved.set(name, {
          ...decl,
          body: {
            kind: "TaggedUnionSchema",
            variants: names.map((n) => ({
              kind: "VariantDeclaration",
              name: n,
              fields: [],
              span: n.span,
            })),
            span: body.span,
          },
        });
      } else if (body.kind !== "StructuralUnionSchema") {
        resolved.set(name, {
          ...decl,
          body: { kind: "StructuralUnionSchema", members, span: body.span },
        });
      }
    } else if (body.kind === "TypeSignatureSchema") {
      if (!body.runtimeAlias && !supported(body.signature)) kind = "static";
      if (kind !== "static" && !body.runtimeAlias)
        resolved.set(name, { ...decl, body: { ...body, runtimeAlias: true } });
    } else if (
      body.kind === "RecordSchema" ||
      body.kind === "TaggedUnionSchema"
    ) {
      const fields =
        body.kind === "RecordSchema"
          ? body.fields
          : body.variants.flatMap((v) => v.fields);
      if (
        isRecordContract(body) ||
        fields.some((f) => !supported(f.typeAnnotation))
      )
        kind = "static";
    }
    visiting.delete(name);
    kinds.set(name, kind);
    return kind;
  };
  for (const name of declarations.keys()) resolve(name);
  if (!resolved.size) return { program, kinds };
  const body = program.body.map((item) => {
    if (item.kind === "SchemaDeclaration")
      return resolved.get(item.id.name) ?? item;
    if (
      item.kind === "ExportDeclaration" &&
      item.declaration.kind === "SchemaDeclaration"
    ) {
      const declaration = resolved.get(item.declaration.id.name);
      if (declaration) return { ...item, declaration };
    }
    return item;
  });
  return { program: { ...program, body }, kinds };
}
