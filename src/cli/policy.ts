import { parseArgs } from "node:util";
import type { FunkScriptProjectConfig } from "../compiler/project-config.js";
import {
  projectCheckOptions,
  fileCompileOptions,
} from "../compiler/project-policy.js";

export interface CliPolicyFlags {
  noTs: boolean;
  noGlobalThis: boolean;
  barePipelines: boolean;
  noDeepDestructure: boolean;
}

export type CliFilePolicyOptions = ReturnType<typeof fileCompileOptions>;

export const CLI_POLICY_OPTIONS = {
  "no-ts": { type: "boolean" },
  "no-global-this": { type: "boolean" },
  "bare-pipelines": { type: "boolean" },
  "no-deep-destructure": { type: "boolean" },
} as const;

export type CliPolicyOptionValues = Partial<
  Record<keyof typeof CLI_POLICY_OPTIONS, boolean>
>;

/** Convert parsed policy option values into normalized boolean flags. */
export function policyFlagsFromValues(
  values: CliPolicyOptionValues,
): CliPolicyFlags {
  return {
    noTs: Boolean(values["no-ts"]),
    noGlobalThis: Boolean(values["no-global-this"]),
    barePipelines: Boolean(values["bare-pipelines"]),
    noDeepDestructure: Boolean(values["no-deep-destructure"]),
  };
}

/** Extract CLI boolean policy flags from an argument array or pre-parsed flags. */
export function cliPolicyFlags(
  input: readonly string[] | CliPolicyFlags,
): CliPolicyFlags {
  if ("noTs" in input) {
    return input;
  }
  const { values } = parseArgs({
    args: [...input],
    options: CLI_POLICY_OPTIONS,
    strict: false,
    allowPositionals: true,
  });
  return policyFlagsFromValues(values as CliPolicyOptionValues);
}

/** Append missing boolean policy flags from project config ahead of any `--` separator. */
export function applyProjectPolicyFlags(
  args: readonly string[],
  policy: FunkScriptProjectConfig,
): string[] {
  const separator = args.indexOf("--");
  const head = separator < 0 ? [...args] : args.slice(0, separator);
  const tail = separator < 0 ? [] : args.slice(separator);
  const flags = cliPolicyFlags(head);
  if (policy.noTs === true && !flags.noTs) head.push("--no-ts");
  if (policy.noGlobalThis === true && !flags.noGlobalThis)
    head.push("--no-global-this");
  if (policy.barePipelines === true && !flags.barePipelines)
    head.push("--bare-pipelines");
  if (policy.noDeepDestructure === true && !flags.noDeepDestructure)
    head.push("--no-deep-destructure");
  return [...head, ...tail];
}

/** Whether noTs or effectOnly policies require scanning targets for raw escapes. */
export function hasNoTsPolicy(
  policy: FunkScriptProjectConfig,
  input: readonly string[] | CliPolicyFlags,
): boolean {
  return (
    cliPolicyFlags(input).noTs ||
    policy.noTs === true ||
    Boolean(policy.effectOnly?.length) ||
    Array.isArray(policy.noTs)
  );
}

/** Resolve per-file compileString policy options from project config and CLI flags. */
export function resolveCliPolicyOptions(
  policy: FunkScriptProjectConfig,
  input: readonly string[] | CliPolicyFlags,
  cwd: string,
  filePath: string,
): CliFilePolicyOptions {
  return fileCompileOptions(
    projectCheckOptions(policy, cliPolicyFlags(input)),
    cwd,
    filePath,
  );
}
