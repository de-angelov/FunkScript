import type { Program, Pattern, BindingTarget, Span } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import { DEFAULT_MAX_MATCH_DEPTH } from "../project-config.js";
import { checkMatchDepth } from "./control-flow.js";

export function validateMatchDepth(
  ast: Program,
  max = DEFAULT_MAX_MATCH_DEPTH,
) {
  checkMatchDepth(
    ast,
    max,
    (span, _code, message, _category, _explanation, action) => {
      throw new FunkScriptError([message, action].join(" "), span ?? ast.span);
    },
  );
}

/** Calculate the structural destructuring depth of a pattern or binding target. */
export function getPatternDepth(
  pattern: Pattern | BindingTarget | undefined | null,
): number {
  if (!pattern) return 0;
  switch (pattern.kind) {
    case "Identifier":
    case "UpperIdentifier":
    case "WildcardPattern":
    case "LiteralPattern":
    case "VariablePattern":
      return 0;
    case "RestPattern":
      return getPatternDepth(pattern.argument);
    case "OrPattern":
      return pattern.patterns.reduce(
        (max, p) => Math.max(max, getPatternDepth(p)),
        0,
      );
    case "ArrayPattern": {
      if (pattern.elements.length === 0) return 0;
      let maxChild = 0;
      for (const el of pattern.elements) {
        if (el) maxChild = Math.max(maxChild, getPatternDepth(el));
      }
      return 1 + maxChild;
    }
    case "RecordPattern": {
      if (pattern.fields.length === 0) return 0;
      let maxChild = 0;
      for (const field of pattern.fields) {
        if (field.pattern) {
          maxChild = Math.max(maxChild, getPatternDepth(field.pattern));
        }
      }
      return 1 + maxChild;
    }
    case "ConstructorPattern": {
      if (pattern.args.length === 0) return 0;
      let maxChild = 0;
      for (const arg of pattern.args) {
        maxChild = Math.max(maxChild, getPatternDepth(arg));
      }
      return 1 + maxChild;
    }
    default:
      return 0;
  }
}

/** Block deeply nested destructuring patterns when maxDestructureDepth is active. */
export function validateMaxDestructureDepth(
  ast: Program,
  maxDepth: number,
): void {
  const checkDepth = (
    pattern: Pattern | BindingTarget | undefined | null,
    span?: Span,
  ) => {
    if (!pattern) return;
    const depth = getPatternDepth(pattern);
    if (depth > maxDepth) {
      throw new FunkScriptError(
        `Destructuring depth of ${depth} exceeds the maximum allowed depth of ${maxDepth} (configured via 'maxDestructureDepth')`,
        span ?? pattern.span,
      );
    }
  };

  walkAst(ast, (node) => {
    if (node.kind === "BindingDeclaration") {
      checkDepth(node.id, node.id.span);
    } else if (node.kind === "Parameter") {
      checkDepth(node.name, node.name.span);
    } else if (node.kind === "MatchArm") {
      checkDepth(node.pattern, node.pattern.span);
    } else if (node.kind === "EffectBindStatement") {
      checkDepth(node.id, node.id.span);
    }
  });
}
