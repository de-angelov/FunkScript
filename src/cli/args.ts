import { parseArgs, type ParseArgsConfig } from "node:util";
import { CLI_POLICY_OPTIONS, parseDepthFlag } from "./policy.js";

export type CliParseOptions = NonNullable<ParseArgsConfig["options"]>;

export type ParsedCommandValues<T extends CliParseOptions> = {
  [K in keyof T]: T[K]["type"] extends "boolean"
    ? boolean | undefined
    : string | undefined;
};

export interface ParsedCommandArgs<T extends CliParseOptions> {
  values: ParsedCommandValues<T>;
  positionals: string[];
}

export interface SplitPassthroughResult {
  args: string[];
  passthrough: string[];
  hasSeparator: boolean;
}

export const COMMAND_PARSE_OPTIONS = {
  build: {
    ...CLI_POLICY_OPTIONS,
    target: { type: "string" },
    out: { type: "string" },
    outDir: { type: "string" },
    engine: { type: "string" },
    sourcemap: { type: "boolean" },
    "no-check": { type: "boolean" },
    bin: { type: "boolean" },
    watch: { type: "boolean" },
    fast: { type: "boolean" },
  },
  emit: {
    ...CLI_POLICY_OPTIONS,
    out: { type: "string" },
    sourcemap: { type: "boolean" },
    bin: { type: "boolean" },
  },
  check: {
    against: { type: "string" },
    "accept-change": { type: "string" },
    ...CLI_POLICY_OPTIONS,
    idiomatic: { type: "boolean" },
    json: { type: "boolean" },
    sarif: { type: "boolean" },
    "warnings-as-errors": { type: "boolean" },
    fix: { type: "boolean" },
    watch: { type: "boolean" },
  },
  run: {
    ...CLI_POLICY_OPTIONS,
    "no-check": { type: "boolean" },
    engine: { type: "string" },
    fast: { type: "boolean" },
  },
  typegen: {
    outDir: { type: "string" },
  },
  test: {
    doctest: { type: "boolean" },
    watch: { type: "boolean" },
    run: { type: "boolean" },
    engine: { type: "string" },
    coverage: { type: "boolean" },
    ui: { type: "boolean" },
    reporter: { type: "string" },
    "no-check": { type: "boolean" },
    fast: { type: "boolean" },
  },
  fmt: {
    check: { type: "boolean" },
    diff: { type: "boolean" },
    "explain-pipelines": { type: "boolean" },
    stdin: { type: "boolean" },
    "stdin-filepath": { type: "string" },
  },
  doctor: {
    json: { type: "boolean" },
  },
  config: {
    file: { type: "string" },
    json: { type: "boolean" },
  },
  explain: {
    list: { type: "boolean" },
    json: { type: "boolean" },
  },
  query: {
    symbol: { type: "string" },
    escapes: { type: "boolean" },
    json: { type: "boolean" },
  },
  doc: {
    outDir: { type: "string" },
    format: { type: "string" },
    open: { type: "boolean" },
    json: { type: "boolean" },
  },
  clean: {
    outDir: { type: "string" },
    "dry-run": { type: "boolean" },
    json: { type: "boolean" },
  },
  lsp: {
    stdio: { type: "boolean" },
  },
  init: {
    template: { type: "string" },
    force: { type: "boolean" },
  },
  repl: {},
  "pipeline-style": {},
  version: {},
} as const satisfies Record<string, CliParseOptions>;

const COMMAND_ALIASES: Record<string, keyof typeof COMMAND_PARSE_OPTIONS> = {
  new: "init",
};

const COMMAND_TABLE: Record<string, CliParseOptions> = COMMAND_PARSE_OPTIONS;

/** Resolve a command name (including aliases) to its declarative option table. */
export function resolveCommandParseOptions(command: string): CliParseOptions {
  const canonical = COMMAND_ALIASES[command] ?? command;
  return COMMAND_TABLE[canonical] ?? {};
}

/** Split arguments at the first `--` separator before calling `parseArgs`. */
export function splitPassthroughArgs(
  args: readonly string[],
): SplitPassthroughResult {
  const separator = args.indexOf("--");
  if (separator < 0) {
    return { args: [...args], passthrough: [], hasSeparator: false };
  }
  return {
    args: args.slice(0, separator),
    passthrough: args.slice(separator + 1),
    hasSeparator: true,
  };
}

/** Parse CLI arguments strictly against a command's option schema. */
export function parseCommandArgs<const T extends CliParseOptions>(
  args: readonly string[],
  options: T,
): ParsedCommandArgs<T> {
  const parseOptions: CliParseOptions = options;
  const { values, positionals } = parseArgs({
    args: [...args],
    options: parseOptions,
    allowPositionals: true,
    strict: true,
  });
  return {
    values: values as ParsedCommandValues<T>,
    positionals,
  };
}

function findEmptyStringOption(
  options: CliParseOptions,
  values: Record<string, string | boolean | undefined>,
): string | undefined {
  for (const [name, config] of Object.entries(options)) {
    if (config.type === "string" && values[name] === "") {
      return `--${name}`;
    }
  }
  return undefined;
}

/** Translate a `parseArgs` error into the CLI's standard diagnostic message. */
function formatParseArgsError(
  command: string,
  error: unknown,
  usageSuffix = `Run 'funkscript ${command} --help' for usage.`,
): string {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    "message" in error
  ) {
    const code = String((error as { code: unknown }).code);
    const message = String((error as { message: unknown }).message);
    if (code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
      const option = /^Unknown option '([^']+)'/.exec(message)?.[1] ?? message;
      if (option === "--no-deep-destructure")
        return "Use --max-destructure-depth 2 instead of --no-deep-destructure.";
      return `Unknown option '${option}' for '${command}'. ${usageSuffix}`;
    }
    if (code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE") {
      if (message.includes("does not take an argument")) {
        return `${message}.`;
      }
      const option = /^Option '([^'\s]+)/.exec(message)?.[1];
      if (option) {
        return `Option '${option}' requires a value.`;
      }
    }
  }
  return error instanceof Error ? error.message : String(error);
}

/** Parse CLI arguments strictly and return either typed results or a formatted error string. */
export function tryParseCommandArgs<const T extends CliParseOptions>(
  command: string,
  args: readonly string[],
  options: T,
  usageSuffix?: string,
):
  | {
      ok: true;
      values: ParsedCommandValues<T>;
      positionals: string[];
    }
  | { ok: false; error: string } {
  try {
    const parsed = parseCommandArgs(args, options);
    const depth = parsed.values["max-destructure-depth"];
    if (typeof depth === "string") parseDepthFlag(depth);
    const emptyOption = findEmptyStringOption(options, parsed.values);
    if (emptyOption) {
      return {
        ok: false,
        error: `Option '${emptyOption}' requires a value.`,
      };
    }
    return {
      ok: true,
      values: parsed.values,
      positionals: parsed.positionals,
    };
  } catch (error) {
    return {
      ok: false,
      error: formatParseArgsError(command, error, usageSuffix),
    };
  }
}

/** Check whether `-h` or `--help` is present in raw arguments (respecting `--`). */
export function hasHelpFlag(args: readonly string[]): boolean {
  const { args: head } = splitPassthroughArgs(args);
  const { values } = parseArgs({
    args: head,
    options: { help: { type: "boolean", short: "h" } },
    strict: false,
    allowPositionals: true,
  });
  return Boolean(values.help);
}

/** Check whether `--watch` or `-w` is present (for commands like `tsc` or `build`). */
export function hasWatchFlag(
  args: readonly string[],
  includeShort = false,
): boolean {
  const { values } = parseArgs({
    args: [...args],
    options: {
      watch: includeShort
        ? { type: "boolean", short: "w" }
        : { type: "boolean" },
    },
    strict: false,
    allowPositionals: true,
  });
  return Boolean(values.watch);
}

/** Extract `help <topic>` positional target without failing on unknown flags. */
export function parseHelpTarget(args: readonly string[]): string | undefined {
  const { positionals } = parseArgs({
    args: [...args],
    strict: false,
    allowPositionals: true,
  });
  return positionals[0];
}

export interface ParsedTestArgs {
  isDoctest: boolean;
  doctestFiles: string[];
  isWatch: boolean;
  engine: string | undefined;
  isFast: boolean;
  forwardArgs: string[];
}

const TEST_CONSUMED_OPTIONS = new Set([
  "doctest",
  "watch",
  "engine",
  "fast",
  "no-check",
]);

const TEST_VALUE_OPTIONS = new Set([
  ...Object.entries(COMMAND_PARSE_OPTIONS.test)
    .filter(([, option]) => option.type === "string")
    .map(([name]) => name),
  "config",
  "project",
  "root",
  "dir",
  "testNamePattern",
  "testTimeout",
  "hookTimeout",
  "maxWorkers",
  "minWorkers",
  "pool",
  "outputFile",
  "shard",
  "timeout",
  "preload",
]);

/** Parse `funkscript test` flags while preserving forwarded runner options and positionals. */
export function parseTestArgs(args: readonly string[]): ParsedTestArgs {
  const {
    args: commandArgs,
    passthrough,
    hasSeparator,
  } = splitPassthroughArgs(args);
  const { values, tokens } = parseArgs({
    args: commandArgs,
    options: {
      ...COMMAND_PARSE_OPTIONS.test,
      globals: { type: "boolean" },
    },
    strict: false,
    allowPositionals: true,
    tokens: true,
  });

  const forwardArgs: string[] = [];
  const doctestFiles: string[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.kind === "positional") {
      forwardArgs.push(token.value);
      if (!/\.(?:fun|funx)$/.test(token.value)) continue;
      const previous = tokens[index - 1];
      if (
        previous?.kind === "option" &&
        previous.index + 1 === token.index &&
        TEST_VALUE_OPTIONS.has(previous.name)
      ) {
        continue;
      }
      doctestFiles.push(token.value);
    } else if (token.kind === "option") {
      if (TEST_CONSUMED_OPTIONS.has(token.name)) continue;
      if (token.inlineValue && typeof token.value === "string") {
        forwardArgs.push(`${token.rawName}=${token.value}`);
      } else if (typeof token.value === "string") {
        forwardArgs.push(token.rawName, token.value);
      } else {
        forwardArgs.push(token.rawName);
      }
    }
  }
  if (hasSeparator) {
    forwardArgs.push("--", ...passthrough);
  }

  return {
    isDoctest: Boolean(values.doctest),
    doctestFiles,
    isWatch: Boolean(values.watch),
    engine: typeof values.engine === "string" ? values.engine : undefined,
    isFast: Boolean(values.fast),
    forwardArgs,
  };
}
