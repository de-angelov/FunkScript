import * as path from "node:path";
import type { Program, SchemaDeclaration, TypeNode } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { findRecursiveTaggedUnions } from "../../semantic/recursive-unions.js";
import { isRecordContract } from "../../semantic/record-contracts.js";
import { genericSchemaParametersAreSupported } from "../../semantic/generic-parameters.js";
import {
  createModuleIndex,
  type ModuleIndex,
  type RuleModule,
} from "./module-exports.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export type GenericErrorCheckModule = RuleModule;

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
  "ExpressionSchema",
]);

function dataSchemas(
  ast: Program | undefined,
  exportedOnly = false,
): Map<string, SchemaDeclaration> {
  const declarations = ast?.body ?? [];
  const recursive = findRecursiveTaggedUnions(declarations);
  const schemas = new Map<string, SchemaDeclaration>();
  for (const item of declarations) {
    if (exportedOnly && item.kind !== "ExportDeclaration") continue;
    const decl = item.kind === "ExportDeclaration" ? item.declaration : item;
    if (
      decl.kind !== "SchemaDeclaration" ||
      !DATA_SCHEMA_BODIES.has(decl.body.kind) ||
      (decl.typeParams?.length && recursive.has(decl.id.name))
    )
      continue;
    if (decl.body.kind === "RecordSchema" && isRecordContract(decl.body))
      continue;
    if (decl.typeParams?.length && !genericSchemaParametersAreSupported(decl))
      continue;
    schemas.set(decl.id.name, decl);
  }
  return schemas;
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
  sharedIndex?: ModuleIndex,
): void {
  const index = sharedIndex ?? createModuleIndex(modules);
  const localSchemas = dataSchemas(ast);
  const importedSchemas = funPath
    ? index.importedEntries(ast, path.resolve(funPath), (module) =>
        dataSchemas(module, true),
      )
    : new Map<string, SchemaDeclaration>();

  const schemaBacked = (type: TypeNode, parameters: Set<string>): boolean => {
    switch (type.kind) {
      case "LiteralTypeNode":
        return true;
      case "TypeReferenceNode": {
        const name = type.name.name;
        if (parameters.has(name)) return false;
        const args = type.typeArgs ?? [];
        if (BUILTIN_SCHEMA_TYPES.has(name)) return args.length === 0;
        const arity =
          name === "Option" || name === "Array"
            ? 1
            : name === "Record"
              ? 2
              : undefined;
        const declared = localSchemas.get(name) ?? importedSchemas.get(name);
        const schemaArity =
          arity ?? (declared ? (declared.typeParams?.length ?? 0) : undefined);
        return (
          schemaArity === args.length &&
          args.every((arg) => schemaBacked(arg, parameters))
        );
      }
      case "ArrayTypeNode":
        return schemaBacked(type.elementType, parameters);
      case "UnionTypeNode":
        return (
          type.types.length > 0 &&
          type.types.every((t) => schemaBacked(t, parameters))
        );
      case "RecordTypeNode":
        return type.fields.every((field) =>
          schemaBacked(field.typeAnnotation, parameters),
        );
      case "ParenthesizedTypeNode":
        return schemaBacked(type.typeNode, parameters);
      default:
        return false;
    }
  };

  walkAst(ast, (node) => {
    if (node.kind !== "ErrorDeclaration" || !node.typeParams?.length) return;
    const parameters = new Set(node.typeParams.map((param) => param.name.name));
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
      if (!schemaBacked(param.constraint, parameters)) {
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
