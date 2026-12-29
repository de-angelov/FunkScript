import * as ts from "typescript71/ast";
import type { Checker } from "typescript71/sync";
import { COMPANION_IMPORT_SOURCE } from "./catalog.js";

// Bare stages are selected from the input type below, so they do not need
// every possible companion namespace in scope. Rewrite Effect's barrel
// imports in the checker-only source to module subpaths; loading `effect`
// pulls its entire export graph into the TypeScript program.
export const toCheckerSource = (marked: string): string => {
  const checkerMarked = marked.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*(["'])effect\2\s*;?/g,
    (_match, bindings: string) => {
      const namespaces: string[] = [];
      const remaining: string[] = [];
      for (const binding of bindings
        .split(",")
        .map((item: string) => item.trim())
        .filter(Boolean)) {
        const parsed =
          /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
            binding,
          );
        if (!parsed || (parsed[2] !== "pipe" && !/^[A-Z]/.test(parsed[2]))) {
          remaining.push(binding);
          continue;
        }
        const [, typeOnly, imported, local = imported] = parsed;
        const subpath =
          imported === "pipe"
            ? "effect/Function"
            : COMPANION_IMPORT_SOURCE[imported];
        if (subpath) {
          const spec =
            local === imported ? imported : `${imported} as ${local}`;
          namespaces.push(
            `import ${typeOnly ?? ""}{ ${spec} } from ${JSON.stringify(subpath)};`,
          );
        } else {
          namespaces.push(
            `import ${typeOnly ?? ""}* as ${local} from "effect/${imported}";`,
          );
        }
      }
      if (remaining.length)
        namespaces.push(`import { ${remaining.join(", ")} } from "effect";`);
      return namespaces.join("\n");
    },
  );
  return `declare const decode: any;
const __funkscriptPipelineSource = <T,>(_id: number, value: T): T => value;
const __funkscriptPipelineStage = <A, B>(_id: number, stage: (value: A) => B, input: A): B => stage(input);
const __funkscriptDirectCall = <T,>(_id: number, value: T): T => value;
const __funkscriptCodecReceiver = <T,>(_id: number, value: T): T => value;
const __funkscriptCallCallee = <T,>(_id: number, value: T): T => value;
${checkerMarked}`;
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
