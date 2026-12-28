import type { CheckOptions } from "./check.js";
import {
  type CompilePolicy,
  type FunkScriptProjectConfig,
  type ScopedPolicy,
  SCOPED_POLICIES,
  DEFAULT_MAX_MATCH_DEPTH,
  DEFAULT_MAX_DESTRUCTURE_DEPTH,
  configuredDepth,
  fileDestructureDepth,
  isPathPolicyEnabled,
} from "./project-config.js";

type PolicyPaths = Partial<Record<`${ScopedPolicy}Paths`, string[]>>;

/** Merge global overrides while retaining directory scopes for multi-file checks. */
export function projectCheckOptions(
  policy: FunkScriptProjectConfig,
  overrides: CompilePolicy = {},
) {
  const flags = {} as Record<ScopedPolicy, boolean>;
  const paths: PolicyPaths = {};
  for (const key of SCOPED_POLICIES) {
    const value = policy[key];
    flags[key] = !!overrides[key] || value === true;
    if (Array.isArray(value)) paths[`${key}Paths`] = value;
  }
  const depth = configuredDepth(policy);
  const scoped = typeof depth === "object";
  return {
    ...flags,
    ...paths,
    allowEffectReturnBind:
      overrides.allowEffectReturnBind ?? policy.allowEffectReturnBind ?? true,
    effectOnly: policy.effectOnly,
    ruleSettings: policy.ruleSettings,
    maxDestructureDepth:
      overrides.maxDestructureDepth ??
      (scoped ? depth.limit : depth) ??
      (overrides.noDeepDestructure ? DEFAULT_MAX_DESTRUCTURE_DEPTH : undefined),
    maxDestructureDepthPaths:
      scoped &&
      !overrides.noDeepDestructure &&
      overrides.maxDestructureDepth === undefined
        ? depth.paths
        : undefined,
    maxMatchDepth:
      overrides.maxMatchDepth ??
      policy.maxMatchDepth ??
      DEFAULT_MAX_MATCH_DEPTH,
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
  const flags = {} as Record<ScopedPolicy, boolean>;
  for (const key of SCOPED_POLICIES) {
    flags[key] =
      !!options[key] || isPathPolicyEnabled(options[`${key}Paths`], root, file);
  }
  return {
    ...flags,
    allowEffectReturnBind: options.allowEffectReturnBind ?? true,
    maxDestructureDepth: fileDestructureDepth(options, root, file),
    maxMatchDepth: options.maxMatchDepth ?? DEFAULT_MAX_MATCH_DEPTH,
    modularEffectImports: options.modularEffectImports,
    effectOnly: isPathPolicyEnabled(options.effectOnly, root, file),
    effectOnlyDirectories: options.effectOnly,
    policyRoot: root,
  };
}
