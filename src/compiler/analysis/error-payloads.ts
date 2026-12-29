import {
  type ErrorDeclaration,
  type TopLevelDeclaration,
} from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
import type { ProgramFacts, AnalysisOptions } from "./program-facts.js";

export function validateErrorPayloads(
  facts: ProgramFacts,
  allItems: readonly TopLevelDeclaration[],
  localErrors: ReadonlyMap<string, ErrorDeclaration>,
  staticTypeNames: ReadonlySet<string>,
  options: AnalysisOptions,
) {
  for (const error of localErrors.values()) {
    if (!error.payload) continue;
    const payload = error.payload.name.name;
    const imported = facts.userImportBindings.has(payload);
    const fields = facts.schemaRecordFields.get(payload);
    // Early TypeScript probes do not carry the imported field table.
    if (imported && !fields && options.allowAmbiguousPipeline) continue;
    if (
      !fields ||
      staticTypeNames.has(payload) ||
      facts.genericDataSchemas.has(payload) ||
      (!imported && !facts.runtimeSchemaNames.has(payload))
    )
      throw new FunkScriptError(
        `Error '${error.id.name}' requires a named runtime record schema. '${payload}' is not a concrete record schema.`,
        error.payload.span,
      );
    if (
      !imported &&
      allItems.some((item) => {
        const decl =
          item.kind === "ExportDeclaration" ? item.declaration : item;
        return (
          decl.kind === "SchemaDeclaration" &&
          decl.id.name === payload &&
          decl.span.start.offset > error.span.start.offset
        );
      })
    )
      throw new FunkScriptError(
        `Declare schema '${payload}' before error '${error.id.name}'.`,
        error.payload.span,
      );
    if (fields.some((field) => field.name.name === "_tag"))
      throw new FunkScriptError(
        "Error payloads cannot declare '_tag'. The error name supplies the tag.",
        error.payload.span,
      );
  }
}
