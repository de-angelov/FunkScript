import * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import type { Program, RecordTypeNode, Span, TypeNode } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { Emitter, type EmitterOptions } from "../emitter/emitter.js";
import { withTypeScript7Probe } from "./typescript7-probe.js";
import { ASYNC_STRING_INTERPOLATION_GUIDANCE } from "./syntax-guidance.js";

class StringConversionError extends Error {
  constructor(
    message: string,
    readonly span: Span,
  ) {
    super(message);
    this.name = "StringConversionError";
  }
}

function spanAtOffset(source: string, offset: number): Span {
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

type PrimitiveKind = "string" | "number" | "boolean";

function primitiveKinds(
  type: Type,
  checker: Checker,
  seen: Set<number> = new Set(),
): Set<PrimitiveKind> | undefined {
  if (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never))
    return undefined;
  if (type.flags & TypeFlags.StringLike) return new Set(["string"]);
  if (type.flags & TypeFlags.NumberLike) return new Set(["number"]);
  if (type.flags & TypeFlags.BooleanLike) return new Set(["boolean"]);
  if (type.flags & TypeFlags.TypeParameter) {
    const constraint = checker.getBaseConstraintOfType(type);
    if (!constraint || constraint.id === type.id) return undefined;
    if (seen.has(type.id)) return undefined;
    seen.add(type.id);
    return primitiveKinds(constraint, checker, seen);
  }
  if (type.isUnionType()) {
    const result = new Set<PrimitiveKind>();
    for (const member of type.getTypes()) {
      const kinds = primitiveKinds(member, checker, seen);
      if (!kinds) return undefined;
      for (const kind of kinds) result.add(kind);
    }
    return result.size > 0 ? result : undefined;
  }
  if (type.isIntersectionType()) {
    const result = new Set<PrimitiveKind>();
    for (const member of type.getTypes()) {
      const kinds = primitiveKinds(member, checker, seen);
      if (!kinds) continue;
      for (const kind of kinds) result.add(kind);
    }
    // Branded primitives are intersections such as string & Brand<"User">.
    return result.size === 1 ? result : undefined;
  }
  return undefined;
}

function isDynamic(type: Type): boolean {
  return Boolean(
    type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never),
  );
}

function interpolatableKind(type: Type, checker: Checker): boolean {
  return (
    Boolean(type.flags & (TypeFlags.Any | TypeFlags.Never)) ||
    primitiveKinds(type, checker) !== undefined
  );
}

function singleKind(
  type: Type,
  checker: Checker,
): PrimitiveKind | "dynamic" | undefined {
  if (isDynamic(type)) return "dynamic";
  const kinds = primitiveKinds(type, checker);
  if (!kinds || kinds.size !== 1) return undefined;
  return [...kinds][0];
}

function interpolationError(
  source: string,
  offset: number,
  received: string,
  asynchronousString: boolean,
): StringConversionError {
  const guidance = asynchronousString
    ? ASYNC_STRING_INTERPOLATION_GUIDANCE
    : "Interpolate a primitive field or format the value explicitly.";
  return new StringConversionError(
    `String interpolation requires a String, Number, or Boolean value; got ${received}. ${guidance} See docs/syntax.md#4-operators.`,
    spanAtOffset(source, offset),
  );
}

function plusError(
  source: string,
  offset: number,
  received: string,
): StringConversionError {
  return new StringConversionError(
    `Operator '+' adds numbers or joins strings; got ${received}. Convert values explicitly or use string interpolation. See docs/syntax.md#4-operators.`,
    spanAtOffset(source, offset),
  );
}

/**
 * Reject implicit string coercion of composite values in interpolation and `+`.
 * String/Number/Boolean (including branded primitives and literal unions) remain
 * convenient, while objects, arrays, Options, unknown values and nullish values
 * require an explicit conversion or field access.
 */
export function validateStringConversions(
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
  let hasConversion = false;
  walkAst(ast, (node) => {
    if (hasConversion) return false;
    if (
      (node.kind === "StringLiteral" || node.kind === "TemplateLiteral") &&
      node.parts.some((part) => part.kind === "StringInterpolationPart")
    ) {
      hasConversion = true;
    } else if (node.kind === "BinaryExpression" && node.operator === "+") {
      hasConversion = true;
    }
  });
  if (!hasConversion) return;

  const marked = new Emitter(ast, undefined, {
    ...pipelineFacts,
    allowAmbiguousPipeline: true,
    markStringConversions: true,
    importedRecordFunctions,
    importedRecordContracts,
    importedGenericDataSchemas,
    importedIdentitySchemas,
    importedDataSchemas,
    importedNullishSchemas,
    importedTaggedUnionVariants,
  }).emit();
  if (!marked.includes("__funkscriptStringOperand(")) return;

  const generated = `const __funkscriptStringOperand = <T,>(_offset: number, _kind: string, value: T): T => value;\n${marked}`;
  withTypeScript7Probe(context, generated, (sourceFile, checker) => {
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "__funkscriptStringOperand" &&
        node.arguments.length === 3 &&
        ts.isNumericLiteral(node.arguments[0]) &&
        ts.isStringLiteral(node.arguments[1])
      ) {
        const offset = Number(node.arguments[0].text);
        const kind = node.arguments[1].text;
        if (kind === "interpolation") {
          const type = checker.getTypeAtLocation(node.arguments[2]);
          if (!interpolatableKind(type, checker)) {
            const awaited = checker.getAwaitedType(type);
            throw interpolationError(
              source,
              offset,
              checker.typeToString(type),
              awaited !== undefined &&
                awaited.id !== type.id &&
                singleKind(awaited, checker) === "string",
            );
          }
        } else if (kind === "+") {
          const binary = node.parent;
          if (
            ts.isBinaryExpression(binary) &&
            binary.operatorToken.kind === ts.SyntaxKind.PlusToken &&
            binary.left === node
          ) {
            const leftType = checker.getTypeAtLocation(binary.left);
            const rightType = checker.getTypeAtLocation(binary.right);
            const leftKind = singleKind(leftType, checker);
            const rightKind = singleKind(rightType, checker);
            if (!leftKind || !rightKind) {
              throw plusError(
                source,
                offset,
                `${checker.typeToString(leftType)} + ${checker.typeToString(rightType)}`,
              );
            }
            if (leftKind !== "dynamic" && rightKind !== "dynamic") {
              const sameKindStrings =
                leftKind === "string" && rightKind === "string";
              const numeric = leftKind === "number" && rightKind === "number";
              if (!numeric && !sameKindStrings) {
                throw plusError(
                  source,
                  offset,
                  `${checker.typeToString(leftType)} + ${checker.typeToString(rightType)}`,
                );
              }
            }
          }
        }
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
  });
}
