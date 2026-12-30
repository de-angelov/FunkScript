import type { ASTNode } from "../ast/types.js";

export function getMemberNames(
  node: ASTNode | null | undefined,
): { object?: string | undefined; property?: string | undefined } | null {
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
