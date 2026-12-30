import { flattenPattern, isCatchAllBranch } from "../ast/patterns.js";
import type { MatchExpression, Pattern } from "../ast/types.js";
import type { MatchScopes, VariantInfo } from "./match-scope.js";

function missingNullishVariants(patterns: Pattern[]): VariantInfo[] {
  let success = false;
  let nullValue = false;
  let undefinedValue = false;
  for (const pattern of patterns) {
    if (pattern.kind !== "ConstructorPattern") continue;
    const [arg] = pattern.args;
    if (
      pattern.constructorName.name === "Some" &&
      pattern.args.length === 1 &&
      arg &&
      isCatchAllBranch(arg)
    )
      success = true;
    if (pattern.constructorName.name !== "None" || pattern.args.length > 1)
      continue;
    if (!arg || isCatchAllBranch(arg)) {
      nullValue = undefinedValue = true;
    } else if (arg.kind === "ConstructorPattern" && !arg.args.length) {
      if (arg.constructorName.name === "Null") nullValue = true;
      if (arg.constructorName.name === "Undefined") undefinedValue = true;
    }
  }
  return [
    ...(!success ? [{ name: "Some", fields: ["value"] }] : []),
    ...(!nullValue ? [{ name: "None(Null)", fields: [] }] : []),
    ...(!undefinedValue ? [{ name: "None(Undefined)", fields: [] }] : []),
  ];
}

export function missingVariants(
  matchExpr: MatchExpression,
  { matchTypes, schemas, variantToSchema, nullishMatches }: MatchScopes,
): VariantInfo[] {
  const annotated = matchTypes.get(matchExpr);
  let schema = annotated ? schemas.get(annotated) : undefined;
  const unguarded: Pattern[] = [];
  for (const arm of matchExpr.arms) {
    for (const pattern of flattenPattern(arm.pattern)) {
      // A guarded arm can identify the schema without covering a whole variant.
      if (!schema && pattern.kind === "ConstructorPattern") {
        const name = variantToSchema.get(pattern.constructorName.name);
        if (name) schema = schemas.get(name);
      }
      if (arm.guard) continue;
      if (isCatchAllBranch(pattern)) return [];
      unguarded.push(pattern);
    }
  }
  if (nullishMatches.has(matchExpr)) return missingNullishVariants(unguarded);
  if (!schema) return [];
  const handled = new Set<string>();
  for (const pattern of unguarded) {
    if (
      pattern.kind === "ConstructorPattern" &&
      pattern.args.every(isCatchAllBranch)
    )
      handled.add(pattern.constructorName.name);
  }
  return schema.filter((variant) => !handled.has(variant.name));
}
