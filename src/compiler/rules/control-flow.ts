import { astBool, astString, type AstInspectNode } from "../ast-inspection.js";
import type { RuleDiagnostic } from "./diagnostic.js";

interface ControlFlowPolicy {
  allowHoles: boolean;
  allowEarlyReturns: boolean;
}

/** Check one AST node without owning traversal or diagnostic formatting. */
export function checkControlFlowRules(
  node: AstInspectNode,
  currentInMatchArm: boolean,
  policy: ControlFlowPolicy,
  addAstDiag: RuleDiagnostic,
): void {
  if (node.kind === "TypedHole" && !policy.allowHoles) {
    const label = astString(node, "label") || "???";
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
    astBool(node, "isEarlyReturn") &&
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

  if (
    node.kind === "MatchExpression" &&
    !astBool(node, "isCatch") &&
    currentInMatchArm
  ) {
    addAstDiag(
      node.span,
      "NESTED_MATCH",
      "Nested 'match' expression detected. In FunkScript, nested matching is an anti-pattern ('match abuse'). Flatten branching by computing local variables beforehand, using multi-value tuple matching (e.g. 'match (a, b)'), adding 'when' guards, or sequencing Options with Effect blocks ('x <- opt').",
      "error",
      "Nested pattern matching creates a pyramid of doom and procedural ladder branching, obscuring domain logic.",
      "Flatten the match: 1) extract local variables before the match, 2) match multiple values with tuples `match (a, b)`, 3) use `when` guard clauses, or 4) sequence Options inside `effect { x <- opt }`.",
    );
  }
}
