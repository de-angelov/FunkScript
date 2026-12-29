import * as ts from "typescript71/ast";
import { TypeFlags, type Type } from "typescript71/sync";
import { type TypeScriptCompilationContext } from "./typescript-context.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";

/**
 * Resolves the awaited TypeScript type of each generated js interop call. The
 * emitter deliberately keeps its interface small: it always emits the same
 * adapter and this pass supplies the one runtime fact that TypeScript erases —
 * whether the resolved native value can be null or undefined.
 */
export function applyJsInteropNullability(
  typescript: string,
  context: TypeScriptCompilationContext,
): string {
  if (!typescript.includes("__funkscriptJs(")) return typescript;

  return (
    withTypeScript7Probe(context, typescript, (sourceFile, checker) => {
      const replacements: Array<{
        start: number;
        end: number;
        value: "true" | "false" | '"unknown"';
      }> = [];

      const includesNullish = (type: Type): boolean => {
        if (type.isUnionType()) return type.getTypes().some(includesNullish);
        return Boolean(type.flags & (TypeFlags.Null | TypeFlags.Undefined));
      };
      const isUntrusted = (type: Type): boolean => {
        if (type.isUnionType()) return type.getTypes().some(isUntrusted);
        return Boolean(type.flags & (TypeFlags.Any | TypeFlags.Unknown));
      };
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "__funkscriptJs" &&
          node.arguments.length === 2 &&
          ts.isArrowFunction(node.arguments[0])
        ) {
          const arrow = node.arguments[0];
          const returnType =
            checker
              .getTypeAtLocation(arrow)
              .getCallSignatures()[0]
              ?.getReturnType() ?? checker.getTypeAtLocation(arrow.body);
          const awaited = checker.getAwaitedType(returnType);
          const targetType = awaited ?? returnType;
          const flag =
            !targetType || isUntrusted(targetType)
              ? '"unknown"'
              : includesNullish(targetType)
                ? "true"
                : "false";
          replacements.push({
            start: node.arguments[1].getStart(sourceFile),
            end: node.arguments[1].getEnd(),
            value: flag,
          });
        }
        node.forEachChild(visit);
      };
      visit(sourceFile);

      for (const replacement of replacements.sort(
        (a, b) => b.start - a.start,
      )) {
        typescript =
          typescript.slice(0, replacement.start) +
          replacement.value +
          typescript.slice(replacement.end);
      }
      return typescript;
    }) ?? typescript
  );
}
