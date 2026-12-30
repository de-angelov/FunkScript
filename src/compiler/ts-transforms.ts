import { applyEffectFnFlattening } from "./effect-fn-flatten.js";
import { applyEffectScopeElision } from "./effect-scope.js";
import { applyJsInteropNullability } from "./js-interop-nullability.js";
import type { TypeScriptCompilationContext } from "./typescript-context.js";

export type TransformName =
  "jsInteropNullability" | "effectScopeElision" | "effectFnFlattening";

interface TransformInput {
  readonly typescript: string;
  readonly context: TypeScriptCompilationContext;
  readonly generatedJsInteropName?: string;
}

interface TypeScriptTransform {
  readonly name: TransformName;
  /** Return true when this pass is applicable to the emitted TypeScript. */
  precondition(input: TransformInput): boolean;
  /** Apply the structured AST-backed transformation. */
  apply(input: TransformInput): string;
  /** Verify structural/semantic invariants after the transformation. */
  postcondition(before: string, after: string, input: TransformInput): boolean;
}

const jsInteropNullabilityTransform: TypeScriptTransform = {
  name: "jsInteropNullability",
  precondition: (input) => Boolean(input.generatedJsInteropName),
  apply: (input) =>
    applyJsInteropNullability(
      input.typescript,
      input.context,
      input.generatedJsInteropName,
    ),
  postcondition: (_before, after, input) =>
    !input.generatedJsInteropName || after.length > 0,
};

const effectScopeElisionTransform: TypeScriptTransform = {
  name: "effectScopeElision",
  precondition: (input) => input.typescript.includes("Effect.scoped("),
  apply: (input) => applyEffectScopeElision(input.typescript, input.context),
  postcondition: (before, after) =>
    after.split("Effect.scoped(").length <=
    before.split("Effect.scoped(").length,
};

const effectFnFlatteningTransform: TypeScriptTransform = {
  name: "effectFnFlattening",
  precondition: (input) => input.typescript.includes("Effect.fn("),
  apply: (input) => applyEffectFnFlattening(input.typescript, input.context),
  postcondition: (before, after) =>
    after.split("Effect.fn(").length === before.split("Effect.fn(").length,
};

/** Ordered TypeScript lowering and optimization passes. */
export const TYPESCRIPT_TRANSFORMS: readonly TypeScriptTransform[] = [
  jsInteropNullabilityTransform,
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
 * Run the ordered TypeScript lowering and optimization passes, enforcing each
 * transform's precondition and postcondition.
 */
export function applyTypeScriptTransforms(
  typescript: string,
  context: TypeScriptCompilationContext,
  generatedJsInteropName: string | undefined,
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
      generatedJsInteropName,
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
