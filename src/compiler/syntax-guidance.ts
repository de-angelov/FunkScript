import { getDiagnosticCatalogEntry } from "./diagnostic-catalog.js";
import { BANNED_SYMBOLS } from "../lexer/tokens.js";

/** Provide specific guidance only when the lexer identifies a known syntax error. */
export function syntaxGuidance(
  message: string,
): { explanation: string; suggestedAction: string; code?: string } | undefined {
  if (message.startsWith("Invalid tailrec declaration:"))
    return getDiagnosticCatalogEntry("FS_NON_TAIL_RECURSION");
  if (message.startsWith("Invalid regular expression literal:"))
    return getDiagnosticCatalogEntry("FS_INVALID_REGEX");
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
    if (message.startsWith(BANNED_SYMBOLS[symbol])) {
      return {
        explanation: "FunkScript uses word operators for boolean expressions.",
        suggestedAction: `Replace '${symbol}' with '${replacement}'.`,
      };
    }
  }
  return undefined;
}
