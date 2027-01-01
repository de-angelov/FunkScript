import * as ts from "typescript71/ast";
import {
  applyEffectFnFlatteningWithRanges,
  type TextRange,
} from "./effect-fn-flatten.js";
import { applyEffectScopeElisionWithRanges } from "./effect-scope.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";
import { getSharedParserApi } from "./typescript7-probe.js";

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
  /** Apply the transformation while projecting tracked source ranges. */
  applyWithRanges?(
    input: TransformInput,
    ranges: readonly TextRange[],
  ): { typescript: string; rangeOutputs: string[] };
  /** Verify AST and semantic invariants after the transformation. */
  postcondition(before: string, after: string, input: TransformInput): boolean;
}

function countEffectMemberCalls(source: string, method: string): number {
  const retained = getSharedParserApi().createSourceFile(
    "transform-check.tsx",
    source,
  );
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
  const result = getSharedParserApi().transpileModule(source, {
    fileName: "transform-check.tsx",
    reportDiagnostics: true,
  });
  return (result.diagnostics?.length ?? 0) === 0;
}

const effectScopeElisionTransform: TypeScriptTransform = {
  name: "effectScopeElision",
  precondition: (input) => input.typescript.includes("Effect.scoped("),
  apply: (input) =>
    applyEffectScopeElisionWithRanges(input.typescript, input.context)
      .typescript,
  applyWithRanges: (input, ranges) =>
    applyEffectScopeElisionWithRanges(input.typescript, input.context, ranges),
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
  apply: (input) =>
    applyEffectFnFlatteningWithRanges(input.typescript).typescript,
  applyWithRanges: (input, ranges) =>
    applyEffectFnFlatteningWithRanges(input.typescript, ranges),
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
  readonly optimize?: boolean | undefined;
  /** Optional allowlist/denylist for targeted differential testing. */
  readonly disableTransforms?: readonly TransformName[] | undefined;
}

function locateDeclarationRanges(
  typescript: string,
  declarationOutputs: readonly string[],
): Array<{ index: number; range: TextRange }> {
  const joinedBody = declarationOutputs.join("\n\n").trim();
  let cursor = joinedBody.length
    ? Math.max(0, typescript.length - joinedBody.length - 1)
    : 0;
  const located: Array<{ index: number; range: TextRange }> = [];
  for (let i = 0; i < declarationOutputs.length; i++) {
    const part = declarationOutputs[i]?.trim();
    if (!part) continue;
    const start = typescript.indexOf(part, cursor);
    if (start < 0) return [];
    const end = start + part.length;
    located.push({ index: i, range: { start, end } });
    cursor = end;
  }
  return located;
}

/**
 * Run the ordered TypeScript optimization passes while projecting per-declaration
 * outputs so source maps remain accurate after optimization.
 */
export function applyTypeScriptTransformsWithDeclarations(
  typescript: string,
  context: TypeScriptCompilationContext,
  declarationOutputs: readonly string[],
  options?: TransformPipelineOptions,
): { typescript: string; declarationOutputs: string[] } {
  const optimize = options?.optimize ?? true;
  const disabled = new Set<TransformName>(options?.disableTransforms ?? []);
  if (!optimize) {
    disabled.add("effectScopeElision");
    disabled.add("effectFnFlattening");
  }

  let current = typescript;
  const currentOutputs = [...declarationOutputs];
  for (const transform of TYPESCRIPT_TRANSFORMS) {
    if (disabled.has(transform.name)) continue;
    const input: TransformInput = {
      typescript: current,
      context,
    };
    if (!transform.precondition(input)) continue;
    const located =
      currentOutputs.length > 0 && transform.applyWithRanges
        ? locateDeclarationRanges(current, currentOutputs)
        : [];
    let next: string;
    if (located.length > 0 && transform.applyWithRanges) {
      const projected = transform.applyWithRanges(
        input,
        located.map((item) => item.range),
      );
      next = projected.typescript;
      for (let i = 0; i < located.length; i++) {
        const loc = located[i];
        const rangeOutput = projected.rangeOutputs[i];
        if (loc !== undefined && rangeOutput !== undefined) {
          currentOutputs[loc.index] = rangeOutput;
        }
      }
    } else {
      next = transform.apply(input);
    }
    if (!transform.postcondition(current, next, input)) {
      throw new Error(
        `Postcondition failed for TypeScript transform '${transform.name}'.`,
      );
    }
    current = next;
  }
  return { typescript: current, declarationOutputs: currentOutputs };
}
