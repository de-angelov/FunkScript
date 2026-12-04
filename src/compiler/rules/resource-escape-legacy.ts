import ts from "typescript";
import type {
  EffectBlockExpression,
  Expression,
  MemberExpression,
} from "../../ast/types.js";
import { findResourceEscape } from "./resource-escape.js";

/** Check a scoped result using TypeScript types to recognize independent values. */
export function findScopedResourceEscape(
  effectBlock: EffectBlockExpression,
  finalExpr: Expression,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  followsAcquire: (expr: Expression, seen: Set<string>) => boolean,
): Expression | undefined {
  const isIndependentProperty = (expr: MemberExpression): boolean => {
    const object = "name" in expr.object ? expr.object.name : undefined;
    const property = expr.property.name;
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
