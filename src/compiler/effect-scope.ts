import * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import { withTypeScript7Probe } from "./typescript7-probe.js";
import { getEffectTypeArguments } from "./query-helpers.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";

function referencesScope(type: Type, checker: Checker): boolean {
  if (
    type.flags &
    (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.TypeParameter)
  )
    return true;
  if (type.flags & TypeFlags.Never) return false;
  if (type.isUnionType() || type.isIntersectionType())
    return type.getTypes().some((member) => referencesScope(member, checker));
  const symbol = type.getAliasSymbol() ?? type.getSymbol();
  if (symbol?.name === "Scope") return true;
  return checker.typeToString(type) === "Scope";
}

interface ScopeEdit {
  start: number;
  end: number;
  argumentStart: number;
  argumentEnd: number;
}

/**
 * Drop `Effect.scoped(...)` wrappers whose effect cannot require a `Scope`.
 * A scope-free effect has no finalizers to own, so the wrapper changes only
 * allocation. Unresolved or `any` requirement types stay wrapped.
 *
 * Scoped calls nest (a layer owns method effects), so replacements are
 * rendered recursively: edits are never applied against stale offsets.
 */
export function applyEffectScopeElision(
  typescript: string,
  context: TypeScriptCompilationContext,
): string {
  if (!typescript.includes("Effect.scoped(")) return typescript;
  return (
    withTypeScript7Probe(context, typescript, (sourceFile, checker) => {
      const edits: ScopeEdit[] = [];
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "Effect" &&
          node.expression.name.text === "scoped" &&
          node.arguments.length === 1
        ) {
          const argument = node.arguments[0];
          const type = checker.getTypeAtLocation(argument);
          const typeArguments = getEffectTypeArguments(type, checker);
          if (typeArguments && !referencesScope(typeArguments[2], checker)) {
            edits.push({
              start: node.getStart(sourceFile),
              end: node.getEnd(),
              argumentStart: argument.getStart(sourceFile),
              argumentEnd: argument.getEnd(),
            });
          }
        }
        node.forEachChild(visit);
      };
      visit(sourceFile);
      if (edits.length === 0) return typescript;
      const sorted = [...edits].sort((left, right) => left.start - right.start);
      const render = (start: number, end: number): string => {
        let cursor = start;
        let text = "";
        for (const edit of sorted) {
          if (edit.start < cursor || edit.end > end) continue;
          text += typescript.slice(cursor, edit.start);
          text += render(edit.argumentStart, edit.argumentEnd);
          cursor = edit.end;
        }
        return text + typescript.slice(cursor, end);
      };
      return render(0, typescript.length);
    }) ?? typescript
  );
}
