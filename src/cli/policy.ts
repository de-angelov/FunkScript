import { validateDepthLimit } from "../compiler/project-config.js";
import { parseArgs } from "node:util";
import type {
  CompilePolicy,
  FunkScriptProjectConfig,
} from "../compiler/project-config.js";
import {
  projectCheckOptions,
  fileCompileOptions,
} from "../compiler/project-policy.js";

export function parseDepthFlag(value: string) {
  return validateDepthLimit(
    /^\d+$/.test(value) ? Number(value) : NaN,
    "--max-destructure-depth",
  );
}

const POLICY_FLAGS = {
  "no-ts": "noTs",
  "no-global-this": "noGlobalThis",
  "bare-pipelines": "barePipelines",
} as const satisfies Record<string, keyof CompilePolicy>;
type Flag = keyof typeof POLICY_FLAGS;
const flagNames = Object.keys(POLICY_FLAGS) as Flag[];
export type CliPolicyFlags = Record<(typeof POLICY_FLAGS)[Flag], boolean> & {
  maxDestructureDepth?: number | undefined;
};

export type CliFilePolicyOptions = ReturnType<typeof fileCompileOptions>;

export const CLI_POLICY_OPTIONS = {
  ...(Object.fromEntries(
    flagNames.map((name) => [name, { type: "boolean" }]),
  ) as Record<Flag, { type: "boolean" }>),
  "max-destructure-depth": { type: "string" },
} as const;

export type CliPolicyOptionValues = Partial<
  Record<Flag, boolean | undefined>
> & {
  "max-destructure-depth"?: string | undefined;
};

/** Convert parsed policy option values into normalized policy flags. */
export function policyFlagsFromValues(
  values: CliPolicyOptionValues,
): CliPolicyFlags {
  const flags = {} as CliPolicyFlags;
  for (const name of flagNames)
    flags[POLICY_FLAGS[name]] = Boolean(values[name]);
  const depth = values["max-destructure-depth"];
  if (depth !== undefined) flags.maxDestructureDepth = parseDepthFlag(depth);
  return flags;
}

/** Extract CLI policy flags from an argument array or pre-parsed flags. */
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
  for (const name of flagNames) {
    const key = POLICY_FLAGS[name];
    if (policy[key] === true && !flags[key]) head.push("--" + name);
  }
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
