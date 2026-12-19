import * as path from "node:path";
import * as ts7 from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import type { Expression, Program, Span } from "../ast/types.js";
import {
  asRecord,
  astBool,
  astChild,
  astChildren,
  astName,
  collectPatternVars,
  isAstNode,
  type AstInspectNode,
} from "./ast-inspection-dynamic.js";
import { findResourceEscape } from "./rules/resource-escape-dynamic.js";
import {
  createResourceProviderResolver,
  effectImportNames,
} from "./rules/resource-providers.js";
import type { RuleDiagnostic } from "./rules/diagnostic.js";

function findScopedResourceEscape7(
  effectBlock: AstInspectNode,
  finalExpr: AstInspectNode,
  sourceFile: ts7.SourceFile,
  checker: Checker,
  followsAcquire: (expr: AstInspectNode, seen: Set<string>) => boolean,
): AstInspectNode | undefined {
  const isIndependentProperty = (expr: AstInspectNode): boolean => {
    if (expr.kind !== "MemberExpression") return false;
    const object = astName(astChild(expr, "object"));
    const property = astName(astChild(expr, "property"));
    if (!object || !property) return false;
    const isPrimitive = (type: Type): boolean =>
      type.isUnionType()
        ? type.getTypes().every(isPrimitive)
        : Boolean(
            type.flags &
            (TypeFlags.StringLike |
              TypeFlags.NumberLike |
              TypeFlags.BooleanLike |
              TypeFlags.BigIntLike |
              TypeFlags.ESSymbolLike |
              TypeFlags.Null |
              TypeFlags.Undefined),
          );
    let found = false;
    let independent = true;
    const visit = (candidate: ts7.Node): void => {
      if (
        ts7.isPropertyAccessExpression(candidate) &&
        ts7.isIdentifier(candidate.expression) &&
        candidate.expression.text === object &&
        candidate.name.text === property
      ) {
        found = true;
        if (!isPrimitive(checker.getTypeAtLocation(candidate)))
          independent = false;
      }
      candidate.forEachChild((child) => {
        visit(child);
      });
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

/** Apply scoped-resource escape analysis using the TypeScript 7 checker. */
export function checkTypeScript7ResourceScope(
  node: AstInspectNode,
  ast: Program,
  file: string,
  cwd: string,
  modules: ReadonlyArray<{ file: string; ast: Program }>,
  virtualSources: ReadonlyMap<string, string>,
  sourceFile: ts7.SourceFile,
  checker: Checker,
  addAstDiag: RuleDiagnostic,
): void {
  if (node.kind === "EffectBlockExpression" && !astBool(node, "unscoped")) {
    const finalExpr = astChild(node, "finalExpression");
    const isUnit =
      (finalExpr?.kind === "Identifier" ||
        finalExpr?.kind === "UpperIdentifier") &&
      astName(finalExpr) === "Void";
    const isIndependentLiteral = (expr: AstInspectNode | null): boolean => {
      if (!expr) return false;
      if (
        [
          "NumberLiteral",
          "StringLiteral",
          "RegexLiteral",
          "BooleanLiteral",
          "TemplateLiteral",
        ].includes(expr.kind)
      )
        return true;
      if (expr.kind === "ArrayExpression")
        return astChildren(expr, "elements").every(isIndependentLiteral);
      if (expr.kind === "RecordExpression")
        return astChildren(expr, "entries").every(
          (entry) =>
            (entry.kind === "FieldEntry" || entry.kind === "DotPathEntry") &&
            isIndependentLiteral(astChild(entry, "value")),
        );
      return false;
    };

    if (!isUnit && !isIndependentLiteral(finalExpr)) {
      // Function parameters shadow module bindings, including
      // inside nested functions. Never follow a shadowed name.
      const shadowed = new Set<string>();
      const collectEnclosingParams = (candidate: AstInspectNode): void => {
        if (
          !candidate.span ||
          !node.span ||
          candidate.span.start.offset > node.span.start.offset ||
          candidate.span.end.offset < node.span.end.offset
        )
          return;
        if (candidate.kind === "FunctionExpression") {
          for (const param of astChildren(candidate, "params")) {
            for (const name of collectPatternVars(astChild(param, "name")))
              shadowed.add(name);
          }
        }
        for (const [key, value] of Object.entries(asRecord(candidate))) {
          if (key === "span") continue;
          if (Array.isArray(value)) {
            for (const item of value)
              if (isAstNode(item)) collectEnclosingParams(item);
          } else if (isAstNode(value)) collectEnclosingParams(value);
        }
      };
      if (ast) collectEnclosingParams(ast);
      for (const statement of astChildren(node, "body")) {
        if (
          statement.kind === "BindingDeclaration" ||
          statement.kind === "EffectBindStatement"
        ) {
          for (const name of collectPatternVars(astChild(statement, "id")))
            shadowed.add(name);
        }
      }
      const imports = effectImportNames(ast);
      for (const name of shadowed) {
        imports.effect.delete(name);
        imports.scope.delete(name);
        imports.acquire.delete(name);
        imports.finalizer.delete(name);
      }
      const findFinalizer = (
        n: unknown,
        allowAcquire: boolean,
      ): { name: string; span: Span } | null => {
        if (!n || typeof n !== "object") return null;
        const objNode = n as Record<string, unknown>;
        if (n !== node && objNode.kind === "EffectBlockExpression") return null;
        if (objNode.kind === "CallExpression") {
          const callee = objNode.callee as Record<string, unknown> | undefined;
          if (callee?.kind === "MemberExpression") {
            const obj = (callee.object as { name?: string } | undefined)?.name;
            const prop = (callee.property as { name?: string } | undefined)
              ?.name;
            if (
              !!obj &&
              (imports.effect.has(obj) || imports.scope.has(obj)) &&
              (prop === "addFinalizer" ||
                (allowAcquire && prop === "acquireRelease"))
            ) {
              return {
                name: `${obj}.${prop}`,
                span: objNode.span as Span,
              };
            }
          } else if (callee?.kind === "Identifier") {
            const calleeName = (callee as { name?: string }).name;
            if (
              (!!calleeName && imports.finalizer.has(calleeName)) ||
              (allowAcquire && !!calleeName && imports.acquire.has(calleeName))
            ) {
              return {
                name: calleeName,
                span: objNode.span as Span,
              };
            }
          }
        }
        for (const k of Object.keys(objNode)) {
          if (k === "span") continue;
          const val = objNode[k];
          if (Array.isArray(val)) {
            for (const item of val) {
              const res = findFinalizer(item, allowAcquire);
              if (res) return res;
            }
          } else if (val && typeof val === "object") {
            const res = findFinalizer(val, allowAcquire);
            if (res) return res;
          }
        }
        return null;
      };

      let detectedCall: { name: string; span: Span } | null = null;
      for (const stmt of astChildren(node, "body")) {
        const returnsBinding =
          finalExpr?.kind === "Identifier" &&
          stmt.kind === "EffectBindStatement" &&
          astName(astChild(stmt, "id")) === astName(finalExpr);
        const res = findFinalizer(stmt, returnsBinding);
        if (res) {
          detectedCall = res;
          break;
        }
      }
      if (!detectedCall && finalExpr) {
        detectedCall = findFinalizer(finalExpr, false);
      }

      // Follow resources through aliases, returned containers and
      // captured closures. An eagerly read property can be an
      // independent value, but a closure reading it captures the
      // resource itself for later use.
      if (!detectedCall && finalExpr) {
        const bindings = new Map<string, AstInspectNode>();
        for (const item of ast?.body ?? []) {
          const decl =
            item.kind === "ExportDeclaration" ? item.declaration : item;
          if (
            decl.kind === "BindingDeclaration" &&
            decl.id.kind === "Identifier"
          ) {
            bindings.set(decl.id.name, decl.init);
          }
        }
        for (const name of shadowed) bindings.delete(name);
        for (const stmt of astChildren(node, "body")) {
          if (stmt.kind === "BindingDeclaration") {
            const name = astName(astChild(stmt, "id"));
            const init = astChild(stmt, "init");
            if (name && init) bindings.set(name, init);
          }
        }
        const programs = new Map<string, Program>();
        for (const entry of modules) {
          if (entry.ast) programs.set(path.resolve(cwd, entry.file), entry.ast);
        }
        const followsAcquire = createResourceProviderResolver({
          rootFile: path.resolve(cwd, file),
          rootAst: ast,
          rootBindings: bindings as unknown as Map<string, Expression>,
          rootImports: imports,
          shadowed,
          sources: virtualSources,
          programs,
        });
        const source = findScopedResourceEscape7(
          node,
          finalExpr,
          sourceFile,
          checker,
          followsAcquire as unknown as (
            expr: AstInspectNode,
            seen: Set<string>,
          ) => boolean,
        );
        if (source) {
          detectedCall = {
            name: "a scope-bound provider",
            span: source.span ?? node.span!,
          };
        }
      }

      if (detectedCall) {
        const callInfo: { name: string; span: Span } = detectedCall;
        addAstDiag(
          callInfo.span,
          "PREMATURE_FINALIZER_CLOSE",
          callInfo.name === "a scope-bound provider"
            ? "A scope-bound resource escapes this effect through the returned value. Its scope closes before the caller can use it."
            : `Finalizer registered with '${callInfo.name}' in a scoped effect block will execute immediately when this function returns, closing the returned resource or a resource it captures.`,
          "error",
          "By default, 'effect' blocks create a scoped boundary ('Effect.scoped'). Scope-bound resources are finalized as soon as the block returns, before the caller can use them.",
          "Change 'effect' to 'effect (unscoped)' so the resource's lifetime is bound to the caller's scope, or finish using the resource inside this block and return an independent value.",
        );
      }
    }
  }
}
