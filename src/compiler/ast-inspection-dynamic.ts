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
): { object?: string; property?: string } | null {
  if (!node || node.kind !== "MemberExpression") return null;
  return {
    object: astName(astChild(node, "object")),
    property: astName(astChild(node, "property")),
  };
}

export function collectPatternVars(pat: unknown): string[] {
  if (!pat || typeof pat !== "object") return [];
  const p = pat as Record<string, unknown>;
  if (p.kind === "Identifier" || p.kind === "UpperIdentifier") {
    return typeof p.name === "string" ? [p.name] : [];
  }
  if (p.kind === "VariablePattern") {
    const n =
      typeof p.name === "object" && p.name
        ? (p.name as { name?: string }).name
        : p.name;
    return typeof n === "string" ? [n] : [];
  }
  if (p.kind === "RecordPattern") {
    const vars: string[] = [];
    const fields = Array.isArray(p.fields) ? p.fields : [];
    for (const f of fields as Array<Record<string, unknown>>) {
      if (!f.pattern) {
        const key = f.key as { name?: string } | undefined;
        if (key?.name) vars.push(key.name);
      } else {
        vars.push(...collectPatternVars(f.pattern));
      }
    }
    return vars;
  }
  if (p.kind === "ArrayPattern") {
    const vars: string[] = [];
    const elements = Array.isArray(p.elements) ? p.elements : [];
    for (const el of elements) {
      vars.push(...collectPatternVars(el));
    }
    return vars;
  }
  if (p.kind === "ConstructorPattern") {
    const vars: string[] = [];
    const args = Array.isArray(p.args) ? p.args : [];
    for (const arg of args) {
      vars.push(...collectPatternVars(arg));
    }
    return vars;
  }
  if (p.kind === "OrPattern") {
    return [...collectPatternVars(p.left), ...collectPatternVars(p.right)];
  }
  if (p.kind === "RestPattern") {
    return collectPatternVars(p.argument);
  }
  return [];
}
