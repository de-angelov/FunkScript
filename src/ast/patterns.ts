import type { Pattern } from "./types.js";
export function flattenPattern(pattern: Pattern): Pattern[] {
  if (pattern.kind === "OrPattern") {
    return pattern.patterns.flatMap(flattenPattern);
  }
  return [pattern];
}

export function isCatchAllBranch(pattern: Pattern): boolean {
  return (
    pattern.kind === "WildcardPattern" || pattern.kind === "VariablePattern"
  );
}
