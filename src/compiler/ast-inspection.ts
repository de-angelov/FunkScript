import type { ASTNode } from "../ast/types.js";

export function getMemberNames(
  node: ASTNode | null | undefined,
): { object?: string; property?: string } | null {
  if (!node || node.kind !== "MemberExpression") return null;
  return {
    object:
      node.object.kind === "Identifier" ||
      node.object.kind === "UpperIdentifier"
        ? node.object.name
        : undefined,
    property: node.property.name,
  };
}

export function collectPatternVars(
  pattern: ASTNode | null | undefined,
): string[] {
  if (!pattern) return [];
  if (pattern.kind === "Identifier" || pattern.kind === "UpperIdentifier") {
    return [pattern.name];
  }
  if (pattern.kind === "VariablePattern") {
    return [pattern.name.name];
  }
  if (pattern.kind === "RecordPattern") {
    return pattern.fields.flatMap((field) =>
      field.pattern ? collectPatternVars(field.pattern) : [field.key.name],
    );
  }
  if (pattern.kind === "ArrayPattern") {
    return pattern.elements.flatMap(collectPatternVars);
  }
  if (pattern.kind === "ConstructorPattern") {
    return pattern.args.flatMap(collectPatternVars);
  }
  if (pattern.kind === "OrPattern") {
    return pattern.patterns.flatMap(collectPatternVars);
  }
  if (pattern.kind === "RestPattern") {
    return collectPatternVars(pattern.argument);
  }
  return [];
}
