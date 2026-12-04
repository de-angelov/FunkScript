/**
 * Generic AST traversal for FunkScript syntax trees.
 * Traverses objects and arrays recursively, skipping the 'span' property.
 * A visitor can return `false` to skip visiting children of the current node.
 */
import type { ASTNode } from "./types.js";

export type AstVisitor = (
  node: ASTNode,
  parent?: ASTNode,
  key?: string,
) => boolean | void;

export function isAstNode(value: unknown): value is ASTNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    typeof value.kind === "string"
  );
}

export function walkAst(root: unknown, visitor: AstVisitor): void {
  const visit = (value: unknown, parent?: ASTNode, key?: string): void => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        visit(value[i], parent, key);
      }
      return;
    }
    const nextParent = isAstNode(value) ? value : parent;
    if (isAstNode(value)) {
      const res = visitor(value, parent, key);
      if (res === false) return;
    }
    for (const [k, child] of Object.entries(value)) {
      if (k !== "span" && child && typeof child === "object") {
        visit(child, nextParent, k);
      }
    }
  };
  visit(root);
}
