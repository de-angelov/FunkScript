import type { ASTNode, Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { collectPatternVars } from "../ast-inspection.js";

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

function isUserProcessBindingNode(node: ASTNode): boolean {
  if (
    node.kind === "BindingDeclaration" &&
    node.id.kind === "Identifier" &&
    node.id.name === "process"
  ) {
    return true;
  }
  if (node.kind === "VariablePattern" && node.name.name === "process") {
    return true;
  }
  if (
    node.kind === "Parameter" &&
    node.name.kind === "Identifier" &&
    node.name.name === "process"
  ) {
    return true;
  }
  if (node.kind === "ImportDeclaration") {
    const source = node.source.parts
      .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
      .join("");
    if (
      source !== "node:process" &&
      (node.defaultBinding?.name === "process" ||
        node.namespaceBinding?.name === "process" ||
        node.specifiers.some((spec) => spec.local.name === "process"))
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

  if (ast) {
    walkAst(ast, (node) => {
      if (
        node.kind === "TsEscapeDeclaration" ||
        node.kind === "TsEscapeExpression"
      ) {
        const idx = tsCode.indexOf(node.code, searchFrom);
        if (idx !== -1) {
          tsEscapeRanges.push({ start: idx, end: idx + node.code.length });
          searchFrom = idx + node.code.length;
        }
        return false;
      }

      if (!hasUserProcessBinding && isUserProcessBindingNode(node)) {
        hasUserProcessBinding = true;
      }

      if (node.kind === "BindingDeclaration" && !node.typeAnnotation) {
        for (const name of collectPatternVars(node.id)) {
          unannotatedBindings.add(name);
        }
      } else if (node.kind === "MemberExpression") {
        memberAccesses.add(node.property.name);
      }
    });
  }

  return {
    unannotatedBindings,
    memberAccesses,
    tsEscapeRanges,
    hasUserProcessBinding,
  };
}
