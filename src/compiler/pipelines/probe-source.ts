import * as ts from "typescript71/ast";
import {
  TypeFlags,
  type API,
  type Checker,
  type Type,
} from "typescript71/sync";
// The emitter has already lowered Effect imports. Treat its output as opaque
// so strings, comments and embedded TypeScript retain their original text.
export const toCheckerSource = (marked: string): string => {
  return `declare const decode: any;
const __funkscriptPipelineSource = <T,>(_id: number, value: T): T => value;
const __funkscriptPipelineStage = <A, B>(_id: number, stage: (value: A) => B, input: A): B => stage(input);
const __funkscriptDirectCall = <T,>(_id: number, value: T): T => value;
const __funkscriptCodecReceiver = <T,>(_id: number, value: T): T => value;
const __funkscriptCallCallee = <T,>(_id: number, value: T): T => value;
${marked}`;
};

const NON_SCHEMA_PRIMITIVE_FLAGS =
  TypeFlags.StringLike |
  TypeFlags.NumberLike |
  TypeFlags.BooleanLike |
  TypeFlags.BigIntLike |
  TypeFlags.ESSymbolLike |
  TypeFlags.Null |
  TypeFlags.Undefined |
  TypeFlags.Void |
  TypeFlags.Never |
  TypeFlags.Any |
  TypeFlags.Unknown;

export function indexProbe(
  sourceFile: ts.SourceFile,
  checker: Checker,
  schemaCodecMembers: Set<number>,
  api?: API,
) {
  const pipelineSourceNodes = new Map<number, ts.CallExpression>();
  const pipelineStageNodes = new Map<number, ts.CallExpression>();
  const directCallNodes = new Map<number, ts.CallExpression>();
  const callCalleeNodes = new Map<number, ts.CallExpression>();
  const codecCandidates: Array<{ offset: number; node: ts.Expression }> = [];
  const visitNodes = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const arg0 = node.arguments[0];
      const arg1 = node.arguments[1];
      if (!arg0 || !ts.isNumericLiteral(arg0)) {
        node.forEachChild(visitNodes);
        return;
      }
      if (
        node.expression.text === "__funkscriptPipelineSource" &&
        node.arguments.length === 2
      ) {
        pipelineSourceNodes.set(Number(arg0.text), node);
      } else if (
        node.expression.text === "__funkscriptPipelineStage" &&
        node.arguments.length >= 2
      ) {
        pipelineStageNodes.set(Number(arg0.text), node);
      } else if (
        node.expression.text === "__funkscriptDirectCall" &&
        node.arguments.length === 2
      ) {
        directCallNodes.set(Number(arg0.text), node);
      } else if (
        node.expression.text === "__funkscriptCallCallee" &&
        node.arguments.length === 2
      ) {
        callCalleeNodes.set(Number(arg0.text), node);
      } else if (
        node.expression.text === "__funkscriptCodecReceiver" &&
        node.arguments.length === 2 &&
        arg1
      ) {
        codecCandidates.push({ offset: Number(arg0.text), node: arg1 });
      }
    }
    node.forEachChild(visitNodes);
  };
  visitNodes(sourceFile);

  if (codecCandidates.length > 0) {
    const types = checker.getTypeAtLocation(
      codecCandidates.map((item) => item.node),
    );
    const uniqueTypes: Type[] = [];
    const seen = new Set<number>();
    for (const type of types) {
      if (seen.has(type.id) || Boolean(type.flags & NON_SCHEMA_PRIMITIVE_FLAGS))
        continue;
      seen.add(type.id);
      uniqueTypes.push(type);
    }
    const isSchemaById = new Map<number, boolean>();
    if (uniqueTypes.length > 0) {
      if (api) {
        const props = api.batch(
          ...uniqueTypes.map((t) =>
            checker.getPropertyOfType.gen(t, "~effect/Schema/Schema"),
          ),
        );
        for (let i = 0; i < uniqueTypes.length; i++) {
          isSchemaById.set(uniqueTypes[i]!.id, Boolean(props[i]));
        }
      } else {
        for (const t of uniqueTypes) {
          isSchemaById.set(
            t.id,
            Boolean(checker.getPropertyOfType(t, "~effect/Schema/Schema")),
          );
        }
      }
    }
    for (let i = 0; i < codecCandidates.length; i++) {
      if (isSchemaById.get(types[i]!.id)) {
        schemaCodecMembers.add(codecCandidates[i]!.offset);
      }
    }
  }

  return {
    pipelineSourceNodes,
    pipelineStageNodes,
    directCallNodes,
    callCalleeNodes,
  };
}
