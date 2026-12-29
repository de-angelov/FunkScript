import type { Program } from "../../ast/types.js";
import { resolveImportedFacts } from "./imported-facts.js";
import { resolvePackageRecordContracts } from "../package-record-contracts.js";
import type { TypeScriptCompilationContext } from "../typescript-context.js";
/** Collect cross-module schema facts once for all compiler passes. */
export function collectImportedSchemaFacts(
  ast: Program,
  filename: string,
  context: TypeScriptCompilationContext,
  virtualSources?: ReadonlyMap<string, string>,
) {
  const facts = resolveImportedFacts(ast, filename, virtualSources);
  for (const [name, contract] of resolvePackageRecordContracts(
    ast,
    context,
    facts.importedRecordContracts,
  ))
    facts.importedRecordContracts.set(name, contract);
  return facts;
}
