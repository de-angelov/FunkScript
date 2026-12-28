import type { SchemaKind } from "./runtime-unions.js";
import type {
  Program,
  RecordFieldSchema,
  RecordTypeNode,
  TypeNode,
} from "../../ast/types.js";
import { resolvePackageRecordContracts } from "../package-record-contracts.js";
import type { TypeScriptCompilationContext } from "../typescript-context.js";
import { resolveImportedRecordFunctions } from "./imported-record-functions.js";

/** Collect cross-module schema facts once for all compiler passes. */
export function collectImportedSchemaFacts(
  ast: Program,
  filename: string,
  context: TypeScriptCompilationContext,
  virtualSources?: ReadonlyMap<string, string>,
) {
  const importedRecordContracts = new Map<string, RecordTypeNode>();
  const importedIdentitySchemas = new Set<string>();
  const importedGenericDataSchemas = new Map<string, number>();
  const importedSchemaKinds = new Map<string, SchemaKind>();
  const importedDataSchemas = new Set<string>();
  const importedNullishSchemas = new Map<string, Map<string, TypeNode>>();
  const importedGenericContracts = new Set<string>();
  const importedTaggedUnionVariants = new Map<string, Set<string>>();
  const importedSchemaFields = new Map<string, RecordFieldSchema[]>();
  const importedRecordFunctions = resolveImportedRecordFunctions(
    ast,
    filename,
    virtualSources,
    importedRecordContracts,
    importedIdentitySchemas,
    importedGenericDataSchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
    importedSchemaFields,
    importedGenericContracts,
    importedSchemaKinds,
  );
  for (const [name, contract] of resolvePackageRecordContracts(
    ast,
    context,
    importedRecordContracts,
  ))
    importedRecordContracts.set(name, contract);
  return {
    importedRecordContracts,
    importedIdentitySchemas,
    importedGenericDataSchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
    importedSchemaFields,
    importedGenericContracts,
    importedSchemaKinds,
    importedRecordFunctions,
  };
}
