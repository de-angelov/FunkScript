import type { CheckOptions } from "../compiler/check.js";
import type { FunScriptProjectConfig } from "../compiler/project-config.js";

type PolicyFlags = Pick<
  CheckOptions,
  "noTs" | "noGlobalThis" | "barePipelines" | "noDeepDestructure"
>;

/** Translate project policy and explicit caller flags into checker options. */
export function checkOptionsFromPolicy(
  policy: FunScriptProjectConfig,
  flags: PolicyFlags,
): Omit<CheckOptions, "cwd" | "cache" | "compilerOptions" | "highlightCode"> {
  return {
    noTs: flags.noTs,
    noGlobalThis: flags.noGlobalThis,
    barePipelines: flags.barePipelines,
    noDeepDestructure:
      flags.noDeepDestructure || policy.noDeepDestructure === true,
    maxDestructureDepth: policy.maxDestructureDepth,
    effectOnly: policy.effectOnly,
    noTsPaths: Array.isArray(policy.noTs) ? policy.noTs : undefined,
    noGlobalThisPaths: Array.isArray(policy.noGlobalThis)
      ? policy.noGlobalThis
      : undefined,
    barePipelinesPaths: Array.isArray(policy.barePipelines)
      ? policy.barePipelines
      : undefined,
    noDeepDestructurePaths: Array.isArray(policy.noDeepDestructure)
      ? policy.noDeepDestructure
      : undefined,
    allowHoles: policy.allowHoles === true,
    allowHolesPaths: Array.isArray(policy.allowHoles)
      ? policy.allowHoles
      : undefined,
    allowEarlyReturns: policy.allowEarlyReturns === true,
    allowEarlyReturnsPaths: Array.isArray(policy.allowEarlyReturns)
      ? policy.allowEarlyReturns
      : undefined,
  };
}

/** Resolve command flags from the argument list supplied by the caller. */
export function commandCheckOptions(
  policy: FunScriptProjectConfig,
  args: readonly string[],
) {
  return checkOptionsFromPolicy(policy, {
    noTs: args.includes("--no-ts"),
    noGlobalThis: args.includes("--no-global-this"),
    barePipelines: args.includes("--bare-pipelines"),
    noDeepDestructure: args.includes("--no-deep-destructure"),
  });
}
