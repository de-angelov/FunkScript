import type { ASTNode, Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import type { RuleDiagnostic } from "./diagnostic.js";

export const EFFECT_RETURN_BIND_MESSAGE =
  "Final effect bind shorthand ('=> name <- operation()') is disabled.";
export const EFFECT_RETURN_BIND_ACTION =
  "Bind the effect with 'name <- operation()' and return it on a separate line with '=> name'.";

interface ControlFlowPolicy {
  allowHoles: boolean;
  allowEarlyReturns: boolean;
}

/** Check one AST node without owning traversal or diagnostic formatting. */
export function checkControlFlowRules(
  node: ASTNode,
  policy: ControlFlowPolicy,
  addAstDiag: RuleDiagnostic,
): void {
  if (node.kind === "TypedHole" && !policy.allowHoles) {
    const label = node.label || "???";
    addAstDiag(
      node.span,
      "TYPED_HOLE",
      `Typed hole '${label}' is unfinished code.`,
      "error",
      "Typed holes are placeholders for incomplete code during drafting. They throw at runtime and are prohibited by default in completed builds and type-checking.",
      "Implement this expression before building or type-checking.",
    );
  }

  if (
    node.kind === "WhenStatement" &&
    node.isEarlyReturn &&
    !policy.allowEarlyReturns
  ) {
    addAstDiag(
      node.span,
      "EARLY_RETURN",
      "Early returns ('when (...) =>') are disabled by default.",
      "error",
      "Early returns bypass functional purity and exhaustive matching guarantees. They are disabled by default in FunkScript.",
      "Use 'match' for conditional branching or 'effect' blocks for sequential workflows, or enable 'allowEarlyReturns' in configuration.",
    );
  }
}

/** Limit the number of matches nested through arm bodies within a function. */
export function checkMatchDepth(
  program: Program,
  maxMatchDepth: number,
  addAstDiag: RuleDiagnostic,
): void {
  if (!Number.isInteger(maxMatchDepth) || maxMatchDepth < 0) {
    throw new Error("maxMatchDepth must be a non-negative integer");
  }
  if (maxMatchDepth === 0) return;

  const depths = new WeakMap<ASTNode, number>();
  walkAst(program, (node, parent, key) => {
    const depth =
      parent && node.kind !== "FunctionExpression"
        ? (depths.get(parent) ?? 1) +
          Number(parent.kind === "MatchArm" && key === "body")
        : 1;
    depths.set(node, depth);
    if (
      node.kind === "MatchExpression" &&
      !node.isCatch &&
      depth > maxMatchDepth
    ) {
      addAstDiag(
        node.span,
        "NESTED_MATCH",
        `'match' depth ${depth} exceeds the configured maximum of ${maxMatchDepth}.`,
        "error",
        "Match depth increases inside match arm bodies and resets at function boundaries.",
        "Flatten the match with a tuple pattern or guard, extract a helper function, or raise 'maxMatchDepth' in funkscript.config.fun.",
      );
    }
  });
}
