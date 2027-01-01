import * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import type { TextRange } from "./effect-fn-flatten.js";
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
 * Drop `Effect.scoped(...)` wrappers whose effect cannot require a `Scope`
 * and project tracked source ranges through the same edits.
 */
export function applyEffectScopeElisionWithRanges(
  typescript: string,
  context: TypeScriptCompilationContext,
  ranges: readonly TextRange[] = [],
): { typescript: string; rangeOutputs: string[] } {
  const unchanged = () => ({
    typescript,
    rangeOutputs: ranges.map((r) => typescript.slice(r.start, r.end)),
  });
  if (!typescript.includes("Effect.scoped(")) return unchanged();
  return (
    withTypeScript7Probe(context, typescript, (sourceFile, checker) => {
      const candidates: Array<{
        node: ts.CallExpression;
        argument: ts.Expression;
      }> = [];
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.expression &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "Effect" &&
          node.expression.name.text === "scoped" &&
          node.arguments.length === 1 &&
          node.arguments[0]
        ) {
          candidates.push({ node, argument: node.arguments[0] });
        }
        node.forEachChild(visit);
      };
      visit(sourceFile);
      if (candidates.length === 0) return unchanged();
      const types = checker.getTypeAtLocation(
        candidates.map((c) => c.argument),
      );
      const edits: ScopeEdit[] = [];
      for (let i = 0; i < candidates.length; i++) {
        const { node, argument } = candidates[i]!;
        const typeArguments = getEffectTypeArguments(types[i]!, checker);
        if (
          typeArguments &&
          typeArguments[2] &&
          !referencesScope(typeArguments[2], checker)
        ) {
          edits.push({
            start: node.getStart(sourceFile),
            end: node.getEnd(),
            argumentStart: argument.getStart(sourceFile),
            argumentEnd: argument.getEnd(),
          });
        }
      }
      if (edits.length === 0) return unchanged();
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
      return {
        typescript: render(0, typescript.length),
        rangeOutputs: ranges.map((r) => render(r.start, r.end)),
      };
    }) ?? unchanged()
  );
}

/**
 * Probe marked `Effect.scoped(/*@fs-scope:OFFSET*\/...)` calls and return the
 * AST offsets of effect blocks that cannot require a `Scope`.
 */
export function collectElidedEffectScopeOffsets(
  typescript: string,
  context: TypeScriptCompilationContext,
): ReadonlySet<number> {
  const elided = new Set<number>();
  if (!typescript.includes("/*@fs-scope:")) return elided;
  withTypeScript7Probe(context, typescript, (sourceFile, checker) => {
    const candidates: Array<{ offset: number; argument: ts.Expression }> = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "Effect" &&
        node.expression.name.text === "scoped" &&
        node.arguments.length === 1 &&
        node.arguments[0]
      ) {
        const argument = node.arguments[0];
        const leading = typescript.slice(
          argument.getFullStart(),
          argument.getStart(sourceFile),
        );
        const match = /\/\*@fs-scope:(\d+)\*\//.exec(leading);
        if (match) {
          candidates.push({ offset: Number(match[1]), argument });
        }
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
    if (candidates.length === 0) return;
    const types = checker.getTypeAtLocation(candidates.map((c) => c.argument));
    for (let i = 0; i < candidates.length; i++) {
      const typeArguments = getEffectTypeArguments(types[i]!, checker);
      if (
        typeArguments &&
        typeArguments[2] &&
        !referencesScope(typeArguments[2], checker)
      ) {
        elided.add(candidates[i]!.offset);
      }
    }
  });
  return elided;
}
