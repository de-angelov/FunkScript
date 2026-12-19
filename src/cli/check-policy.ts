import { projectCheckOptions } from "../compiler/project-policy.js";
import type { FunkScriptProjectConfig } from "../compiler/project-config.js";
import { cliPolicyFlags, type CliPolicyFlags } from "./policy.js";

export const checkOptionsFromPolicy = projectCheckOptions;

/** Resolve command flags from the argument list or pre-parsed flags supplied by the caller. */
export function commandCheckOptions(
  policy: FunkScriptProjectConfig,
  input: readonly string[] | CliPolicyFlags,
) {
  return checkOptionsFromPolicy(policy, cliPolicyFlags(input));
}
