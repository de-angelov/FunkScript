import * as ts from "typescript71/ast";
import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { BANNED_INSTANCE_METHODS } from "../semantic/banned-methods.js";
import { TypeFlags } from "typescript71/sync";
import type { NativeCategory } from "../semantic/native-categories.js";
import type { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { withTypeScript7Probe } from "../compiler/typescript7-probe.js";

/**
 * Resolve native JS receiver categories for unannotated identifiers once,
 * before pure lowering. Values match the TypeScript probe used for JS interop.
 */
export function collectNativeCategories(
  context: TypeScriptCompilationContext,
  source: string,
): Map<string, ReadonlySet<NativeCategory>> {
  const categories = new Map<string, ReadonlySet<NativeCategory>>();
  withTypeScript7Probe(context, source, (sourceFile, checker) => {
    const names = new Set<string>();
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && !names.has(node.text)) {
        names.add(node.text);
        const type = checker.getTypeAtLocation(node);
        const name = type.getSymbol()?.name ?? type.getAliasSymbol()?.name;
        const result = new Set<NativeCategory>();
        if (
          checker.isArrayType(type) ||
          name === "Array" ||
          name === "ReadonlyArray"
        )
          result.add("array");
        if (type.flags & TypeFlags.StringLike) result.add("string");
        if (
          name === "Map" ||
          name === "Set" ||
          name === "WeakMap" ||
          name === "WeakSet"
        )
          result.add("collection");
        if (name === "Date") result.add("date");
        if (result.size > 0) categories.set(node.text, result);
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
  });
  return categories;
}

/** Only probe when lowering could inspect a banned native method receiver. */
export function needsNativeCategoryProbe(program: Program): boolean {
  let needed = false;
  walkAst(program, (node) => {
    if (
      !needed &&
      node.kind === "CallExpression" &&
      node.callee.kind === "MemberExpression" &&
      BANNED_INSTANCE_METHODS.has(node.callee.property.name)
    ) {
      needed = true;
    }
  });
  return needed;
}
