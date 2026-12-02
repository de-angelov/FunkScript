import type { MatchArm, MatchExpression, Pattern } from "../../ast/types.js";
import { astBool, type AstInspectNode } from "../ast-inspection.js";
import type { RuleDiagnostic } from "./diagnostic.js";

function flattenPattern(pattern: Pattern): Pattern[] {
  if (pattern.kind === "OrPattern") {
    return pattern.patterns.flatMap(flattenPattern);
  }
  return [pattern];
}

function isCatchAllBranch(pattern: Pattern): boolean {
  return (
    pattern.kind === "WildcardPattern" || pattern.kind === "VariablePattern"
  );
}

function serializeAstWithoutSpans(node: unknown): string {
  if (node === null || node === undefined) return String(node);
  if (typeof node !== "object") return JSON.stringify(node);
  if (Array.isArray(node)) {
    return `[${node.map(serializeAstWithoutSpans).join(",")}]`;
  }
  const record = node as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => k !== "span" && record[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${serializeAstWithoutSpans(record[k])}`)
    .join(",")}}`;
}

function canonicalPatternKey(pattern: Pattern): string | null {
  switch (pattern.kind) {
    case "WildcardPattern":
    case "VariablePattern":
      return "_";
    case "LiteralPattern": {
      const lit = pattern.literal;
      if (lit.kind === "NumberLiteral") {
        return `num:${lit.value}`;
      }
      if (lit.kind === "BooleanLiteral") {
        if (lit.rawExpr) {
          return `expr:${serializeAstWithoutSpans(lit.rawExpr)}`;
        }
        return `bool:${lit.value}`;
      }
      if (lit.kind === "StringLiteral") {
        if (lit.parts.some((p) => p.kind !== "StringRawPart")) {
          return null;
        }
        const value = lit.parts
          .map((p) => (p.kind === "StringRawPart" ? p.value : ""))
          .join("");
        return `str:${JSON.stringify(value)}`;
      }
      return null;
    }
    case "ConstructorPattern": {
      const args: string[] = [];
      for (const arg of pattern.args) {
        const key = canonicalPatternKey(arg);
        if (key === null) return null;
        args.push(key);
      }
      return `ctor:${pattern.constructorName.name}(${args.join(",")})`;
    }
    case "RecordPattern": {
      const fields: string[] = [];
      for (const field of pattern.fields) {
        if (field.isRest) {
          fields.push("...");
          continue;
        }
        const key = field.pattern ? canonicalPatternKey(field.pattern) : "_";
        if (key === null) return null;
        fields.push(`${field.key.name}:${key}`);
      }
      fields.sort();
      return `rec:{${fields.join(",")}}`;
    }
    case "ArrayPattern": {
      const elements: string[] = [];
      for (const el of pattern.elements) {
        const key = canonicalPatternKey(el);
        if (key === null) return null;
        elements.push(key);
      }
      return `arr:[${elements.join(",")}]`;
    }
    case "RestPattern": {
      const argKey = canonicalPatternKey(pattern.argument);
      if (argKey === null) return null;
      return `rest:...${argKey}`;
    }
    case "OrPattern":
      return null;
  }
}

/** Flag unreachable match arms after unguarded catch-alls or duplicate unguarded patterns. */
export function checkUnreachableMatchArms(
  node: AstInspectNode,
  addAstDiag: RuleDiagnostic,
): void {
  if (node.kind !== "MatchExpression" || astBool(node, "isCatch")) return;

  const matchExpr = node as unknown as MatchExpression;
  let catchAllArmLabel: string | null = null;
  const seenUnguardedKeys = new Set<string>();

  for (const arm of matchExpr.arms as MatchArm[]) {
    if (catchAllArmLabel !== null) {
      addAstDiag(
        arm.span,
        "UNREACHABLE_MATCH_ARM",
        `Unreachable match arm: previous unguarded '${catchAllArmLabel}' arm already matches all remaining values.`,
        "warning",
        "Match arms placed after an unguarded wildcard '_' or catch-all variable pattern can never execute.",
        "Remove the unreachable arm or move it before the catch-all arm.",
      );
      continue;
    }

    const branches = flattenPattern(arm.pattern);
    const branchKeys = branches.map(canonicalPatternKey);

    if (
      branchKeys.length > 0 &&
      branchKeys.every((key) => key !== null && seenUnguardedKeys.has(key))
    ) {
      addAstDiag(
        arm.span,
        "UNREACHABLE_MATCH_ARM",
        "Unreachable match arm: an earlier unguarded arm already matches this pattern.",
        "warning",
        "Duplicate unguarded match patterns shadow subsequent arms that match the same pattern.",
        "Remove the duplicate arm or add a distinguishing 'when' guard to the earlier arm.",
      );
      continue;
    }

    if (!arm.guard) {
      const hasWildcard = branches.some((b) => b.kind === "WildcardPattern");
      const hasCatchAll = branches.some(isCatchAllBranch);
      if (hasCatchAll) {
        catchAllArmLabel = hasWildcard ? "_" : "variable";
      } else {
        for (const key of branchKeys) {
          if (key !== null) {
            seenUnguardedKeys.add(key);
          }
        }
      }
    }
  }
}
