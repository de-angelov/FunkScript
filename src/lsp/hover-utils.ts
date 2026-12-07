import { FunScriptError } from "../errors.js";

export function isExpectedHoverError(error: unknown): boolean {
  return error instanceof FunScriptError || error instanceof URIError;
}
