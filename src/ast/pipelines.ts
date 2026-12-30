import type { Expression } from "./types.js";

/** Flatten left/right-nested pipeline chains in source order. */
export function flattenPipelineStages(expr: Expression): Expression[] {
  if (expr.kind === "PipelineExpression") {
    return [
      ...flattenPipelineStages(expr.left),
      ...flattenPipelineStages(expr.right),
    ];
  }
  return [expr];
}
