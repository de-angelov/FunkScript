import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import type { EmitterOptions } from "../emitter/emitter.js";
import { validateBooleanOperators } from "./boolean-operators.js";
import { validateNumericComparisons } from "./numeric-comparisons.js";
import { validateStringConversions } from "./string-conversions.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";

export interface OperatorValidation {
  ast: Program;
  source: string;
  context: TypeScriptCompilationContext;
  facts?: Pick<
    EmitterOptions,
    | "importedSchemaFields"
    | "pipelineCompanions"
    | "pipelineStageInputCompanions"
    | "stageResolutions"
    | "directCallResolutions"
    | "constructorCalls"
    | "schemaCodecMembers"
    | "importedRecordFunctions"
    | "importedRecordContracts"
    | "importedGenericDataSchemas"
    | "importedIdentitySchemas"
    | "importedDataSchemas"
    | "importedNullishSchemas"
    | "importedTaggedUnionVariants"
  >;
}

/** Discover probes in one walk, then preserve diagnostic priority. */
export function validateOperators(
  input: OperatorValidation,
  { skipNumeric = false } = {},
) {
  let strings = false;
  let numeric = false;
  let boolean = false;
  walkAst(input.ast, (node) => {
    if (node.kind === "BinaryExpression") {
      switch (node.operator) {
        case "+":
          strings = true;
          break;
        case "<":
        case "<=":
        case ">":
        case ">=":
          numeric = true;
          break;
        case "and":
        case "or":
          boolean = true;
          break;
      }
    } else if (
      !strings &&
      (node.kind === "StringLiteral" || node.kind === "TemplateLiteral")
    ) {
      strings = node.parts.some(
        (part) => part.kind === "StringInterpolationPart",
      );
    }
  });
  if (strings) validateStringConversions(input);
  if (numeric && !skipNumeric) validateNumericComparisons(input);
  if (boolean) validateBooleanOperators(input);
}
