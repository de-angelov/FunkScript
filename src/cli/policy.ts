import {
  isEffectOnlyFile,
  isPathPolicyEnabled,
  type FunScriptProjectConfig,
} from "../compiler/project-config.js";

export interface CliPolicyFlags {
  noTs: boolean;
  noGlobalThis: boolean;
  barePipelines: boolean;
  noDeepDestructure: boolean;
}

export interface CliFilePolicyOptions {
  noTs: boolean;
  noGlobalThis: boolean;
  barePipelines: boolean;
  noDeepDestructure: boolean;
  maxDestructureDepth: number | undefined;
  allowHoles: boolean;
  allowEarlyReturns: boolean;
  effectOnly: boolean;
  effectOnlyDirectories: string[] | undefined;
  modularEffectImports: boolean | undefined;
  policyRoot: string;
}

/** Extract CLI boolean policy flags from an argument array. */
export function cliPolicyFlags(args: readonly string[]): CliPolicyFlags {
  return {
    noTs: args.includes("--no-ts"),
    noGlobalThis: args.includes("--no-global-this"),
    barePipelines: args.includes("--bare-pipelines"),
    noDeepDestructure: args.includes("--no-deep-destructure"),
  };
}

/** Whether noTs or effectOnly policies require scanning targets for raw escapes. */
export function hasNoTsPolicy(
  policy: FunScriptProjectConfig,
  args: readonly string[],
): boolean {
  return (
    args.includes("--no-ts") ||
    policy.noTs === true ||
    Boolean(policy.effectOnly?.length) ||
    Array.isArray(policy.noTs)
  );
}

/** Resolve per-file compileString policy options from project config and CLI flags. */
export function resolveCliPolicyOptions(
  policy: FunScriptProjectConfig,
  args: readonly string[],
  cwd: string,
  filePath: string,
): CliFilePolicyOptions {
  const flags = cliPolicyFlags(args);
  return {
    noTs: flags.noTs || isPathPolicyEnabled(policy.noTs, cwd, filePath),
    noGlobalThis:
      flags.noGlobalThis ||
      isPathPolicyEnabled(policy.noGlobalThis, cwd, filePath),
    barePipelines:
      flags.barePipelines ||
      isPathPolicyEnabled(policy.barePipelines, cwd, filePath),
    noDeepDestructure:
      flags.noDeepDestructure ||
      isPathPolicyEnabled(policy.noDeepDestructure, cwd, filePath),
    maxDestructureDepth: policy.maxDestructureDepth,
    allowHoles: isPathPolicyEnabled(policy.allowHoles, cwd, filePath),
    allowEarlyReturns: isPathPolicyEnabled(
      policy.allowEarlyReturns,
      cwd,
      filePath,
    ),
    effectOnly: isEffectOnlyFile(policy, cwd, filePath),
    effectOnlyDirectories: policy.effectOnly,
    modularEffectImports: policy.modularEffectImports,
    policyRoot: cwd,
  };
}
