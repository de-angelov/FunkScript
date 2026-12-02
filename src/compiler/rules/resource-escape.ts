import ts from "typescript";
import type {
  ASTNode,
  EffectBindStatement,
  EffectBlockExpression,
  Expression,
  MemberExpression,
} from "../../ast/types.js";
import { isAstNode } from "../../ast/walk.js";
import { collectPatternVars } from "../ast-inspection.js";

/** Find resources flowing into a block's result, including through aliases and closures. */
export function findResourceEscape(
  effectBlock: EffectBlockExpression,
  finalExpr: Expression,
  followsAcquire: (expr: Expression, seen: Set<string>) => boolean,
  isIndependentProperty: (expr: MemberExpression) => boolean,
): Expression | undefined {
  const resolveReturned = (
    name: string | undefined,
    seen: Set<string>,
  ): EffectBindStatement | undefined => {
    if (!name || seen.has(name)) return undefined;
    const stmts = effectBlock.body;
    const bind = stmts.find(
      (stmt): stmt is EffectBindStatement =>
        stmt.kind === "EffectBindStatement" &&
        "name" in stmt.id &&
        stmt.id.name === name,
    );
    if (bind) return bind;
    const alias = stmts.find(
      (stmt) =>
        stmt.kind === "BindingDeclaration" &&
        "name" in stmt.id &&
        stmt.id.name === name,
    );
    const init = alias?.kind === "BindingDeclaration" ? alias.init : undefined;
    return init?.kind === "Identifier"
      ? resolveReturned(init.name, new Set([...seen, name]))
      : undefined;
  };
  const findEscapedResource = (
    expr: ASTNode | null | undefined,
    hidden: Set<string>,
    seen: Set<string>,
    inClosure: boolean,
    matched: ReadonlyMap<string, Expression> = new Map(),
  ): Expression | undefined => {
    if (!expr) return undefined;
    if (
      expr.kind === "StringLiteral" ||
      expr.kind === "TemplateLiteral" ||
      expr.kind === "NumberLiteral" ||
      expr.kind === "BooleanLiteral"
    )
      return undefined;
    if (expr.kind === "Identifier") {
      const name = expr.name;
      if (!name || seen.has(name)) return undefined;
      if (matched.has(name)) return matched.get(name);
      if (hidden.has(name)) return undefined;
      const bind = resolveReturned(name, new Set());
      const source = bind?.effect;
      if (source && followsAcquire(source, new Set())) return source;
      const local = effectBlock.body.find(
        (stmt) =>
          stmt.kind === "BindingDeclaration" &&
          "name" in stmt.id &&
          stmt.id.name === name,
      );
      return findEscapedResource(
        local?.kind === "BindingDeclaration" ? local.init : undefined,
        hidden,
        new Set([...seen, name]),
        inClosure,
        matched,
      );
    }
    if (expr.kind === "MemberExpression" || expr.kind === "IndexExpression") {
      return inClosure ||
        (expr.kind === "MemberExpression" && !isIndependentProperty(expr)) ||
        expr.kind === "IndexExpression"
        ? findEscapedResource(expr.object, hidden, seen, true, matched)
        : undefined;
    }
    if (expr.kind === "MatchExpression") {
      const subject = findEscapedResource(
        expr.scrutinee,
        hidden,
        seen,
        false,
        matched,
      );
      for (const arm of expr.arms) {
        const nestedHidden = new Set(hidden);
        const nestedMatched = new Map(matched);
        for (const name of collectPatternVars(arm.pattern)) {
          nestedHidden.add(name);
          if (subject) nestedMatched.set(name, subject);
          else nestedMatched.delete(name);
        }
        const found = findEscapedResource(
          arm.body,
          nestedHidden,
          seen,
          inClosure,
          nestedMatched,
        );
        if (found) return found;
      }
      return undefined;
    }
    if (expr.kind === "FunctionExpression") {
      const nestedHidden = new Set(hidden);
      const nestedMatched = new Map(matched);
      for (const param of expr.params) {
        for (const name of collectPatternVars(param.name)) {
          nestedHidden.add(name);
          nestedMatched.delete(name);
        }
      }
      const body = expr.body;
      if (body.kind === "BlockStatement") {
        for (const stmt of body.statements) {
          if (stmt.kind === "BindingDeclaration") {
            for (const name of collectPatternVars(stmt.id)) {
              nestedHidden.add(name);
              nestedMatched.delete(name);
            }
          }
        }
      }
      return findEscapedResource(body, nestedHidden, seen, true, nestedMatched);
    }
    if (expr.kind === "FieldEntry" || expr.kind === "DotPathEntry")
      return findEscapedResource(expr.value, hidden, seen, inClosure, matched);
    if (expr.kind === "ShorthandEntry")
      return findEscapedResource(expr.key, hidden, seen, inClosure, matched);
    for (const [key, value] of Object.entries(expr)) {
      if (key === "span" || key === "typeAnnotation") continue;
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) {
        if (!isAstNode(child)) continue;
        const found = findEscapedResource(
          child,
          hidden,
          seen,
          inClosure,
          matched,
        );
        if (found) return found;
      }
    }
    return undefined;
  };
  return findEscapedResource(finalExpr, new Set(), new Set(), false);
}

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
