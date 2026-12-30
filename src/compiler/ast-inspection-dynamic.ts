import type { Span } from "../ast/types.js";

export interface AstInspectNode {
  kind: string;
  span?: Span;
}

export function asRecord(node: AstInspectNode): Record<string, unknown> {
  return node as unknown as Record<string, unknown>;
}

export function isAstNode(val: unknown): val is AstInspectNode {
  return (
    typeof val === "object" &&
    val !== null &&
    "kind" in val &&
    typeof val.kind === "string"
  );
}

export function astChild(
  node: AstInspectNode | null | undefined,
  key: string,
): AstInspectNode | null {
  if (!node) return null;
  const val = asRecord(node)[key];
  return isAstNode(val) ? val : null;
}

export function astChildren(
  node: AstInspectNode | null | undefined,
  key: string,
): AstInspectNode[] {
  if (!node) return [];
  const val = asRecord(node)[key];
  return Array.isArray(val) ? val.filter(isAstNode) : [];
}

export function astString(
  node: AstInspectNode | null | undefined,
  key: string,
): string | undefined {
  if (!node) return undefined;
  const val = asRecord(node)[key];
  return typeof val === "string" ? val : undefined;
}

export function astBool(
  node: AstInspectNode | null | undefined,
  key: string,
): boolean {
  if (!node) return false;
  return asRecord(node)[key] === true;
}

export function astName(
  node: AstInspectNode | null | undefined,
): string | undefined {
  return astString(node, "name");
}

export function getMemberNames(
  node: AstInspectNode | null | undefined,
): { object?: string | undefined; property?: string | undefined } | null {
  if (!node || node.kind !== "MemberExpression") return null;
  return {
    object: astName(astChild(node, "object")),
    property: astName(astChild(node, "property")),
  };
}
