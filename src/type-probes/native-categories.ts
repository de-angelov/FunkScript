import * as ts from "typescript71/ast";
import type { Program } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { BANNED_INSTANCE_METHODS } from "../semantic/banned-methods.js";
import { TypeFlags } from "typescript71/sync";
import type { NativeCategory } from "../semantic/native-categories.js";
import type { TypeScriptCompilationContext } from "../compiler/typescript-context.js";
import { withTypeScript7Probe } from "../compiler/typescript7-probe.js";

function collectNativeCategoryTargets(program: Program): Set<string> {
  const targets = new Set<string>();
  const aliases = new Map<string, Set<string>>();
  walkAst(program, (node) => {
    if (
      node.kind === "BindingDeclaration" &&
      node.id.kind === "Identifier" &&
      node.init.kind === "Identifier"
    ) {
      let set = aliases.get(node.id.name);
      if (!set) {
        set = new Set();
        aliases.set(node.id.name, set);
      }
      set.add(node.init.name);
    }
    if (
      node.kind === "CallExpression" &&
      node.callee.kind === "MemberExpression" &&
      BANNED_INSTANCE_METHODS.has(node.callee.property.name) &&
      node.callee.object.kind === "Identifier"
    ) {
      targets.add(node.callee.object.name);
    }
  });
  // Transitively follow simple identifier aliases `x = y`.
  const queue = [...targets];
  while (queue.length > 0) {
    const name = queue.pop()!;
    for (const aliased of aliases.get(name) ?? []) {
      if (!targets.has(aliased)) {
        targets.add(aliased);
        queue.push(aliased);
      }
    }
  }
  return targets;
}

/**
 * Resolve native JS receiver categories for unannotated identifiers once,
 * before pure lowering. Values match the TypeScript probe used for JS interop.
 */
export function collectNativeCategories(
  context: TypeScriptCompilationContext,
  source: string,
  program?: Program,
): Map<string, ReadonlySet<NativeCategory>> {
  const targetNames = program
    ? collectNativeCategoryTargets(program)
    : undefined;
  const categories = new Map<string, ReadonlySet<NativeCategory>>();
  if (targetNames && targetNames.size === 0) return categories;
  withTypeScript7Probe(context, source, (sourceFile, checker, _prog, api) => {
    const names = new Set<string>();
    const matchedNodes: ts.Identifier[] = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isIdentifier(node) &&
        !names.has(node.text) &&
        (!targetNames || targetNames.has(node.text))
      ) {
        names.add(node.text);
        matchedNodes.push(node);
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
    if (matchedNodes.length === 0) return;
    const types = checker.getTypeAtLocation(matchedNodes);
    const nonPrimitiveIndices: number[] = [];
    for (let i = 0; i < matchedNodes.length; i++) {
      const node = matchedNodes[i]!;
      const type = types[i]!;
      if (type.flags & TypeFlags.StringLike) {
        categories.set(node.text, new Set<NativeCategory>(["string"]));
        continue;
      }
      if (
        type.flags &
        (TypeFlags.NumberLike |
          TypeFlags.BooleanLike |
          TypeFlags.BigIntLike |
          TypeFlags.ESSymbolLike |
          TypeFlags.Void |
          TypeFlags.Null |
          TypeFlags.Undefined |
          TypeFlags.Never |
          TypeFlags.Any |
          TypeFlags.Unknown)
      ) {
        continue;
      }
      nonPrimitiveIndices.push(i);
    }
    if (nonPrimitiveIndices.length === 0) return;
    const batchResults = api.batch(
      ...nonPrimitiveIndices.flatMap((idx) => {
        const type = types[idx]!;
        return [
          checker.isArrayType.gen(type),
          type.getSymbol.gen(),
          type.getAliasSymbol.gen(),
        ];
      }),
    );
    for (let j = 0; j < nonPrimitiveIndices.length; j++) {
      const idx = nonPrimitiveIndices[j]!;
      const node = matchedNodes[idx]!;
      const isArray = batchResults[j * 3] as boolean;
      const sym = batchResults[j * 3 + 1] as { name: string } | undefined;
      const aliasSym = batchResults[j * 3 + 2] as { name: string } | undefined;
      const name = sym?.name ?? aliasSym?.name;
      const result = new Set<NativeCategory>();
      if (isArray || name === "Array" || name === "ReadonlyArray")
        result.add("array");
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
