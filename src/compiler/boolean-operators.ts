import * as ts from "typescript71/ast";
import { TypeFlags, type Type } from "typescript71/sync";
import type { Program, RecordTypeNode, TypeNode } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { Emitter, type EmitterOptions } from "../emitter/emitter.js";
import { FunkScriptError } from "../errors.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";

function spanAtOffset(source: string, offset: number) {
  let line = 1;
  let column = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === "\n") {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  const pos = { offset, line, column };
  return { start: pos, end: pos };
}

/**
 * Enforce boolean-only operands for FunkScript `and` and `or` operators so
 * JavaScript truthiness fallbacks (e.g. `x or ""`) are rejected at compile time.
 */
export function validateBooleanOperators(
  ast: Program,
  source: string,
  context: {
    getNormalizedFilename(): string;
    getAuxiliarySources(): ReadonlyMap<string, string>;
  },
  importedRecordFunctions?: ReadonlyMap<string, ReadonlySet<number>>,
  importedRecordContracts?: ReadonlyMap<string, RecordTypeNode>,
  importedGenericDataSchemas?: ReadonlyMap<string, number>,
  importedIdentitySchemas?: ReadonlySet<string>,
  importedDataSchemas?: ReadonlySet<string>,
  importedNullishSchemas?: ReadonlyMap<string, ReadonlyMap<string, TypeNode>>,
  importedTaggedUnionVariants?: ReadonlyMap<string, ReadonlySet<string>>,
  pipelineFacts?: Pick<
    EmitterOptions,
    | "importedSchemaFields"
    | "pipelineCompanions"
    | "pipelineStageInputCompanions"
    | "stageResolutions"
    | "directCallResolutions"
    | "constructorCalls"
  >,
): void {
  let hasBoolOp = false;
  walkAst(ast, (node) => {
    if (
      node.kind === "BinaryExpression" &&
      (node.operator === "and" || node.operator === "or")
    ) {
      hasBoolOp = true;
    }
  });
  if (!hasBoolOp) return;

  const marked = new Emitter(ast, undefined, {
    ...pipelineFacts,
    allowAmbiguousPipeline: true,
    markBooleanOperands: true,
    importedRecordFunctions,
    importedRecordContracts,
    importedGenericDataSchemas,
    importedIdentitySchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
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

    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "__funkscriptBooleanOperand" &&
        node.arguments.length === 3 &&
        ts.isNumericLiteral(node.arguments[0]) &&
        ts.isStringLiteral(node.arguments[1])
      ) {
        const operand = node.arguments[2];
        const type = checker.getTypeAtLocation(operand);
        let definitelyBoolean = isDefinitelyBoolean(type);
        if (!definitelyBoolean && ts.isCallExpression(operand)) {
          const signature = checker.getResolvedSignature(operand);
          const predicate = signature
            ? checker.getTypePredicateOfSignature(signature)
            : undefined;
          if (predicate) definitelyBoolean = true;
        }
        if (!definitelyBoolean) {
          const operator = node.arguments[1].text;
          const received = checker.typeToString(type);
          throw new FunkScriptError(
            `Logical '${operator}' requires boolean operands; got '${received}'. Use 'match' for branching or 'Option' / 'Schema' for defaults.`,
            spanAtOffset(source, Number(node.arguments[0].text)),
          );
        }
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
  });
}
