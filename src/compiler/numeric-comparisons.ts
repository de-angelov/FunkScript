import * as ts from "typescript71/ast";
import { API, TypeFlags, type Type } from "typescript71/sync";
import { type Program, type RecordTypeNode, type Span } from "../ast/types.js";
import { Emitter, type EmitterOptions } from "../emitter/emitter.js";
import { type TypeScriptCompilationContext } from "./typescript-context.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";

// Reuse the native parser across the fast-path probes in a process. The API
// unrefs its child; each retained syntax tree is released after inspection.
let fastParser: API | undefined;

class NumericComparisonError extends Error {
  constructor(
    message: string,
    readonly span: Span,
  ) {
    super(message);
    this.name = "NumericComparisonError";
  }
}

function spanAtOffset(source: string, offset: number): Span {
  const prefix = source.slice(0, offset);
  const lines = prefix.split(/\r?\n/);
  const position = {
    offset,
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  };
  return { start: position, end: position };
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
  fastParser ??= new API();
  const retained = fastParser.createSourceFile(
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
        if (!ts.isNumericLiteral(offset) || !ts.isStringLiteral(operator)) {
          unresolved = true;
        } else if (operator.text === "+" && ts.isBinaryExpression(value)) {
          const left = directPrimitive(value.left, node);
          const right = directPrimitive(value.right, node);
          if (!left || left !== right) unresolved = true;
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
export function validateNumericComparisons(
  ast: Program,
  source: string,
  context: TypeScriptCompilationContext,
  importedRecordFunctions?: ReadonlyMap<string, ReadonlySet<number>>,
  importedRecordContracts?: ReadonlyMap<string, RecordTypeNode>,
  importedGenericDataSchemas?: ReadonlyMap<string, number>,
  importedIdentitySchemas?: ReadonlySet<string>,
  importedDataSchemas?: ReadonlySet<string>,
  importedNullishSchemas?: ReadonlyMap<
    string,
    ReadonlyMap<string, import("../ast/types.js").TypeNode>
  >,
  importedTaggedUnionVariants?: ReadonlyMap<string, ReadonlySet<string>>,
  pipelineFacts?: Pick<
    EmitterOptions,
    | "pipelineCompanions"
    | "pipelineStageInputCompanions"
    | "stageResolutions"
    | "directCallResolutions"
    | "constructorCalls"
  >,
): void {
  const marked = new Emitter(ast, undefined, {
    ...pipelineFacts,
    allowAmbiguousPipeline: true,
    markNumericComparisonOperands: true,
    importedRecordFunctions,
    importedRecordContracts,
    importedGenericDataSchemas,
    importedIdentitySchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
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

    const stringKind = (type: Type): "string" | "other" | "unknown" => {
      if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
        return "unknown";
      if (type.isUnionType()) {
        const kinds = new Set(type.getTypes().map(stringKind));
        if (kinds.has("unknown")) return "unknown";
        if (kinds.size > 1) return "other";
        return kinds.has("string") ? "string" : "other";
      }
      if (
        type.isIntersectionType() &&
        type.getTypes().some((t) => stringKind(t) === "string")
      )
        return "string";
      if (type.flags & TypeFlags.TypeParameter) {
        const base = checker.getBaseConstraintOfType(type);
        return base && base.id !== type.id ? stringKind(base) : "unknown";
      }
      return type.flags & TypeFlags.StringLike ? "string" : "other";
    };

    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "__funkscriptNumericOperand" &&
        node.arguments.length === 3 &&
        ts.isNumericLiteral(node.arguments[0]) &&
        ts.isStringLiteral(node.arguments[1])
      ) {
        const operand = node.arguments[2];
        if (node.arguments[1].text === "+" && ts.isBinaryExpression(operand)) {
          const left = checker.getTypeAtLocation(operand.left);
          const right = checker.getTypeAtLocation(operand.right);
          const a = stringKind(left);
          const b = stringKind(right);
          if (
            (a === "string" && b === "other") ||
            (a === "other" && b === "string")
          ) {
            throw new NumericComparisonError(
              `Cannot mix ${checker.typeToString(left)} and ${checker.typeToString(right)} with '+'. Use string interpolation for text or parse the number first.`,
              spanAtOffset(source, Number(node.arguments[0].text)),
            );
          }
          operand.forEachChild(visit);
          return;
        }
        const type = checker.getTypeAtLocation(operand);
        if (!isDefinitelyNumber(type)) {
          const operator = node.arguments[1].text;
          const received = checker.typeToString(type);
          throw comparisonError(
            source,
            Number(node.arguments[0].text),
            operator,
            received,
          );
        }
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
  });
}
