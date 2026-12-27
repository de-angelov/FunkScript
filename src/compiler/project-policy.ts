import type { CheckOptions } from "./check.js";
import {
  type FunkScriptProjectConfig,
  DEFAULT_MAX_MATCH_DEPTH,
  isPathPolicyEnabled,
} from "./project-config.js";

type PolicyOverrides = Pick<
  CheckOptions,
  | "noTs"
  | "noGlobalThis"
  | "barePipelines"
  | "noDeepDestructure"
  | "allowHoles"
  | "allowEarlyReturns"
  | "maxMatchDepth"
  | "maxDestructureDepth"
  | "exportFromUnknown"
  | "modularEffectImports"
>;

/** Merge global overrides while retaining directory scopes for multi-file checks. */
export function projectCheckOptions(
  policy: FunkScriptProjectConfig,
  overrides: PolicyOverrides = {},
) {
  const paths = (value: boolean | string[] | undefined) =>
    Array.isArray(value) ? value : undefined;
  return {
    noTs: !!overrides.noTs || policy.noTs === true,
    noGlobalThis: !!overrides.noGlobalThis || policy.noGlobalThis === true,
    barePipelines: !!overrides.barePipelines || policy.barePipelines === true,
    noDeepDestructure:
      !!overrides.noDeepDestructure || policy.noDeepDestructure === true,
    allowHoles: !!overrides.allowHoles || policy.allowHoles === true,
    allowEarlyReturns:
      !!overrides.allowEarlyReturns || policy.allowEarlyReturns === true,
    allowEffectReturnBind: policy.allowEffectReturnBind ?? true,
    noTsPaths: paths(policy.noTs),
    noGlobalThisPaths: paths(policy.noGlobalThis),
    barePipelinesPaths: paths(policy.barePipelines),
    noDeepDestructurePaths: paths(policy.noDeepDestructure),
    allowHolesPaths: paths(policy.allowHoles),
    allowEarlyReturnsPaths: paths(policy.allowEarlyReturns),
    effectOnly: policy.effectOnly,
    ruleSettings: policy.ruleSettings,
    maxDestructureDepth:
      overrides.maxDestructureDepth ?? policy.maxDestructureDepth,
    maxMatchDepth:
      overrides.maxMatchDepth ??
      policy.maxMatchDepth ??
      DEFAULT_MAX_MATCH_DEPTH,
    exportFromUnknown: overrides.exportFromUnknown ?? policy.exportFromUnknown,
    modularEffectImports:
      overrides.modularEffectImports ?? policy.modularEffectImports,
  } satisfies CheckOptions;
}

/** Resolve paths against the project root for exactly one source file. */
export function fileCompileOptions(
  options: CheckOptions,
  root: string,
  file: string,
) {
  const applies = (flag: boolean | undefined, paths?: string[]) =>
    !!flag || isPathPolicyEnabled(paths, root, file);
  const noDeepDestructure = applies(
    options.noDeepDestructure,
    options.noDeepDestructurePaths,
  );
  return {
    noTs: applies(options.noTs, options.noTsPaths),
    noGlobalThis: applies(options.noGlobalThis, options.noGlobalThisPaths),
    barePipelines: applies(options.barePipelines, options.barePipelinesPaths),
    noDeepDestructure,
    allowHoles: applies(options.allowHoles, options.allowHolesPaths),
    allowEarlyReturns: applies(
      options.allowEarlyReturns,
      options.allowEarlyReturnsPaths,
    ),
    allowEffectReturnBind: options.allowEffectReturnBind ?? true,
    maxDestructureDepth:
      options.noDeepDestructurePaths && !noDeepDestructure
        ? undefined
        : options.maxDestructureDepth,
    maxMatchDepth: options.maxMatchDepth ?? DEFAULT_MAX_MATCH_DEPTH,
    exportFromUnknown: options.exportFromUnknown,
    modularEffectImports: options.modularEffectImports,
    effectOnly: isPathPolicyEnabled(options.effectOnly, root, file),
    effectOnlyDirectories: options.effectOnly,
    policyRoot: root,
  };
}
