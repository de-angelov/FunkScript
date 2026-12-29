import * as ts from "typescript71/ast";
import type { Checker } from "typescript71/sync";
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

export function indexProbe(
  sourceFile: ts.SourceFile,
  checker: Checker,
  schemaCodecMembers: Set<number>,
) {
  const pipelineSourceNodes = new Map<number, ts.CallExpression>();
  const pipelineStageNodes = new Map<number, ts.CallExpression>();
  const directCallNodes = new Map<number, ts.CallExpression>();
  const callCalleeNodes = new Map<number, ts.CallExpression>();
  const visitNodes = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (
        node.expression.text === "__funkscriptPipelineSource" &&
        node.arguments.length === 2 &&
        ts.isNumericLiteral(node.arguments[0])
      ) {
        pipelineSourceNodes.set(Number(node.arguments[0].text), node);
      } else if (
        node.expression.text === "__funkscriptPipelineStage" &&
        node.arguments.length >= 2 &&
        ts.isNumericLiteral(node.arguments[0])
      ) {
        pipelineStageNodes.set(Number(node.arguments[0].text), node);
      } else if (
        node.expression.text === "__funkscriptDirectCall" &&
        node.arguments.length === 2 &&
        ts.isNumericLiteral(node.arguments[0])
      ) {
        directCallNodes.set(Number(node.arguments[0].text), node);
      } else if (
        node.expression.text === "__funkscriptCallCallee" &&
        node.arguments.length === 2 &&
        ts.isNumericLiteral(node.arguments[0])
      ) {
        callCalleeNodes.set(Number(node.arguments[0].text), node);
      } else if (
        node.expression.text === "__funkscriptCodecReceiver" &&
        node.arguments.length === 2 &&
        ts.isNumericLiteral(node.arguments[0])
      ) {
        const type = checker.getTypeAtLocation(node.arguments[1]);
        if (checker.getPropertyOfType(type, "~effect/Schema/Schema"))
          schemaCodecMembers.add(Number(node.arguments[0].text));
      }
    }
    node.forEachChild(visitNodes);
  };
  visitNodes(sourceFile);

  return {
    pipelineSourceNodes,
    pipelineStageNodes,
    directCallNodes,
    callCalleeNodes,
  };
}
