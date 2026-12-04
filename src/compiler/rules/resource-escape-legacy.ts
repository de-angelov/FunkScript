import ts from "typescript";
import { astChild, astName, type AstInspectNode } from "../ast-inspection.js";
import { findResourceEscape } from "./resource-escape.js";

/** Check a scoped result using TypeScript types to recognize independent values. */
export function findScopedResourceEscape(
  effectBlock: AstInspectNode,
  finalExpr: AstInspectNode,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  followsAcquire: (expr: AstInspectNode, seen: Set<string>) => boolean,
): AstInspectNode | undefined {
  const isIndependentProperty = (expr: AstInspectNode): boolean => {
    if (expr.kind !== "MemberExpression") return false;
    const object = astName(astChild(expr, "object"));
    const property = astName(astChild(expr, "property"));
    if (!object || !property) return false;
    const isPrimitive = (type: ts.Type): boolean =>
      type.isUnion()
        ? type.types.every(isPrimitive)
        : !!(
            type.flags &
            (ts.TypeFlags.StringLike |
              ts.TypeFlags.NumberLike |
              ts.TypeFlags.BooleanLike |
              ts.TypeFlags.BigIntLike |
              ts.TypeFlags.ESSymbolLike |
              ts.TypeFlags.Null |
              ts.TypeFlags.Undefined)
          );
    let found = false;
    let independent = true;
    const visit = (candidate: ts.Node): void => {
      if (
        ts.isPropertyAccessExpression(candidate) &&
        ts.isIdentifier(candidate.expression) &&
        candidate.expression.text === object &&
        candidate.name.text === property
      ) {
        found = true;
        if (!isPrimitive(checker.getTypeAtLocation(candidate)))
          independent = false;
      }
      ts.forEachChild(candidate, visit);
    };
    visit(sourceFile);
    return found && independent;
  };
  return findResourceEscape(
    effectBlock,
    finalExpr,
    followsAcquire,
    isIndependentProperty,
  );
}
