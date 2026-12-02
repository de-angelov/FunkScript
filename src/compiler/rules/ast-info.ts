import type { Program } from "../../ast/types.js";
import {
  astChild,
  astChildren,
  astName,
  astString,
  isAstNode,
  type AstInspectNode,
} from "../ast-inspection.js";

export interface TsEscapeRange {
  start: number;
  end: number;
}

export interface FileAstInfo {
  unannotatedBindings: Set<string>;
  memberAccesses: Set<string>;
  tsEscapeRanges: TsEscapeRange[];
  hasUserProcessBinding: boolean;
}

function collectBindingPatternNames(
  target: unknown,
  names: Set<string>,
): void {
  if (!target || typeof target !== "object") return;
  const node = target as Record<string, unknown>;
  if (
    (node.kind === "Identifier" || node.kind === "UpperIdentifier") &&
    typeof node.name === "string"
  ) {
    names.add(node.name);
    return;
  }
  if (node.kind === "VariablePattern") {
    collectBindingPatternNames(node.name, names);
    return;
  }
  if (node.kind === "RestPattern") {
    collectBindingPatternNames(node.argument, names);
    return;
  }
  if (node.kind === "RecordPattern" && Array.isArray(node.fields)) {
    for (const field of node.fields as Array<Record<string, unknown>>) {
      if (field.pattern) {
        collectBindingPatternNames(field.pattern, names);
      } else {
        collectBindingPatternNames(field.key, names);
      }
    }
    return;
  }
  if (node.kind === "ArrayPattern" && Array.isArray(node.elements)) {
    for (const elem of node.elements) {
      collectBindingPatternNames(elem, names);
    }
  }
}

function isUserProcessBindingNode(node: AstInspectNode): boolean {
  const nId = astChild(node, "id");
  if (
    node.kind === "BindingDeclaration" &&
    nId?.kind === "Identifier" &&
    astName(nId) === "process"
  ) {
    return true;
  }
  if (
    (node.kind === "VariablePattern" || node.kind === "Parameter") &&
    (astName(astChild(node, "name")) === "process" || astName(nId) === "process")
  ) {
    return true;
  }
  if (
    node.kind === "ImportDeclaration" &&
    astString(astChild(node, "source"), "value") !== "node:process"
  ) {
    const specs = [
      ...astChildren(node, "specifiers"),
      astChild(node, "defaultImport"),
      astChild(node, "namespaceImport"),
    ].filter((s): s is AstInspectNode => s !== null);
    if (
      specs.some(
        (s) =>
          astName(astChild(s, "local")) === "process" ||
          astName(s) === "process",
      )
    ) {
      return true;
    }
  }
  return false;
}

/** Collect binding, member-access, TS-escape, and process-shadowing metadata in one AST pass. */
export function collectFileAstInfo(
  ast: Program | undefined,
  tsCode: string,
): FileAstInfo {
  const unannotatedBindings = new Set<string>();
  const memberAccesses = new Set<string>();
  const tsEscapeRanges: TsEscapeRange[] = [];
  let hasUserProcessBinding = false;
  let searchFrom = 0;

  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (
      record.kind === "TsEscapeDeclaration" ||
      record.kind === "TsEscapeExpression"
    ) {
      if (typeof record.code === "string") {
        const idx = tsCode.indexOf(record.code, searchFrom);
        if (idx !== -1) {
          tsEscapeRanges.push({ start: idx, end: idx + record.code.length });
          searchFrom = idx + record.code.length;
        }
      }
      return;
    }

    if (isAstNode(node)) {
      if (!hasUserProcessBinding && isUserProcessBindingNode(node)) {
        hasUserProcessBinding = true;
      }
    }

    if (record.kind === "BindingDeclaration" && !record.typeAnnotation) {
      collectBindingPatternNames(record.id, unannotatedBindings);
    } else if (record.kind === "MemberExpression") {
      const prop = record.property as { name?: string } | undefined;
      if (typeof prop?.name === "string") {
        memberAccesses.add(prop.name);
      }
    }

    for (const key of Object.keys(record)) {
      if (key === "span" || key === "kind") continue;
      const child = record[key];
      if (Array.isArray(child)) {
        for (const item of child) walk(item);
      } else if (child && typeof child === "object") {
        walk(child);
      }
    }
  };

  walk(ast);

  return {
    unannotatedBindings,
    memberAccesses,
    tsEscapeRanges,
    hasUserProcessBinding,
  };
}
