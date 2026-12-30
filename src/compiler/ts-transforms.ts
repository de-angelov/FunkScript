import * as ts from "typescript71/ast";
import { API } from "typescript71/sync";
import { applyEffectFnFlattening } from "./effect-fn-flatten.js";
import { applyEffectScopeElision } from "./effect-scope.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";

export type TransformName = "effectScopeElision" | "effectFnFlattening";

interface TransformInput {
  readonly typescript: string;
  readonly context: TypeScriptCompilationContext;
}

interface TypeScriptTransform {
  readonly name: TransformName;
  /** Return true when this pass is applicable to the emitted TypeScript. */
  precondition(input: TransformInput): boolean;
  /** Apply the structured AST-backed transformation. */
  apply(input: TransformInput): string;
  /** Verify AST and semantic invariants after the transformation. */
  postcondition(before: string, after: string, input: TransformInput): boolean;
}

function countEffectMemberCalls(source: string, method: string): number {
  const api = new API();
  const retained = api.createSourceFile("transform-check.tsx", source);
  try {
    let count = 0;
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "Effect" &&
        node.expression.name.text === method
      ) {
        count++;
      }
      node.forEachChild(visit);
    };
    visit(retained.sourceFile);
    return count;
  } finally {
    retained.dispose();
  }
}

function parsesWithoutNewSyntaxErrors(source: string): boolean {
  const api = new API();
  const result = api.transpileModule(source, {
    fileName: "transform-check.tsx",
    reportDiagnostics: true,
  });
  return (result.diagnostics?.length ?? 0) === 0;
}

const effectScopeElisionTransform: TypeScriptTransform = {
  name: "effectScopeElision",
  precondition: (input) => input.typescript.includes("Effect.scoped("),
  apply: (input) => applyEffectScopeElision(input.typescript, input.context),
  postcondition: (before, after) => {
    if (after === before) return true;
    return (
      parsesWithoutNewSyntaxErrors(after) &&
      countEffectMemberCalls(after, "scoped") <
        countEffectMemberCalls(before, "scoped")
    );
  },
};

const effectFnFlatteningTransform: TypeScriptTransform = {
  name: "effectFnFlattening",
  precondition: (input) => input.typescript.includes("Effect.fn("),
  apply: (input) => applyEffectFnFlattening(input.typescript, input.context),
  postcondition: (before, after) => {
    if (after === before) return true;
    return (
      parsesWithoutNewSyntaxErrors(after) &&
      countEffectMemberCalls(after, "fn") ===
        countEffectMemberCalls(before, "fn")
    );
  },
};

/** Ordered TypeScript optimization passes. */
export const TYPESCRIPT_TRANSFORMS: readonly TypeScriptTransform[] = [
  effectScopeElisionTransform,
  effectFnFlatteningTransform,
];

interface TransformPipelineOptions {
  /** Enable optimization passes (scope elision, Effect.fn flattening). Defaults to true. */
  readonly optimize?: boolean;
  /** Optional allowlist/denylist for targeted differential testing. */
  readonly disableTransforms?: readonly TransformName[];
}

/**
 * Run the ordered TypeScript optimization passes, enforcing each
 * transform's precondition and postcondition.
 */
export function applyTypeScriptTransforms(
  typescript: string,
  context: TypeScriptCompilationContext,
  options?: TransformPipelineOptions,
): string {
  const optimize = options?.optimize ?? true;
  const disabled = new Set<TransformName>(options?.disableTransforms ?? []);
  if (!optimize) {
    disabled.add("effectScopeElision");
    disabled.add("effectFnFlattening");
  }

  let current = typescript;
  for (const transform of TYPESCRIPT_TRANSFORMS) {
    if (disabled.has(transform.name)) continue;
    const input: TransformInput = {
      typescript: current,
      context,
    };
    if (!transform.precondition(input)) continue;
    const next = transform.apply(input);
    if (!transform.postcondition(current, next, input)) {
      throw new Error(
        `Postcondition failed for TypeScript transform '${transform.name}'.`,
      );
    }
    current = next;
  }
  return current;
}
