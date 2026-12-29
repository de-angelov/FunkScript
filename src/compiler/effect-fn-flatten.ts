import * as ts from "typescript71/ast";
import { withTypeScript7Probe } from "./typescript7-probe.js";
import { dedentContinuation } from "../emitter/indent.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";

/**
 * `Effect.fn("name")((args) => { return Effect.gen(function* () { ... }); })`
 * is the only reason effect functions read as nested. Once the inner effect is
 * scope-free, flatten it to `Effect.fn("name")(function* (args) { ... })`.
 */
export function applyEffectFnFlattening(
  typescript: string,
  context: TypeScriptCompilationContext,
): string {
  if (!typescript.includes("Effect.fn(")) return typescript;
  return (
    withTypeScript7Probe(context, typescript, (sourceFile) => {
      interface FlattenEdit {
        start: number;
        end: number;
        nameArgument: string;
        params: string;
        bodyStart: number;
        bodyEnd: number;
      }
      const edits: FlattenEdit[] = [];
      const isEffectMember = (
        node: ts.CallExpression,
        method: string,
      ): boolean =>
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "Effect" &&
        node.expression.name.text === method;

      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isCallExpression(node.expression) &&
          isEffectMember(node.expression, "fn") &&
          node.expression.arguments.length === 1 &&
          node.arguments.length === 1 &&
          ts.isArrowFunction(node.arguments[0])
        ) {
          const arrow = node.arguments[0];
          if (
            arrow.type ||
            arrow.typeParameters?.length ||
            arrow.modifiers?.length
          ) {
            node.forEachChild(visit);
            return;
          }
          let genCall: ts.Expression | undefined;
          if (ts.isBlock(arrow.body)) {
            if (arrow.body.statements.length !== 1) {
              node.forEachChild(visit);
              return;
            }
            const statement = arrow.body.statements[0];
            if (!ts.isReturnStatement(statement) || !statement.expression) {
              node.forEachChild(visit);
              return;
            }
            genCall = statement.expression;
          } else {
            genCall = arrow.body;
          }
          if (
            !genCall ||
            !ts.isCallExpression(genCall) ||
            !isEffectMember(genCall, "gen") ||
            genCall.arguments.length !== 1
          ) {
            node.forEachChild(visit);
            return;
          }
          const generator = genCall.arguments[0];
          if (
            !ts.isFunctionExpression(generator) ||
            !generator.asteriskToken ||
            !ts.isBlock(generator.body)
          ) {
            node.forEachChild(visit);
            return;
          }
          const nameArgument =
            node.expression.arguments[0]?.getText(sourceFile);
          if (!nameArgument) {
            node.forEachChild(visit);
            return;
          }
          const params = arrow.parameters
            .map((parameter) => parameter.getText(sourceFile))
            .join(", ");
          edits.push({
            start: node.getStart(sourceFile),
            end: node.getEnd(),
            nameArgument,
            params,
            bodyStart: generator.body.getStart(sourceFile),
            bodyEnd: generator.body.getEnd(),
          });
          generator.body.forEachChild(visit);
          return;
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
          const body = dedentContinuation(
            render(edit.bodyStart, edit.bodyEnd),
            2,
          );
          text += `Effect.fn(${edit.nameArgument})(function* (${edit.params}) ${body})`;
          cursor = edit.end;
        }
        return text + typescript.slice(cursor, end);
      };
      return render(0, typescript.length);
    }) ?? typescript
  );
}
