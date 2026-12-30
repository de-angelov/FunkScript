import {
  type BinaryExpression,
  type Expression,
  type UnaryExpression,
} from "../ast/types.js";
import { FunkScriptError } from "../errors.js";
import type { Emitter } from "./emitter.js";
import type { ExpressionTools } from "./context.js";
type Context = Pick<Emitter, "emitExpression" | "isPrimitive" | "options">;
type Tools = Pick<
  ExpressionTools,
  "effectImports" | "requireReferenceEquality"
>;
export function emitBinaryExpression(
  ctx: Context,
  tools: Tools,
  expr: BinaryExpression,
): string {
  const precedence = (operator: string): number => {
    switch (operator) {
      case "or":
        return 2;
      case "and":
        return 3;
      case "#=":
      case "#!":
      case "@=":
      case "@!":
        return 4;
      case "<":
      case "<=":
      case ">":
      case ">=":
        return 5;
      case "+":
      case "-":
        return 6;
      case "*":
      case "/":
      case "%":
        return 7;
      case "**":
        return 8;
      default:
        return 6;
    }
  };
  const parentPrecedence = precedence(expr.operator);
  const emitOperand = (
    operand: Expression,
    side: "left" | "right",
    parenthesize: boolean,
  ): string => {
    let emitted = ctx.emitExpression(operand);
    if (operand.kind === "FunctionExpression") emitted = `(${emitted})`;
    if (
      parenthesize &&
      expr.operator === "**" &&
      side === "left" &&
      operand.kind === "UnaryExpression"
    ) {
      emitted = `(${emitted})`;
    }
    if (parenthesize && operand.kind === "BinaryExpression") {
      const childPrecedence = precedence(operand.operator);
      const samePrecedenceNeedsParens =
        childPrecedence === parentPrecedence &&
        (expr.operator === "**" ? side === "left" : side === "right");
      if (childPrecedence < parentPrecedence || samePrecedenceNeedsParens) {
        emitted = `(${emitted})`;
      }
    }
    return emitted;
  };
  const markBoolean = (operand: Expression, emitted: string) =>
    ctx.options.markBooleanOperands
      ? `__funkscriptBooleanOperand(${operand.span.start.offset}, ${JSON.stringify(expr.operator)}, ${emitted})`
      : emitted;
  // Calls and primitive equality do not need grouping; operators do.
  switch (expr.operator) {
    case "+": {
      const literalKind = (node: Expression) => {
        if (node.kind === "StringLiteral" || node.kind === "TemplateLiteral")
          return "string";
        if (
          node.kind === "NumberLiteral" ||
          (node.kind === "UnaryExpression" && node.operator === "-")
        )
          return "number";
        if (node.kind === "BooleanLiteral") return "boolean";
        return undefined;
      };
      const a = literalKind(expr.left);
      const b = literalKind(expr.right);
      if (a && b && a !== b && (a === "string" || b === "string")) {
        throw new FunkScriptError(
          "Cannot mix a string and a non-string with '+'. Use string interpolation for text or parse the number first.",
          expr.span,
        );
      }
      const left = emitOperand(expr.left, "left", true);
      const right = emitOperand(expr.right, "right", true);
      if (ctx.options.guardAddition)
        return `__funkscriptAdd(${left}, ${right})`;
      if (ctx.options.markStringConversions) {
        const offset = expr.span.start.offset;
        return `__funkscriptStringOperand(${offset}, "+", ${left}) + __funkscriptStringOperand(${offset}, "+", ${right})`;
      }
      return `${left} + ${right}`;
    }
    case "and":
      return `${markBoolean(expr.left, emitOperand(expr.left, "left", true))} && ${markBoolean(expr.right, emitOperand(expr.right, "right", true))}`;
    case "or":
      return `${markBoolean(expr.left, emitOperand(expr.left, "left", true))} || ${markBoolean(expr.right, emitOperand(expr.right, "right", true))}`;
    case "@=":
      if (ctx.isPrimitive(expr.left) || ctx.isPrimitive(expr.right)) {
        throw new FunkScriptError(
          `Reference identity operator '@=' cannot be used with primitive values; use '#=' or '#!' for value equality`,
          expr.span,
        );
      }
      tools.requireReferenceEquality();
      return `referenceEquals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)})`;
    case "@!":
      if (ctx.isPrimitive(expr.left) || ctx.isPrimitive(expr.right)) {
        throw new FunkScriptError(
          `Reference identity operator '@!' cannot be used with primitive values; use '#=' or '#!' for value equality`,
          expr.span,
        );
      }
      tools.requireReferenceEquality();
      return `(!referenceEquals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)}))`;
    case "#=":
      if (ctx.isPrimitive(expr.left) || ctx.isPrimitive(expr.right)) {
        return `${emitOperand(expr.left, "left", true)} === ${emitOperand(expr.right, "right", true)}`;
      }
      tools.effectImports.add("Equal");
      return `Equal.equals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)})`;
    case "#!":
      if (ctx.isPrimitive(expr.left) || ctx.isPrimitive(expr.right)) {
        return `${emitOperand(expr.left, "left", true)} !== ${emitOperand(expr.right, "right", true)}`;
      }
      tools.effectImports.add("Equal");
      return `(!Equal.equals(${emitOperand(expr.left, "left", false)}, ${emitOperand(expr.right, "right", false)}))`;
    case "<":
    case "<=":
    case ">":
    case ">=": {
      const left = emitOperand(expr.left, "left", true);
      const right = emitOperand(expr.right, "right", true);
      if (!ctx.options.markNumericComparisonOperands) {
        return `${left} ${expr.operator} ${right}`;
      }
      const mark = (operand: string, offset: number) =>
        `__funkscriptNumericOperand(${offset}, ${JSON.stringify(expr.operator)}, ${operand})`;
      return `${mark(left, expr.left.span.start.offset)} ${expr.operator} ${mark(right, expr.right.span.start.offset)}`;
    }
    default: {
      const left = emitOperand(expr.left, "left", true);
      const right = emitOperand(expr.right, "right", true);
      return `${left} ${expr.operator} ${right}`;
    }
  }
}

export function emitUnaryExpression(
  ctx: Context,
  expr: UnaryExpression,
): string {
  let arg = ctx.emitExpression(expr.argument);
  if (
    expr.argument.kind === "BinaryExpression" ||
    (expr.operator === "-" && expr.argument.kind === "UnaryExpression")
  ) {
    arg = `(${arg})`;
  }
  return `${expr.operator === "not" ? "!" : "-"}${arg}`;
}
