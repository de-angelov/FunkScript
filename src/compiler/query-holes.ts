import * as ts from "typescript71/ast";
import { TypeFlags, type Checker, type Type } from "typescript71/sync";
import type { Program, TypedHole } from "../ast/types.js";
import { walkAst } from "../ast/walk.js";
import { getEffectTypeArguments, formatType } from "./query-helpers.js";
import type { QueriedHole, TsHoleMatch } from "./query-types.js";

function collectAstTypedHoles(ast: Program): TypedHole[] {
  const holes: TypedHole[] = [];
  walkAst(ast, (node) => {
    if (node.kind === "TypedHole") {
      holes.push(node);
      return false;
    }
  });
  return holes;
}

function extractTypedHoleCallMessage(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node) || node.arguments.length !== 0) {
    return undefined;
  }
  if (!ts.isParenthesizedExpression(node.expression)) {
    return undefined;
  }
  const arrow = node.expression.expression;
  if (!ts.isArrowFunction(arrow) || arrow.parameters.length !== 0) {
    return undefined;
  }
  if (!ts.isBlock(arrow.body) || arrow.body.statements.length !== 1) {
    return undefined;
  }
  const stmt = arrow.body.statements[0];
  if (!stmt || !ts.isThrowStatement(stmt) || !stmt.expression) {
    return undefined;
  }
  if (!ts.isNewExpression(stmt.expression)) {
    return undefined;
  }
  const ctor = stmt.expression.expression;
  if (!ts.isIdentifier(ctor) || ctor.text !== "Error") {
    return undefined;
  }
  const args = stmt.expression.arguments;
  const firstArg = args?.[0];
  if (
    !args ||
    args.length !== 1 ||
    !firstArg ||
    !ts.isStringLiteral(firstArg)
  ) {
    return undefined;
  }
  const prefix = "Typed hole reached: ";
  if (!firstArg.text.startsWith(prefix)) {
    return undefined;
  }
  return firstArg.text.slice(prefix.length);
}

function collectTsHoleCalls(sourceFile: ts.SourceFile): TsHoleMatch[] {
  const matches: TsHoleMatch[] = [];

  const visit = (node: ts.Node): void => {
    const rawMessage = extractTypedHoleCallMessage(node);
    if (rawMessage !== undefined) {
      matches.push({ call: node as ts.CallExpression, rawMessage });
      return;
    }
    node.forEachChild(visit);
  };

  visit(sourceFile);
  return matches;
}

function findEnclosingOuterFunctionReturnType(
  node: ts.Node,
  checker: Checker,
): Type | undefined {
  let cur: ts.Node | undefined = node.parent;
  while (cur) {
    if (ts.isFunctionLikeDeclaration(cur) && cur.type) {
      return checker.getTypeFromTypeNode(cur.type);
    }
    if (ts.isVariableDeclaration(cur) && cur.type) {
      return checker.getTypeFromTypeNode(cur.type);
    }
    cur = cur.parent;
  }
  return undefined;
}

function unwrapEffectSuccessFromOuterCall(
  effectCall: ts.CallExpression,
  checker: Checker,
): Type | undefined {
  let outerCall: ts.CallExpression = effectCall;
  if (
    ts.isCallExpression(outerCall.parent) &&
    outerCall.parent.expression.getText().endsWith("Effect.scoped")
  ) {
    outerCall = outerCall.parent;
  }

  const contextual = checker.getContextualType(outerCall);
  const candidate =
    contextual ?? findEnclosingOuterFunctionReturnType(outerCall, checker);
  return candidate
    ? getEffectTypeArguments(candidate, checker)?.[0]
    : undefined;
}

function unwrapEffectSuccessIfReturnInEffectGen(
  holeCall: ts.CallExpression,
  checker: Checker,
): Type | undefined {
  if (ts.isArrowFunction(holeCall.parent)) {
    const parentCall = holeCall.parent.parent;
    if (
      ts.isCallExpression(parentCall) &&
      parentCall.expression.getText().endsWith("Effect.map")
    ) {
      return unwrapEffectSuccessFromOuterCall(parentCall, checker);
    }
  }

  if (!ts.isReturnStatement(holeCall.parent)) {
    return undefined;
  }
  let genFn: ts.Node | undefined = holeCall.parent.parent;
  while (genFn && !ts.isFunctionLikeDeclaration(genFn)) {
    genFn = genFn.parent;
  }
  if (!genFn || !ts.isCallExpression(genFn.parent)) {
    return undefined;
  }
  const effectCall = genFn.parent;
  const calleeText = effectCall.expression.getText();
  if (
    !calleeText.endsWith("Effect.gen") &&
    calleeText !== "gen" &&
    !calleeText.endsWith("Effect.map")
  ) {
    return undefined;
  }

  return unwrapEffectSuccessFromOuterCall(effectCall, checker);
}

function unwrapMatchChainExpectedType(
  holeCall: ts.CallExpression,
  checker: Checker,
): Type | undefined {
  if (!ts.isArrowFunction(holeCall.parent)) {
    return undefined;
  }
  const armArrow = holeCall.parent;
  if (!ts.isCallExpression(armArrow.parent)) {
    return undefined;
  }
  let chainCall: ts.CallExpression = armArrow.parent;
  while (
    ts.isPropertyAccessExpression(chainCall.parent) &&
    ts.isCallExpression(chainCall.parent.parent)
  ) {
    chainCall = chainCall.parent.parent;
  }

  const chainCtx = checker.getContextualType(chainCall);
  if (chainCtx && (chainCtx.flags & TypeFlags.Never) === 0) {
    return chainCtx;
  }
  if (ts.isReturnStatement(chainCall.parent)) {
    return findEnclosingOuterFunctionReturnType(chainCall, checker);
  }
  return undefined;
}

function resolveHoleExpectedType(
  holeCall: ts.CallExpression,
  checker: Checker,
): string | undefined {
  const contextual = checker.getContextualType(holeCall);
  if (contextual && (contextual.flags & TypeFlags.Never) === 0) {
    return formatType(checker, contextual, holeCall);
  }

  const effectSuccess = unwrapEffectSuccessIfReturnInEffectGen(
    holeCall,
    checker,
  );
  if (effectSuccess && (effectSuccess.flags & TypeFlags.Never) === 0) {
    return formatType(checker, effectSuccess, holeCall);
  }

  const matchType = unwrapMatchChainExpectedType(holeCall, checker);
  if (matchType && (matchType.flags & TypeFlags.Never) === 0) {
    return formatType(checker, matchType, holeCall);
  }

  return undefined;
}

export function resolveFileHoles(
  ast: Program,
  funPath: string,
  sourceFile: ts.SourceFile,
  checker: Checker,
): QueriedHole[] {
  const astHoles = collectAstTypedHoles(ast);
  if (astHoles.length === 0) {
    return [];
  }

  const tsHoles = collectTsHoleCalls(sourceFile);
  const usedTsIndices = new Set<number>();
  const queriedHoles: QueriedHole[] = [];

  for (const astHole of astHoles) {
    const targetMsg = astHole.label || "???";
    let matchedIdx = tsHoles.findIndex(
      (h, idx) => !usedTsIndices.has(idx) && h.rawMessage === targetMsg,
    );
    if (matchedIdx === -1) {
      matchedIdx = tsHoles.findIndex((_, idx) => !usedTsIndices.has(idx));
    }

    let expectedType: string | undefined;
    const matchedHole = matchedIdx !== -1 ? tsHoles[matchedIdx] : undefined;
    if (matchedHole) {
      usedTsIndices.add(matchedIdx);
      expectedType = resolveHoleExpectedType(matchedHole.call, checker);
    }

    queriedHoles.push({
      file: funPath,
      line: astHole.span.start.line,
      column: astHole.span.start.column,
      ...(astHole.label !== undefined ? { message: astHole.label } : {}),
      ...(expectedType !== undefined ? { expectedType } : {}),
    });
  }

  return queriedHoles;
}
