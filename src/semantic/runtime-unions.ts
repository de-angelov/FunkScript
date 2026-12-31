import type { Program, SchemaDeclaration, TypeNode } from "../ast/types.js";
import { isEffectSchemaValue } from "./record-contracts.js";
import { genericSchemaParametersAreSupported } from "./generic-parameters.js";
import { findRecursiveTaggedUnions } from "./recursive-unions.js";
import {
  GENERIC_SCHEMA_PRIMITIVE_NAMES,
  SCHEMA_PRIMITIVE_NAMES,
  builtinContainerArity,
  isEffectCompanionImport,
} from "./schema-type-names.js";

/** A number is the arity of a schema factory. */
export type SchemaKind = "runtime" | "static" | "error" | number;

interface UnionResolutionContext {
  declarations: Map<string, SchemaDeclaration>;
  errors: Set<string>;
  kinds: Map<string, SchemaKind>;
  known: Set<string>;
  valueImports: Set<string>;
  recursive: Set<string>;
  resolved: Map<string, SchemaDeclaration>;
  visiting: Set<string>;
  /** Retain the emitter's diagnostics for unresolved fields and recursive factories. */
  invalidStructural: Set<string>;
}

function ungroup(type: TypeNode): TypeNode {
  while (type.kind === "ParenthesizedTypeNode") type = type.typeNode;
  return type;
}

function collectUnionContext(
  program: Program,
  imports: ReadonlyMap<string, SchemaKind>,
): UnionResolutionContext {
  const declarations = new Map<string, SchemaDeclaration>();
  const errors = new Set<string>();
  const kinds = new Map(imports);
  const known = new Set(imports.keys());
  const valueImports = new Set<string>();

  for (const item of program.body) {
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (decl.kind === "ImportDeclaration") {
      for (const spec of decl.specifiers) {
        // An Effect companion import leaves the built-in type decoder in scope.
        if (decl.isTypeOnly || spec.isTypeOnly)
          kinds.set(spec.local.name, "static");
        else if (isEffectCompanionImport(decl, spec)) continue;
        else valueImports.add(spec.local.name);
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

  return {
    declarations,
    errors,
    kinds,
    known,
    valueImports,
    recursive: findRecursiveTaggedUnions(program.body),
    resolved: new Map(),
    visiting: new Set(),
    invalidStructural: new Set(),
  };
}

function isSupportedUnionType(
  type: TypeNode,
  schemaName: string,
  params: ReadonlySet<string>,
  ctx: UnionResolutionContext,
  allowOpaqueValueImport = false,
): boolean {
  switch (type.kind) {
    case "LiteralTypeNode":
      return true;
    case "EffectTypeNode":
      return allowOpaqueValueImport && !params.size;
    case "ParenthesizedTypeNode":
      return isSupportedUnionType(
        type.typeNode,
        schemaName,
        params,
        ctx,
        allowOpaqueValueImport,
      );
    case "ArrayTypeNode":
      return isSupportedUnionType(
        type.elementType,
        schemaName,
        params,
        ctx,
        allowOpaqueValueImport,
      );
    case "UnionTypeNode":
      return type.types.every((t) =>
        isSupportedUnionType(
          t,
          schemaName,
          params,
          ctx,
          allowOpaqueValueImport,
        ),
      );
    case "RecordTypeNode":
      return type.fields.every((f) =>
        isSupportedUnionType(
          f.typeAnnotation,
          schemaName,
          params,
          ctx,
          allowOpaqueValueImport,
        ),
      );
    case "QualifiedTypeReferenceNode": {
      if (params.size || type.typeArgs?.length) return false;
      if (isEffectSchemaValue(type)) return true;
      const root = type.parts[0]?.name;
      return (
        root !== undefined &&
        resolveSchemaDeclarationKind(root, ctx) === "runtime"
      );
    }
    case "TypeReferenceNode": {
      const key = type.name.name;
      const args = type.typeArgs ?? [];
      if (params.has(key)) return !args.length;
      // Generic union factories accept a narrower set of type arguments.
      if (
        params.size &&
        !ctx.known.has(key) &&
        (key === "Record" ||
          (SCHEMA_PRIMITIVE_NAMES.has(key) &&
            !GENERIC_SCHEMA_PRIMITIVE_NAMES.has(key)))
      ) {
        return false;
      }
      const containerArity = builtinContainerArity(key, (n) =>
        ctx.known.has(n),
      );
      if (containerArity !== undefined) {
        return (
          args.length === containerArity &&
          args.every((arg) =>
            isSupportedUnionType(
              arg,
              schemaName,
              params,
              ctx,
              allowOpaqueValueImport,
            ),
          )
        );
      }
      const kind = resolveSchemaDeclarationKind(key, ctx);
      if (kind === undefined) {
        if (
          allowOpaqueValueImport &&
          !args.length &&
          ctx.valueImports.has(key)
        ) {
          return true;
        }
        ctx.invalidStructural.add(schemaName);
      }
      if (typeof kind === "number") {
        return (
          args.length === kind &&
          args.every((arg) =>
            isSupportedUnionType(
              arg,
              schemaName,
              params,
              ctx,
              allowOpaqueValueImport,
            ),
          )
        );
      }
      return (
        !args.length &&
        (kind === "runtime" || (kind === "error" && !params.size))
      );
    }
    default:
      return false;
  }
}

function extractUnionMembers(
  decl: SchemaDeclaration,
  params: ReadonlySet<string>,
  known: ReadonlySet<string>,
): TypeNode[] | undefined {
  const { body } = decl;
  if (body.kind === "StructuralUnionSchema") {
    return body.members.map(ungroup);
  }
  if (body.kind === "TypeSignatureSchema") {
    const signature = ungroup(body.signature);
    return signature.kind === "UnionTypeNode"
      ? signature.types.map(ungroup)
      : undefined;
  }
  if (
    body.kind === "TaggedUnionSchema" &&
    body.variants.length > 1 &&
    body.variants.every(
      (v) =>
        !v.fields.length &&
        (known.has(v.name.name) ||
          SCHEMA_PRIMITIVE_NAMES.has(v.name.name) ||
          params.has(v.name.name)),
    )
  ) {
    return body.variants.map((v) => ({
      kind: "TypeReferenceNode",
      name: v.name,
      span: v.span,
    }));
  }
  return undefined;
}

function resolveUnionMembersBody(
  decl: SchemaDeclaration,
  members: TypeNode[],
  initialKind: SchemaKind,
  params: ReadonlySet<string>,
  ctx: UnionResolutionContext,
): SchemaKind {
  const name = decl.id.name;
  const { body } = decl;
  const supported = (t: TypeNode) => isSupportedUnionType(t, name, params, ctx);
  const kind: SchemaKind = members.every(supported) ? initialKind : "static";

  if (kind === "static") {
    if (
      body.kind !== "StructuralUnionSchema" ||
      !ctx.invalidStructural.has(name)
    ) {
      ctx.resolved.set(name, {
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
    }
    return kind;
  }

  const errorNames = members.flatMap((t) =>
    t.kind === "TypeReferenceNode" &&
    t.name.kind === "UpperIdentifier" &&
    ctx.errors.has(t.name.name)
      ? [t.name]
      : [],
  );
  if (
    !params.size &&
    errorNames.length === members.length &&
    new Set(errorNames.map((n) => n.name)).size === errorNames.length
  ) {
    // Retain positional pattern metadata for unions of local tagged errors.
    ctx.resolved.set(name, {
      ...decl,
      body: {
        kind: "TaggedUnionSchema",
        variants: errorNames.map((n) => ({
          kind: "VariantDeclaration",
          name: n,
          fields: [],
          span: n.span,
        })),
        span: body.span,
      },
    });
    return kind;
  }

  if (body.kind !== "StructuralUnionSchema") {
    ctx.resolved.set(name, {
      ...decl,
      body: { kind: "StructuralUnionSchema", members, span: body.span },
    });
  }
  return kind;
}

function resolveSchemaDeclarationKind(
  name: string,
  ctx: UnionResolutionContext,
): SchemaKind | undefined {
  if (ctx.kinds.has(name)) return ctx.kinds.get(name);
  const decl = ctx.declarations.get(name);
  if (!decl) {
    return SCHEMA_PRIMITIVE_NAMES.has(name) && !ctx.known.has(name)
      ? "runtime"
      : undefined;
  }
  if (ctx.visiting.has(name)) {
    const path = [...ctx.visiting];
    let allMonomorphicTagged = true;
    for (const member of path.slice(path.indexOf(name))) {
      const memberDecl = ctx.declarations.get(member);
      if (memberDecl?.typeParams?.length) {
        ctx.invalidStructural.add(member);
        allMonomorphicTagged = false;
      } else if (memberDecl?.body.kind !== "TaggedUnionSchema") {
        allMonomorphicTagged = false;
      }
    }
    return allMonomorphicTagged ? "runtime" : "static";
  }

  ctx.visiting.add(name);
  const params = new Set(decl.typeParams?.map((p) => p.name.name));
  const { body } = decl;
  let kind: SchemaKind = params.size || "runtime";
  if (
    (params.size && ctx.recursive.has(name)) ||
    (params.size && !genericSchemaParametersAreSupported(decl))
  ) {
    kind = "static";
  }

  const members = extractUnionMembers(decl, params, ctx.known);
  if (members) {
    kind = resolveUnionMembersBody(decl, members, kind, params, ctx);
  } else if (body.kind === "TypeSignatureSchema") {
    if (
      !body.runtimeAlias &&
      !isSupportedUnionType(body.signature, name, params, ctx)
    ) {
      kind = "static";
    }
    if (kind !== "static" && !body.runtimeAlias) {
      ctx.resolved.set(name, {
        ...decl,
        body: { ...body, runtimeAlias: true },
      });
    }
  } else if (
    body.kind === "RecordSchema" ||
    body.kind === "TaggedUnionSchema"
  ) {
    const fields =
      body.kind === "RecordSchema"
        ? body.fields
        : body.variants.flatMap((v) => v.fields);
    if (
      fields.some(
        (f) => !isSupportedUnionType(f.typeAnnotation, name, params, ctx, true),
      )
    ) {
      kind = "static";
    }
  }

  ctx.visiting.delete(name);
  ctx.kinds.set(name, kind);
  return kind;
}

function applyResolvedSchemas(
  program: Program,
  resolved: ReadonlyMap<string, SchemaDeclaration>,
): Program {
  if (!resolved.size) return program;
  const body = program.body.map((item) => {
    if (item.kind === "SchemaDeclaration") {
      return resolved.get(item.id.name) ?? item;
    }
    if (
      item.kind === "ExportDeclaration" &&
      item.declaration.kind === "SchemaDeclaration"
    ) {
      const declaration = resolved.get(item.declaration.id.name);
      if (declaration) return { ...item, declaration };
    }
    return item;
  });
  return { ...program, body };
}

/** Resolve references after collecting declarations, without changing the parser's source tree. */
export function resolveSchemaUnions(
  program: Program,
  imports: ReadonlyMap<string, SchemaKind> = new Map(),
) {
  const ctx = collectUnionContext(program, imports);
  for (const name of ctx.declarations.keys()) {
    resolveSchemaDeclarationKind(name, ctx);
  }
  return {
    program: applyResolvedSchemas(program, ctx.resolved),
    kinds: ctx.kinds,
  };
}
