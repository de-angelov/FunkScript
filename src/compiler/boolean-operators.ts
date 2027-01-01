import { spanAtOffset } from "./source-position.js";
import * as ts from "typescript71/ast";
import { TypeFlags, type Type } from "typescript71/sync";
import { FunkScriptError } from "../errors.js";
import { createElaboratedEmitter } from "./elaborate.js";
import type { OperatorValidation } from "./operator-validation.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";

/**
 * Enforce boolean-only operands for FunkScript `and` and `or` operators so
 * JavaScript truthiness fallbacks (e.g. `x or ""`) are rejected at compile time.
 */
export function validateBooleanOperators({
  ast,
  source,
  context,
  facts,
}: OperatorValidation): void {
  const marked = createElaboratedEmitter(ast, undefined, {
    ...facts,
    allowAmbiguousPipeline: true,
    markBooleanOperands: true,
  }).emit();
  if (!marked.includes("__funkscriptBooleanOperand(")) return;

  const generated = `const __funkscriptBooleanOperand = <T,>(_offset: number, _operator: string, value: T): T => value;\n${marked}`;
  withTypeScript7Probe(context, generated, (sourceFile, checker) => {
    const isDefinitelyBoolean = (type: Type): boolean => {
      if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
        return false;
      if (type.isUnionType()) return type.getTypes().every(isDefinitelyBoolean);
      if (type.flags & TypeFlags.TypeParameter) {
        const constraint = checker.getBaseConstraintOfType(type);
        return (
          constraint !== undefined &&
          constraint.id !== type.id &&
          isDefinitelyBoolean(constraint)
        );
      }
      return Boolean(type.flags & TypeFlags.BooleanLike);
    };

    const sites: Array<{
      offset: number;
      operator: string;
      operand: ts.Expression;
    }> = [];
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "__funkscriptBooleanOperand" &&
        node.arguments.length === 3
      ) {
        const arg0 = node.arguments[0];
        const arg1 = node.arguments[1];
        const operand = node.arguments[2];
        if (
          arg0 &&
          arg1 &&
          operand &&
          ts.isNumericLiteral(arg0) &&
          ts.isStringLiteral(arg1)
        ) {
          sites.push({
            offset: Number(arg0.text),
            operator: arg1.text,
            operand,
          });
        }
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
    if (sites.length === 0) return;
    const types = checker.getTypeAtLocation(sites.map((s) => s.operand));
    for (let i = 0; i < sites.length; i++) {
      const { offset, operator, operand } = sites[i]!;
      const type = types[i]!;
      let definitelyBoolean = isDefinitelyBoolean(type);
      if (!definitelyBoolean && ts.isCallExpression(operand)) {
        const signature = checker.getResolvedSignature(operand);
        const predicate = signature
          ? checker.getTypePredicateOfSignature(signature)
          : undefined;
        if (predicate) definitelyBoolean = true;
      }
      if (!definitelyBoolean) {
        const received = checker.typeToString(type);
        throw new FunkScriptError(
          `Logical '${operator}' requires boolean operands; got '${received}'. Use 'match' for branching or 'Option' / 'Schema' for defaults.`,
          spanAtOffset(source, offset),
        );
      }
    }
  });
}
