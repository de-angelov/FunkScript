import * as path from "node:path";
import type { Program, SchemaDeclaration, TypeNode } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { resolveFunModule } from "../modules/resolution.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export interface GenericErrorCheckModule {
  file: string;
  ast?: Program;
}

const BUILTIN_SCHEMA_TYPES = new Set([
  "String",
  "Number",
  "Boolean",
  "Int",
  "UUID",
  "Duration",
]);

const DATA_SCHEMA_BODIES = new Set([
  "RecordSchema",
  "RefinementSchema",
  "TaggedUnionSchema",
  "StructuralUnionSchema",
  "ImportedTsSchema",
  "TsDerivedSchema",
]);

function moduleSpecifier(item: {
  source: { parts: readonly unknown[] };
}): string {
  return item.source.parts
    .map((part) =>
      part &&
      typeof part === "object" &&
      "kind" in part &&
      part.kind === "StringRawPart" &&
      "value" in part
        ? String(part.value)
        : "",
    )
    .join("");
}

/**
 * Generic errors construct values at their call sites, so a type parameter's
 * runtime schema must come from the declaration. Only schema-backed constraints
 * can supply it; otherwise fields silently validate with `Schema.Unknown`.
 */
export function checkGenericErrorConstraints(
  ast: Program,
  addAstDiag: RuleDiagnostic,
  modules: readonly GenericErrorCheckModule[] = [],
  funPath = "",
): void {
  const byModule = new Map<string, Program | undefined>();
  for (const mod of modules) byModule.set(path.resolve(mod.file), mod.ast);
  const knownModules = new Set(byModule.keys());

  const resolve = (importer: string, specifier: string): string | undefined => {
    const target = resolveFunModule(
      path.resolve(importer),
      specifier,
      (candidate) => knownModules.has(path.resolve(candidate)),
      { directories: true },
    );
    return target ? path.resolve(target) : undefined;
  };

  const exportedSchemaNames = new Map<string, Set<string>>();
  const schemasExportedBy = (
    modulePath: string,
    visiting: Set<string>,
  ): Set<string> => {
    const cached = exportedSchemaNames.get(modulePath);
    if (cached) return cached;
    if (visiting.has(modulePath)) return new Set();
    visiting.add(modulePath);

    const names = new Set<string>();
    const program = byModule.get(modulePath);
    for (const item of program?.body ?? []) {
      const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
      if (
        decl?.kind === "SchemaDeclaration" &&
        DATA_SCHEMA_BODIES.has(decl.body.kind)
      ) {
        names.add(decl.id.name);
      } else if (item.kind === "ExportFromDeclaration") {
        const target = resolve(modulePath, moduleSpecifier(item));
        if (!target) continue;
        const targetNames = schemasExportedBy(target, visiting);
        for (const spec of item.specifiers) {
          if (targetNames.has(spec.imported.name)) names.add(spec.local.name);
        }
      }
    }
    visiting.delete(modulePath);
    exportedSchemaNames.set(modulePath, names);
    return names;
  };

  const currentPath = funPath ? path.resolve(funPath) : undefined;
  const importedSchemas = new Set<string>();
  if (currentPath) {
    for (const item of ast.body) {
      if (item.kind !== "ImportDeclaration") continue;
      const target = resolve(currentPath, moduleSpecifier(item));
      if (!target) continue;
      const exported = schemasExportedBy(target, new Set([currentPath]));
      for (const spec of item.specifiers) {
        if (exported.has(spec.imported.name))
          importedSchemas.add(spec.local.name);
      }
    }
  }

  const schemaBacked = (type: TypeNode, seen: Set<string>): boolean => {
    switch (type.kind) {
      case "LiteralTypeNode":
        return true;
      case "TypeReferenceNode": {
        const name = type.name.name;
        if (BUILTIN_SCHEMA_TYPES.has(name)) return true;
        if (name === "Option" || name === "Array" || name === "Record") {
          return (type.typeArgs ?? []).every((arg) => schemaBacked(arg, seen));
        }
        if (!seen.has(name) && importedSchemas.has(name)) return true;
        const declared: SchemaDeclaration | undefined = ast.body
          .map((item) =>
            item.kind === "ExportDeclaration" ? item.declaration : item,
          )
          .find(
            (decl): decl is SchemaDeclaration =>
              decl?.kind === "SchemaDeclaration" &&
              decl.id.name === name &&
              DATA_SCHEMA_BODIES.has(decl.body.kind),
          );
        return Boolean(declared);
      }
      case "ArrayTypeNode":
        return schemaBacked(type.elementType, seen);
      case "UnionTypeNode":
      case "IntersectionTypeNode":
        return (
          type.types.length > 0 &&
          type.types.every((t) => schemaBacked(t, seen))
        );
      case "RecordTypeNode":
        return type.fields.every((field) =>
          schemaBacked(field.typeAnnotation, seen),
        );
      case "ParenthesizedTypeNode":
        return schemaBacked(type.typeNode, seen);
      default:
        return false;
    }
  };

  walkAst(ast, (node) => {
    if (node.kind !== "ErrorDeclaration" || !node.typeParams?.length) return;
    for (const param of node.typeParams) {
      if (!param.constraint) {
        addAstDiag(
          param.span,
          "UNCONSTRAINED_GENERIC_ERROR",
          `Generic error '${node.id.name}' has unconstrained type parameter '${param.name.name}'. Fields using it would validate with Schema.Unknown. Constrain it to a schema-backed type (for example '${param.name.name} extends Item') or declare a concrete error.`,
          "error",
          "FunkScript requires runtime schemas for every validated error field. A type parameter alone is erased at runtime and cannot validate a value.",
          `Add a schema-backed constraint such as '${param.name.name} extends String' or a data schema, or replace the generic error with concrete errors.`,
        );
        continue;
      }
      if (!schemaBacked(param.constraint, new Set([param.name.name]))) {
        addAstDiag(
          param.constraint.span,
          "UNCONSTRAINED_GENERIC_ERROR",
          `Constraint '${param.name.name} extends ...' is not a runtime schema-backed type. Fields using '${param.name.name}' would validate with Schema.Unknown.`,
          "error",
          "Only types with a runtime Effect schema can validate generic error fields.",
          "Use a data schema, a primitive schema type, or a union/array/record built from them.",
        );
      }
    }
  });
}
