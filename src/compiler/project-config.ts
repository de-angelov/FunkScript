import { FORMAT_DEFAULTS, type FormatSettings } from "../formatter/settings.js";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Expression, FieldEntry, RecordExpression } from "../ast/types.js";
import { toErrorMessage } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import {
  isNumericRule,
  isRuleName,
  resolveRuleSettings,
  RULE_NAMES,
  type RuleName,
  type RuleSettings,
  type RuleSeverity,
} from "./rule-settings.js";

const SCOPED_RULES = [
  "barePipelines",
  "allowHoles",
  "allowEarlyReturns",
] as const;
const SCOPED_BOUNDARIES = ["noTs", "noGlobalThis"] as const;
export const SCOPED_POLICIES = [...SCOPED_RULES, ...SCOPED_BOUNDARIES] as const;
export type ScopedPolicy = (typeof SCOPED_POLICIES)[number];
type ScopedDepth = { limit: number; paths: string[] };

export interface CompilePolicy extends Partial<Record<ScopedPolicy, boolean>> {
  /** Legacy shorthand for a limit of two. */
  noDeepDestructure?: boolean;
  maxDestructureDepth?: number;
  /** Zero disables the match depth limit. */
  maxMatchDepth?: number;
  allowEffectReturnBind?: boolean;
  modularEffectImports?: boolean;
}

export interface DepthPaths {
  maxDestructureDepthPaths?: string[];
  noDeepDestructurePaths?: string[];
}

export function fileDestructureDepth(
  options: CompilePolicy & DepthPaths,
  root: string,
  file: string,
) {
  const paths =
    options.maxDestructureDepthPaths ?? options.noDeepDestructurePaths;
  if (
    paths &&
    !options.noDeepDestructure &&
    !isPathPolicyEnabled(paths, root, file)
  )
    return undefined;
  return (
    options.maxDestructureDepth ??
    (paths || options.noDeepDestructure
      ? DEFAULT_MAX_DESTRUCTURE_DEPTH
      : undefined)
  );
}

export interface FunkScriptProjectConfig
  extends
    Omit<
      CompilePolicy,
      ScopedPolicy | "noDeepDestructure" | "maxDestructureDepth"
    >,
    Partial<Record<ScopedPolicy, boolean | string[]>> {
  format?: FormatSettings;
  entry?: string[];
  noDeepDestructure?: boolean | string[];
  maxDestructureDepth?: number | ScopedDepth;
  effectOnly?: string[];
  ruleSettings?: RuleSettings;
}

const CONFIG_GROUPS = {
  rules: [
    "maxMatchDepth",
    "maxDestructureDepth",
    "noDeepDestructure",
    "allowEffectReturnBind",
    ...SCOPED_RULES,
  ],
  boundaries: [...SCOPED_BOUNDARIES, "effectOnly"],
  compiler: ["modularEffectImports"],
} as const satisfies Record<string, readonly (keyof FunkScriptProjectConfig)[]>;
const RULE_FIELDS = [...CONFIG_GROUPS.rules, "strict", ...RULE_NAMES];
const CONFIG_FIELDS = [
  "entry",
  "format",
  ...Object.keys(CONFIG_GROUPS),
  ...Object.values(CONFIG_GROUPS).flat(),
];
export const DEFAULT_MAX_MATCH_DEPTH = 2;
export const DEFAULT_MAX_DESTRUCTURE_DEPTH = 2;
const MIN_DESTRUCTURE_DEPTH = 1;
const MAX_DESTRUCTURE_DEPTH = 10;
const FORMAT_BOUNDS = {
  indentSize: { min: 1, max: 8 },
  lineWidth: { min: 40, max: 240 },
} as const;

function* configFields(record: RecordExpression): Iterable<FieldEntry> {
  const seen = new Set<string>();
  const addField = (name: string) => {
    if (seen.has(name)) throw new Error(`duplicate config field '${name}'`);
    seen.add(name);
  };
  for (const entry of record.entries) {
    if (entry.kind !== "FieldEntry" || !CONFIG_FIELDS.includes(entry.key.name))
      throw new Error(
        `config accepts only ${CONFIG_FIELDS.map((field) => `'${field}'`).join(", ")}`,
      );
    const name = entry.key.name;
    addField(name);
    if (!Object.hasOwn(CONFIG_GROUPS, name)) {
      yield entry;
      continue;
    }
    if (entry.value.kind !== "RecordExpression")
      throw new Error(`${name} must be a literal record`);
    const allowed: readonly string[] =
      name === "rules"
        ? RULE_FIELDS
        : CONFIG_GROUPS[name as keyof typeof CONFIG_GROUPS];
    for (const field of entry.value.entries) {
      if (field.kind !== "FieldEntry" || !allowed.includes(field.key.name))
        throw new Error(
          `${name} accepts only ${allowed.map((key) => `'${key}'`).join(", ")}`,
        );
      addField(field.key.name);
      yield field;
    }
  }
}

function readRuleSeverity(name: string, value: Expression): RuleSeverity {
  if (
    value.kind === "StringLiteral" &&
    value.parts.every((part) => part.kind === "StringRawPart")
  ) {
    const severity = value.parts.map((part) => part.value).join("");
    if (severity === "off" || severity === "warning" || severity === "error")
      return severity;
  }
  throw new Error(`${name} must be 'off', 'warning', or 'error'`);
}

function readRuleLimit(name: string, value: Expression): number {
  if (
    value.kind !== "NumberLiteral" ||
    !Number.isSafeInteger(value.value) ||
    value.value < 1
  ) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value.value;
}

function readRuleSetting(
  settings: RuleSettings,
  name: RuleName,
  value: Expression,
): void {
  const fieldName = `rules.${name}`;
  if (!isNumericRule(name) || value.kind === "StringLiteral") {
    settings[name] = readRuleSeverity(fieldName, value);
    return;
  }
  if (value.kind !== "RecordExpression") {
    settings[name] = readRuleLimit(fieldName, value);
    return;
  }
  let limit: number | undefined;
  let severity: RuleSeverity | undefined;
  for (const field of value.entries) {
    if (
      field.kind !== "FieldEntry" ||
      (field.key.name !== "limit" && field.key.name !== "severity")
    ) {
      throw new Error(`${fieldName} accepts only 'limit' and 'severity'`);
    }
    if (field.key.name === "limit") {
      if (limit !== undefined)
        throw new Error(`duplicate config field '${fieldName}.limit'`);
      limit = readRuleLimit(`${fieldName}.limit`, field.value);
    } else {
      if (severity !== undefined)
        throw new Error(`duplicate config field '${fieldName}.severity'`);
      severity = readRuleSeverity(`${fieldName}.severity`, field.value);
    }
  }
  if (limit === undefined || severity === undefined)
    throw new Error(`${fieldName} must contain both 'limit' and 'severity'`);
  settings[name] = { limit, severity };
}

function isScopedPolicy(name: string): name is ScopedPolicy {
  return SCOPED_POLICIES.some((key) => key === name);
}

function readPaths(name: string, value: Expression): string[] {
  if (value.kind !== "ArrayExpression")
    throw new Error(name + " must be an array of paths");
  const directories: string[] = [];
  for (const item of value.elements) {
    if (
      !item ||
      item.kind !== "StringLiteral" ||
      item.parts.some((part) => part.kind !== "StringRawPart")
    )
      throw new Error(`${name} must contain literal directory paths`);
    const directory = item.parts
      .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
      .join("");
    if (
      !directory ||
      path.isAbsolute(directory) ||
      directory.split(/[\\/]/).includes("..")
    )
      throw new Error(`${name} paths must be within the project root`);
    directories.push(directory);
  }

  return directories;
}

function readDepthLimit(value: Expression): number {
  if (
    value.kind !== "NumberLiteral" ||
    !Number.isInteger(value.value) ||
    value.value < MIN_DESTRUCTURE_DEPTH ||
    value.value > MAX_DESTRUCTURE_DEPTH
  )
    throw new Error(
      `maxDestructureDepth must be an integer between ${MIN_DESTRUCTURE_DEPTH} and ${MAX_DESTRUCTURE_DEPTH}`,
    );
  return value.value;
}

function readDepth(value: Expression): number | ScopedDepth {
  if (value.kind !== "RecordExpression") return readDepthLimit(value);
  let limit: number | undefined;
  let paths: string[] | undefined;
  for (const field of value.entries) {
    if (
      field.kind !== "FieldEntry" ||
      !["limit", "paths"].includes(field.key.name)
    )
      throw new Error("maxDestructureDepth accepts only 'limit' and 'paths'");
    if (field.key.name === "limit") {
      if (limit !== undefined)
        throw new Error("duplicate config field 'maxDestructureDepth.limit'");
      limit = readDepthLimit(field.value);
    } else {
      if (paths !== undefined)
        throw new Error("duplicate config field 'maxDestructureDepth.paths'");
      paths = readPaths("maxDestructureDepth.paths", field.value);
    }
  }
  if (limit === undefined || !paths)
    throw new Error(
      "maxDestructureDepth must contain both 'limit' and 'paths'",
    );
  return { limit, paths };
}

/** Normalize legacy boolean and directory settings at the input boundary. */
export function configuredDepth(config: FunkScriptProjectConfig) {
  const depth = config.maxDestructureDepth;
  const legacy = config.noDeepDestructure;
  if (typeof depth === "object") {
    if (legacy !== undefined)
      throw new Error(
        "scoped maxDestructureDepth conflicts with noDeepDestructure",
      );
    return depth;
  }
  if (Array.isArray(legacy))
    return { limit: depth ?? DEFAULT_MAX_DESTRUCTURE_DEPTH, paths: legacy };
  return depth ?? (legacy ? DEFAULT_MAX_DESTRUCTURE_DEPTH : undefined);
}

/** Read a literal FunkScript record without compiling or executing project code. */
export function loadProjectConfig(cwd: string): FunkScriptProjectConfig {
  const file = path.resolve(cwd, "funkscript.config.fun");
  let source: string;
  try {
    source = fs.readFileSync(file, "utf8");
  } catch (error: unknown) {
    if ((error as { code?: string })?.code === "ENOENT") return {};
    throw error;
  }
  try {
    const ast = new Parser(
      new Lexer(source, file).tokenize(),
      file,
      source,
    ).parse();
    if (ast.body.length !== 1 || ast.body[0].kind !== "ExportDeclaration")
      throw new Error("expected only 'export config = { ... }'");
    const binding = ast.body[0].declaration;
    if (
      binding.kind !== "BindingDeclaration" ||
      binding.id.kind !== "Identifier" ||
      binding.id.name !== "config" ||
      binding.init.kind !== "RecordExpression"
    ) {
      throw new Error("expected 'export config = { ... }'");
    }
    const config: FunkScriptProjectConfig = {};
    for (const entry of configFields(binding.init)) {
      const name = entry.key.name;
      if (name === "strict") {
        if (entry.value.kind !== "BooleanLiteral")
          throw new Error("rules.strict must be a boolean");
        (config.ruleSettings ??= {}).strict = entry.value.value;
      } else if (isRuleName(name)) {
        readRuleSetting((config.ruleSettings ??= {}), name, entry.value);
      } else if (name === "allowEffectReturnBind") {
        if (entry.value.kind !== "BooleanLiteral")
          throw new Error("allowEffectReturnBind must be a boolean");
        config.allowEffectReturnBind = entry.value.value;
      } else if (name === "maxMatchDepth") {
        if (
          entry.value.kind !== "NumberLiteral" ||
          !Number.isInteger(entry.value.value) ||
          entry.value.value < 0
        ) {
          throw new Error("maxMatchDepth must be a non-negative integer");
        }
        config.maxMatchDepth = entry.value.value;
      } else if (name === "maxDestructureDepth") {
        config.maxDestructureDepth = readDepth(entry.value);
      } else if (name === "format") {
        if (entry.value.kind !== "RecordExpression")
          throw new Error("format must be a literal record");
        const format: NonNullable<FunkScriptProjectConfig["format"]> = {};
        for (const field of entry.value.entries) {
          if (
            field.kind !== "FieldEntry" ||
            !Object.hasOwn(FORMAT_DEFAULTS, field.key.name)
          )
            throw new Error(
              "format accepts only indentSize, lineWidth, and pipelineStyle",
            );
          if (field.key.name === "pipelineStyle") {
            if (
              field.value.kind !== "StringLiteral" ||
              field.value.parts.some((part) => part.kind !== "StringRawPart")
            )
              throw new Error(
                "format.pipelineStyle must be 'bare' or 'qualified'",
              );
            const value = field.value.parts
              .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
              .join("");
            if (value !== "bare" && value !== "qualified")
              throw new Error(
                "format.pipelineStyle must be 'bare' or 'qualified'",
              );
            if (format.pipelineStyle !== undefined)
              throw new Error("duplicate format field 'pipelineStyle'");
            format.pipelineStyle = value;
            continue;
          }
          const key = field.key.name as "indentSize" | "lineWidth";
          if (format[key] !== undefined)
            throw new Error(`duplicate format field '${key}'`);
          const { min, max } = FORMAT_BOUNDS[key];
          if (
            field.value.kind !== "NumberLiteral" ||
            !Number.isInteger(field.value.value) ||
            field.value.value < min ||
            field.value.value > max
          )
            throw new Error(
              `${key} must be an integer between ${min} and ${max}`,
            );
          format[key] = field.value.value;
        }
        config.format = format;
      } else if (name === "entry" || name === "effectOnly") {
        config[name] = readPaths(name, entry.value);
      } else if (name === "modularEffectImports") {
        if (entry.value.kind !== "BooleanLiteral")
          throw new Error(name + " must be a boolean");
        config[name] = entry.value.value;
      } else if (isScopedPolicy(name) || name === "noDeepDestructure") {
        if (entry.value.kind === "BooleanLiteral")
          config[name] = entry.value.value;
        else if (entry.value.kind === "ArrayExpression")
          config[name] = readPaths(name, entry.value);
        else throw new Error(name + " must be a boolean or an array of paths");
      } else throw new Error("unknown config field " + name);
    }
    const depth = configuredDepth(config);
    delete config.noDeepDestructure;
    if (depth !== undefined) config.maxDestructureDepth = depth;
    return config;
  } catch (error: unknown) {
    throw new Error(
      `${file}: invalid FunkScript config: ${toErrorMessage(error)}`,
    );
  }
}

/** Represent the effective settings in the grouped project config layout. */
export function effectiveProjectConfig(config: FunkScriptProjectConfig) {
  const rules = resolveRuleSettings(config.ruleSettings);
  return {
    entry: config.entry ?? null,
    rules: {
      maxMatchDepth: config.maxMatchDepth ?? DEFAULT_MAX_MATCH_DEPTH,
      maxDestructureDepth: configuredDepth(config) ?? null,
      allowEarlyReturns: config.allowEarlyReturns ?? false,
      allowEffectReturnBind: config.allowEffectReturnBind ?? true,
      allowHoles: config.allowHoles ?? false,
      barePipelines: config.barePipelines ?? false,
      strict: config.ruleSettings?.strict ?? false,
      ...(Object.fromEntries(
        RULE_NAMES.map((name) => [
          name,
          isNumericRule(name) ? rules[name] : rules[name].severity,
        ]),
      ) as {
        [K in RuleName]: (typeof rules)[K] extends { limit: number }
          ? (typeof rules)[K]
          : RuleSeverity;
      }),
    },
    boundaries: {
      noTs: config.noTs ?? false,
      noGlobalThis: config.noGlobalThis ?? false,
      effectOnly: config.effectOnly ?? [],
    },
    compiler: {
      modularEffectImports: config.modularEffectImports ?? false,
    },
    format: {
      indentSize: config.format?.indentSize ?? FORMAT_DEFAULTS.indentSize,
      lineWidth: config.format?.lineWidth ?? FORMAT_DEFAULTS.lineWidth,
      pipelineStyle:
        config.barePipelines === true
          ? "bare"
          : (config.format?.pipelineStyle ?? FORMAT_DEFAULTS.pipelineStyle),
    },
  };
}

/** Find and load the nearest project policy for a source file. */
export function loadProjectConfigForFile(filename: string): {
  root: string;
  config: FunkScriptProjectConfig;
} {
  let dir = path.dirname(path.resolve(filename));
  for (;;) {
    if (fs.existsSync(path.join(dir, "funkscript.config.fun")))
      return { root: dir, config: loadProjectConfig(dir) };
    const parent = path.dirname(dir);
    if (parent === dir) return { root: process.cwd(), config: {} };
    dir = parent;
  }
}

/** Whether a policy applies globally or to a directory containing the source. */
export function isPathPolicyEnabled(
  value: boolean | readonly string[] | undefined,
  cwd: string,
  filename: string,
): boolean {
  if (typeof value === "boolean") return value;
  const file = path.resolve(cwd, filename);
  return (value ?? []).some((directory) => {
    const relative = path.relative(path.resolve(cwd, directory), file);
    return (
      relative !== "" &&
      !relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative)
    );
  });
}

export function isEffectOnlyFile(
  config: FunkScriptProjectConfig,
  cwd: string,
  filename: string,
): boolean {
  return isPathPolicyEnabled(config.effectOnly, cwd, filename);
}

/** Find the nearest project config for an editor document. */
export function loadFormatConfigForFile(
  filename: string,
): FunkScriptProjectConfig["format"] {
  const { root, config } = loadProjectConfigForFile(filename);
  return isPathPolicyEnabled(config.barePipelines, root, filename)
    ? { ...config.format, pipelineStyle: "bare" }
    : config.format;
}
