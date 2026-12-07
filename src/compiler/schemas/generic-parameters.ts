import type { SchemaDeclaration } from "../../ast/types.js";

const RESERVED_GENERIC_SCHEMA_PARAMETERS = new Set([
  "Schema",
  "String",
  "Number",
  "Boolean",
  "Array",
  "Option",
  "Record",
]);

/**
 * Generic schema factories require distinct, unconstrained parameters that do
 * not shadow the schema name or built-in schema identifiers.
 */
export function genericSchemaParametersAreSupported(
  decl: SchemaDeclaration,
): boolean {
  if (!decl.typeParams?.length) return false;
  const names = new Set<string>();
  for (const parameter of decl.typeParams) {
    const name = parameter.name.name;
    if (
      names.has(name) ||
      parameter.constraint ||
      name === decl.id.name ||
      RESERVED_GENERIC_SCHEMA_PARAMETERS.has(name)
    )
      return false;
    names.add(name);
  }
  return true;
}
