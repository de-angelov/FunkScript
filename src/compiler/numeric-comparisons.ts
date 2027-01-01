import { spanAtOffset } from "./source-position.js";
import * as ts from "typescript71/ast";
import { TypeFlags, type Type } from "typescript71/sync";
import type { Span } from "../ast/types.js";
import { createElaboratedEmitter } from "./elaborate.js";
import type { OperatorValidation } from "./operator-validation.js";
import {
  getSharedParserApi,
  withTypeScript7Probe,
} from "./typescript7-probe.js";

class NumericComparisonError extends Error {
  constructor(
    message: string,
    readonly span: Span,
  ) {
    super(message);
    this.name = "NumericComparisonError";
  }
}

function comparisonHelper(operator: string): string {
  switch (operator) {
    case ">=":
      return "isGreaterThanOrEqualTo";
    case "<=":
      return "isLessThanOrEqualTo";
    case ">":
      return "isGreaterThan";
    default:
      return "isLessThan";
  }
}

function comparisonError(
  source: string,
  offset: number,
  operator: string,
  received: string,
): NumericComparisonError {
  const helper = comparisonHelper(operator);
  const suggestion =
    received === "string" || received.startsWith('"')
      ? `Order.${helper}(String.Order)(...)`
      : `Order.${helper}(...)(...)`;
  return new NumericComparisonError(
    `${operator} is only available for numbers; this operand has type ${received}. Use ${suggestion} or an explicit domain Order. See docs/syntax.md#42-equality-and-comparisons.`,
    spanAtOffset(source, offset),
  );
}

// A bare parameter in an expression-bodied arrow cannot be shadowed by a local.
function directPrimitive(value: ts.Expression, body: ts.Node) {
  if (ts.isNumericLiteral(value)) return "number";
  if (ts.isStringLiteral(value)) return "string";
  if (!ts.isIdentifier(value)) return undefined;
  while (body.parent && ts.isParenthesizedExpression(body.parent))
    body = body.parent;
  const arrow = body.parent;
  if (!arrow || !ts.isArrowFunction(arrow) || arrow.body !== body)
    return undefined;
  const matches = arrow.parameters.filter(
    (parameter) =>
      ts.isIdentifier(parameter.name) && parameter.name.text === value.text,
  );
  const parameter = matches[0];
  if (
    matches.length !== 1 ||
    !parameter ||
    !parameter.type ||
    parameter.questionToken ||
    parameter.initializer ||
    parameter.dotDotDotToken
  )
    return undefined;
  if (parameter.type.kind === ts.SyntaxKind.NumberKeyword) return "number";
  if (parameter.type.kind === ts.SyntaxKind.StringKeyword) return "string";
  return undefined;
}

/** Handle direct comparisons of numeric literals and explicitly typed primitive parameters. */
function checkDirectParameters(generated: string, source: string): boolean {
  const retained = getSharedParserApi().createSourceFile(
    "numeric-fast-path.ts",
    generated,
  );
  const file = retained.sourceFile;
  try {
    if (
      file.flags &
      (ts.NodeFlags.ThisNodeHasError |
        ts.NodeFlags.ThisNodeOrAnySubNodesHasError)
    )
      return false;
    let count = 0;
    let unresolved = false;
    let firstError: NumericComparisonError | undefined;
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "__funkscriptNumericOperand" &&
        node.arguments.length === 3
      ) {
        count++;
        const [offset, operator, value] = node.arguments;
        const binary = node.parent;
        if (
          !offset ||
          !operator ||
          !value ||
          !ts.isNumericLiteral(offset) ||
          !ts.isStringLiteral(operator)
        ) {
          unresolved = true;
        } else if (
          !ts.isBinaryExpression(binary) ||
          (binary.left !== node && binary.right !== node)
        ) {
          unresolved = true;
        } else {
          const kind = directPrimitive(value, binary);
          if (!kind || ts.isStringLiteral(value)) unresolved = true;
          else if (kind === "string" && !firstError) {
            firstError = comparisonError(
              source,
              Number(offset.text),
              operator.text,
              kind,
            );
          }
        }
      }
      node.forEachChild(visit);
    };
    visit(file);
    if (!count || unresolved) return false;
    if (firstError) throw firstError;
    return true;
  } finally {
    retained.dispose();
  }
}

/**
 * Native relational operators deliberately have a much narrower domain than
 * JavaScript: both operands must be proven numbers. This keeps string,
 * locale, and domain ordering explicit through Effect's Order API.
 */
export function validateNumericComparisons({
  ast,
  source,
  context,
  facts,
}: OperatorValidation): void {
  const marked = createElaboratedEmitter(ast, undefined, {
    ...facts,
    allowAmbiguousPipeline: true,
    markNumericComparisonOperands: true,
  }).emit();
  if (!marked.includes("__funkscriptNumericOperand(")) return;

  const generated = `const __funkscriptNumericOperand = <T,>(_offset: number, _operator: string, value: T): T => value;\n${marked}`;
  if (checkDirectParameters(generated, source)) return;
  withTypeScript7Probe(context, generated, (sourceFile, checker) => {
    const isDefinitelyNumber = (type: Type): boolean => {
      if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
        return false;
      if (type.isUnionType()) return type.getTypes().every(isDefinitelyNumber);
      if (type.flags & TypeFlags.TypeParameter) {
        const constraint = checker.getBaseConstraintOfType(type);
        return (
          constraint !== undefined &&
          constraint.id !== type.id &&
          isDefinitelyNumber(constraint)
        );
      }
      return Boolean(type.flags & TypeFlags.NumberLike);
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
        node.expression.text === "__funkscriptNumericOperand" &&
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
      const site = sites[i]!;
      const type = types[i]!;
      if (!isDefinitelyNumber(type)) {
        const received = checker.typeToString(type);
        throw comparisonError(source, site.offset, site.operator, received);
      }
    }
  });
}
