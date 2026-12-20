import type { Span } from "../ast/types.js";
import { FunkScriptError } from "../errors.js";

export class ParseError extends FunkScriptError {
  public diagnostics?: ParseError[];

  constructor(message: string, span: Span) {
    super(message, span);
    this.name = "ParseError";
  }
}

const PRIMITIVE_TYPE_SPELLINGS: Readonly<Record<string, string>> = {
  string: "String",
  number: "Number",
  boolean: "Boolean",
  void: "Void",
  unknown: "Unknown",
  never: "Never",
};

export function primitiveTypeSpelling(name: string) {
  if (!Object.hasOwn(PRIMITIVE_TYPE_SPELLINGS, name)) return undefined;
  const replacement = PRIMITIVE_TYPE_SPELLINGS[name];
  return {
    replacement,
    message: `Type names must begin with an uppercase letter (for example String or Number). Use '${replacement}' instead of '${name}'; use ts for raw TypeScript primitive types.`,
  };
}

export const FUNCTION_RETURN_DIAGNOSTIC =
  "Function block must end with an explicit '=> returnValue'. Multi-statement functions require an explicit return arrow to distinguish returned values from side effects. Use '=> value' or rewrite as an inline single-expression lambda '(args) => expr'. See docs/syntax.md#311-explicit-returns-and-conditional-execution.";

export const EFFECT_RETURN_DIAGNOSTIC =
  "Effect block must end with an explicit '=> returnValue'. Effect blocks require an explicit return arrow to ensure values are yielded and returned properly. Use '=> value' to return, or '_ <- effect' followed by '=> Void' to discard. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.";

export const EFFECT_BARE_EXPR_DIAGNOSTIC =
  "Non-final bare expression in effect block is not executed. Use '<-' to run an effect or '_ <-' to discard its value. See docs/syntax.md#93-the-non-final-expression-rule-and-control-flow-lowering.";
