import { BANNED_SYMBOLS } from "../lexer/tokens.js";

/** Provide specific guidance only when the lexer identifies a known operator. */
export function syntaxGuidance(
  message: string,
): { explanation: string; suggestedAction: string } | undefined {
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
