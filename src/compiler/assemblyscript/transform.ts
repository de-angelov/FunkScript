import * as ts from "typescript71/ast";
import {
  tupleClassName,
  parseTupleElementTypeList,
} from "../../assemblyscript/types.js";
export function transformKernelSource(
  code: string,
  source: ts.SourceFile,
): {
  transformed: string;
  allTuples: Map<string, string[]>;
} {
  const replacements: { start: number; end: number; text: string }[] = [];
  const allTuples = new Map<string, string[]>();

  function recordTuple(elemTypes: string[]) {
    const name = tupleClassName(elemTypes);
    if (!allTuples.has(name)) {
      allTuples.set(name, elemTypes);
      for (const e of elemTypes) {
        const inner = parseTupleElementTypeList(e);
        if (inner) recordTuple(inner);
      }
    }
    return name;
  }

  const tupleVarTypes = new Map<string, string[]>();
  function preScan(node: ts.Node) {
    if (
      ts.isParameterDeclaration(node) &&
      node.type &&
      ts.isTupleTypeNode(node.type)
    ) {
      const elemTypes = node.type.elements.map((e) => e.getText(source).trim());
      tupleVarTypes.set(node.name.getText(source), elemTypes);
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.type &&
      ts.isTupleTypeNode(node.type)
    ) {
      const elemTypes = node.type.elements.map((e) => e.getText(source).trim());
      tupleVarTypes.set(node.name.getText(source), elemTypes);
    }
    node.forEachChild(preScan);
  }
  preScan(source);

  function scan(node: ts.Node) {
    if (ts.isTupleTypeNode(node)) {
      const elemTypes = node.elements.map((e) => e.getText(source).trim());
      const clsName = recordTuple(elemTypes);
      replacements.push({
        start: node.getStart(source),
        end: node.getEnd(),
        text: clsName,
      });
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isNumericLiteral(node.argumentExpression)
    ) {
      const exprText = node.expression.getText(source);
      if (tupleVarTypes.has(exprText)) {
        const idx = node.argumentExpression.text;
        replacements.push({
          start: node.getStart(source),
          end: node.getEnd(),
          text: `${exprText}._${idx}`,
        });
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      node.type &&
      ts.isTupleTypeNode(node.type)
    ) {
      if (node.initializer && ts.isArrayLiteralExpression(node.initializer)) {
        const elemTypes = node.type.elements.map((e) =>
          e.getText(source).trim(),
        );
        const clsName = recordTuple(elemTypes);
        replacements.push({
          start: node.initializer.getStart(source),
          end: node.initializer.getStart(source) + 1,
          text: `__fs_make_${clsName}(`,
        });
        replacements.push({
          start: node.initializer.getEnd() - 1,
          end: node.initializer.getEnd(),
          text: `)`,
        });
      }
    }
    if (
      ts.isReturnStatement(node) &&
      node.expression &&
      ts.isArrayLiteralExpression(node.expression)
    ) {
      let parent = node.parent;
      while (
        parent &&
        !ts.isFunctionDeclaration(parent) &&
        !ts.isArrowFunction(parent) &&
        !ts.isFunctionExpression(parent) &&
        !ts.isMethodDeclaration(parent)
      ) {
        parent = parent.parent;
      }
      if (parent && parent.type && ts.isTupleTypeNode(parent.type)) {
        const elemTypes = parent.type.elements.map((e) =>
          e.getText(source).trim(),
        );
        const clsName = recordTuple(elemTypes);
        replacements.push({
          start: node.expression.getStart(source),
          end: node.expression.getStart(source) + 1,
          text: `__fs_make_${clsName}(`,
        });
        replacements.push({
          start: node.expression.getEnd() - 1,
          end: node.expression.getEnd(),
          text: `)`,
        });
      }
    }
    if (
      ts.isArrowFunction(node) &&
      node.type &&
      ts.isTupleTypeNode(node.type) &&
      ts.isArrayLiteralExpression(node.body)
    ) {
      const elemTypes = node.type.elements.map((e) => e.getText(source).trim());
      const clsName = recordTuple(elemTypes);
      replacements.push({
        start: node.body.getStart(source),
        end: node.body.getStart(source) + 1,
        text: `__fs_make_${clsName}(`,
      });
      replacements.push({
        start: node.body.getEnd() - 1,
        end: node.body.getEnd(),
        text: `)`,
      });
    }
    node.forEachChild(scan);
  }

  scan(source);

  replacements.sort((a, b) => b.start - a.start);
  let transformed = code;
  for (const r of replacements) {
    transformed =
      transformed.slice(0, r.start) + r.text + transformed.slice(r.end);
  }
  return { transformed, allTuples };
}
