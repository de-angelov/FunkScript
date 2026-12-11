import { FunkScriptError } from "../errors.js";

export function isExpectedHoverError(error: unknown): boolean {
  return error instanceof FunkScriptError || error instanceof URIError;
}
