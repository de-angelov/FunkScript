import { getDiagnosticCatalogEntry } from "./diagnostic-catalog.js";
import { BANNED_SYMBOLS } from "../lexer/tokens.js";

export const ASYNC_STRING_INTERPOLATION_GUIDANCE =
  "Resolve the asynchronous string before interpolating it. In an effect block, use 'html <- js render(...)', then interpolate 'html'.";

/** Provide specific guidance only when the lexer identifies a known syntax error. */
export function syntaxGuidance(
  message: string,
): { explanation: string; suggestedAction: string; code?: string } | undefined {
  if (message.startsWith("Invalid tailrec declaration:"))
    return getDiagnosticCatalogEntry("FS_NON_TAIL_RECURSION");
  if (message.startsWith("Invalid regular expression literal:"))
    return getDiagnosticCatalogEntry("FS_INVALID_REGEX");
  if (
    message.startsWith("String interpolation requires") &&
    message.includes(ASYNC_STRING_INTERPOLATION_GUIDANCE)
  ) {
    const entry = getDiagnosticCatalogEntry("FS_STRING_CONVERSION");
    return {
      ...entry,
      explanation:
        "Synchronous interpolation would stringify a pending Promise as '[object Promise]'.",
      suggestedAction: `${ASYNC_STRING_INTERPOLATION_GUIDANCE} If this call is guaranteed to finish immediately, pass its result to 'expectSync' from 'funkscript/runtime'.`,
    };
  }
  if (
    message.startsWith("String interpolation requires") ||
    message.startsWith("Operator '+' adds numbers or joins strings")
  )
    return getDiagnosticCatalogEntry("FS_STRING_CONVERSION");
  for (const [symbol, replacement] of [
    ["&&", "and"],
    ["||", "or"],
    ["!", "not"],
  ] as const) {
    const bannedMsg = BANNED_SYMBOLS[symbol];
    if (bannedMsg && message.startsWith(bannedMsg)) {
      return {
        explanation: "FunkScript uses word operators for boolean expressions.",
        suggestedAction: `Replace '${symbol}' with '${replacement}'.`,
      };
    }
  }
  return undefined;
}
