import ts from "typescript";
import {
  asRecord,
  astChild,
  astChildren,
  astName,
  collectPatternVars,
  isAstNode,
  type AstInspectNode,
} from "../ast-inspection.js";

/** Find resources flowing into a block's result, including through aliases and closures. */
export function findResourceEscape(
  effectBlock: AstInspectNode,
  finalExpr: AstInspectNode,
  followsAcquire: (expr: AstInspectNode, seen: Set<string>) => boolean,
  isIndependentProperty: (expr: AstInspectNode) => boolean,
): AstInspectNode | undefined {
  const resolveReturned = (
    name: string | undefined,
    seen: Set<string>,
  ): AstInspectNode | undefined => {
    if (!name || seen.has(name)) return undefined;
    const stmts = astChildren(effectBlock, "body");
    const bind = stmts.find(
      (stmt) =>
        stmt.kind === "EffectBindStatement" &&
        astName(astChild(stmt, "id")) === name,
    );
    if (bind) return bind;
    const alias = stmts.find(
      (stmt) =>
        stmt.kind === "BindingDeclaration" &&
        astName(astChild(stmt, "id")) === name,
    );
    const init = astChild(alias, "init");
    return init?.kind === "Identifier"
      ? resolveReturned(astName(init), new Set([...seen, name]))
      : undefined;
  };
  const findEscapedResource = (
    expr: AstInspectNode | null,
    hidden: Set<string>,
    seen: Set<string>,
    inClosure: boolean,
    matched: ReadonlyMap<string, AstInspectNode> = new Map(),
  ): AstInspectNode | undefined => {
    if (!expr) return undefined;
    if (
      expr.kind === "StringLiteral" ||
      expr.kind === "TemplateLiteral" ||
      expr.kind === "NumberLiteral" ||
      expr.kind === "BooleanLiteral"
    )
      return undefined;
    if (expr.kind === "Identifier") {
      const name = astName(expr);
      if (!name || seen.has(name)) return undefined;
      if (matched.has(name)) return matched.get(name);
      if (hidden.has(name)) return undefined;
      const bind = resolveReturned(name, new Set());
      const source = astChild(bind, "effect");
      if (source && followsAcquire(source, new Set())) return source;
      const local = astChildren(effectBlock, "body").find(
        (stmt) =>
          stmt.kind === "BindingDeclaration" &&
          astName(astChild(stmt, "id")) === name,
      );
      return findEscapedResource(
        astChild(local, "init"),
        hidden,
        new Set([...seen, name]),
        inClosure,
        matched,
      );
    }
    if (expr.kind === "MemberExpression" || expr.kind === "IndexExpression") {
      return inClosure || !isIndependentProperty(expr)
        ? findEscapedResource(
            astChild(expr, "object"),
            hidden,
            seen,
            true,
            matched,
          )
        : undefined;
    }
    if (expr.kind === "MatchExpression") {
      const subject = findEscapedResource(
        astChild(expr, "scrutinee"),
        hidden,
        seen,
        false,
        matched,
      );
      for (const arm of astChildren(expr, "arms")) {
        const nestedHidden = new Set(hidden);
        const nestedMatched = new Map(matched);
        for (const name of collectPatternVars(astChild(arm, "pattern"))) {
          nestedHidden.add(name);
          if (subject) nestedMatched.set(name, subject);
          else nestedMatched.delete(name);
        }
        const found = findEscapedResource(
          astChild(arm, "body"),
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
      for (const param of astChildren(expr, "params")) {
        for (const name of collectPatternVars(astChild(param, "name"))) {
          nestedHidden.add(name);
          nestedMatched.delete(name);
        }
      }
      const body = astChild(expr, "body");
      if (body?.kind === "BlockStatement") {
        for (const stmt of astChildren(body, "statements")) {
          if (stmt.kind === "BindingDeclaration") {
            for (const name of collectPatternVars(astChild(stmt, "id"))) {
              nestedHidden.add(name);
              nestedMatched.delete(name);
            }
          }
        }
      }
      return findEscapedResource(body, nestedHidden, seen, true, nestedMatched);
    }
    if (expr.kind === "FieldEntry" || expr.kind === "DotPathEntry")
      return findEscapedResource(
        astChild(expr, "value"),
        hidden,
        seen,
        inClosure,
        matched,
      );
    if (expr.kind === "ShorthandEntry")
      return findEscapedResource(
        astChild(expr, "key"),
        hidden,
        seen,
        inClosure,
        matched,
      );
    for (const [key, value] of Object.entries(asRecord(expr))) {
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
