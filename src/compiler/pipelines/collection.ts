import {
  type CallExpression,
  type Expression,
  type PipelineExpression,
} from "../../ast/types.js";
import { isAstNode } from "../../ast/walk.js";

export function unrollPipeline(expr: PipelineExpression): Expression[] {
  const chain: Expression[] = [];
  let curr: Expression = expr;
  while (curr.kind === "PipelineExpression") {
    chain.unshift(curr.right);
    curr = curr.left;
  }
  chain.unshift(curr);
  return chain;
}

export function collectPipelines(
  node: unknown,
  pipelines: PipelineExpression[] = [],
): PipelineExpression[] {
  if (!node || typeof node !== "object") return pipelines;
  if (isAstNode(node) && node.kind === "PipelineExpression") {
    pipelines.push(node);
    let curr: Expression = node;
    while (curr.kind === "PipelineExpression") {
      collectPipelines(curr.right, pipelines);
      curr = curr.left;
    }
    collectPipelines(curr, pipelines);
    return pipelines;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key === "span") continue;
    if (Array.isArray(child)) {
      for (const item of child) collectPipelines(item, pipelines);
    } else if (child && typeof child === "object") {
      collectPipelines(child, pipelines);
    }
  }
  return pipelines;
}

export function collectDirectCalls(
  node: unknown,
  inPipeline = false,
  calls: CallExpression[] = [],
): CallExpression[] {
  if (!node || typeof node !== "object") return calls;
  if (isAstNode(node)) {
    if (node.kind === "PipelineExpression") {
      const stages = unrollPipeline(node);
      collectDirectCalls(stages[0], inPipeline, calls);
      for (let i = 1; i < stages.length; i++) {
        collectDirectCalls(stages[i], true, calls);
      }
      return calls;
    }
    if (node.kind === "CallExpression") {
      if (!inPipeline) calls.push(node);
      collectDirectCalls(node.callee, inPipeline, calls);
      for (const arg of node.args) collectDirectCalls(arg, inPipeline, calls);
      return calls;
    }
  }
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const item of child) collectDirectCalls(item, inPipeline, calls);
    } else if (child && typeof child === "object") {
      collectDirectCalls(child, inPipeline, calls);
    }
  }
  return calls;
}
