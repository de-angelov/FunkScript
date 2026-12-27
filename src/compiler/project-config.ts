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

export interface FunkScriptProjectConfig {
  format?: {
    indentSize?: number;
    lineWidth?: number;
    pipelineStyle?: "bare" | "qualified";
  };
  entry?: string[];
  noTs?: boolean | string[];
  noGlobalThis?: boolean | string[];
  barePipelines?: boolean | string[];
  noDeepDestructure?: boolean | string[];
  maxDestructureDepth?: number;
  maxMatchDepth?: number;
  effectOnly?: string[];
  modularEffectImports?: boolean;
  /** Export compatibility decoders even without local references (default true). */
  exportFromUnknown?: boolean;
  allowHoles?: boolean | string[];
  allowEarlyReturns?: boolean | string[];
  allowEffectReturnBind?: boolean;
  ruleSettings?: RuleSettings;
}

const CONFIG_GROUPS = {
  rules: [
    "maxMatchDepth",
    "maxDestructureDepth",
    "noDeepDestructure",
    "allowEarlyReturns",
    "allowEffectReturnBind",
    "allowHoles",
    "barePipelines",
  ],
  boundaries: ["noTs", "noGlobalThis", "effectOnly"],
  compiler: ["modularEffectImports", "exportFromUnknown"],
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
        if (
          entry.value.kind !== "NumberLiteral" ||
          !Number.isInteger(entry.value.value) ||
          entry.value.value < MIN_DESTRUCTURE_DEPTH ||
          entry.value.value > MAX_DESTRUCTURE_DEPTH
        ) {
          throw new Error(
            `maxDestructureDepth must be an integer between ${MIN_DESTRUCTURE_DEPTH} and ${MAX_DESTRUCTURE_DEPTH}`,
          );
        }
        config.maxDestructureDepth = entry.value.value;
      } else if (name === "format") {
        if (entry.value.kind !== "RecordExpression")
          throw new Error("format must be a literal record");
        const format: NonNullable<FunkScriptProjectConfig["format"]> = {};
        for (const field of entry.value.entries) {
          if (
            field.kind !== "FieldEntry" ||
            !["indentSize", "lineWidth", "pipelineStyle"].includes(
              field.key.name,
            )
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
      } else if (entry.value.kind === "ArrayExpression") {
        if (name === "modularEffectImports" || name === "exportFromUnknown")
          throw new Error(`${name} must be a boolean`);
        const directories: string[] = [];
        for (const item of entry.value.elements) {
          if (
            !item ||
            item.kind !== "StringLiteral" ||
            item.parts.some((part) => part.kind !== "StringRawPart")
          )
            throw new Error(`${name} must contain literal directory paths`);
          const value = item.parts
            .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
            .join("");
          if (
            !value ||
            path.isAbsolute(value) ||
            value.split(/[\\/]/).includes("..")
          )
            throw new Error(`${name} paths must be within the project root`);
          directories.push(value);
        }
        if (name === "entry") config.entry = directories;
        else if (name === "effectOnly") config.effectOnly = directories;
        else
          config[
            name as
              | "noTs"
              | "noGlobalThis"
              | "barePipelines"
              | "noDeepDestructure"
              | "allowHoles"
              | "allowEarlyReturns"
          ] = directories;
      } else {
        if (
          name === "entry" ||
          name === "effectOnly" ||
          entry.value.kind !== "BooleanLiteral"
        )
          throw new Error(
            `${name} must be ${name === "entry" || name === "effectOnly" ? "an array of paths" : name === "modularEffectImports" || name === "exportFromUnknown" ? "a boolean" : "a boolean or an array of paths"}`,
          );
        config[
          name as
            | "noTs"
            | "noGlobalThis"
            | "barePipelines"
            | "exportFromUnknown"
            | "modularEffectImports"
            | "noDeepDestructure"
            | "allowHoles"
            | "allowEarlyReturns"
        ] = entry.value.value;
      }
    }
    return config;
  } catch (error: unknown) {
    throw new Error(
      `${file}: invalid FunkScript config: ${toErrorMessage(error)}`,
    );
  }
}

/** Represent the effective settings in the grouped project config layout. */
export function effectiveProjectConfig(config: FunkScriptProjectConfig) {
  const noDeepDestructure = config.noDeepDestructure ?? false;
  const restrictsDestructuring =
    noDeepDestructure === true ||
    (Array.isArray(noDeepDestructure) && noDeepDestructure.length > 0);
  const rules = resolveRuleSettings(config.ruleSettings);
  return {
    entry: config.entry ?? null,
    rules: {
      maxMatchDepth: config.maxMatchDepth ?? DEFAULT_MAX_MATCH_DEPTH,
      maxDestructureDepth:
        config.maxDestructureDepth ??
        (restrictsDestructuring ? DEFAULT_MAX_DESTRUCTURE_DEPTH : null),
      noDeepDestructure,
      allowEarlyReturns: config.allowEarlyReturns ?? false,
      allowEffectReturnBind: config.allowEffectReturnBind ?? true,
      allowHoles: config.allowHoles ?? false,
      barePipelines: config.barePipelines ?? false,
      strict: config.ruleSettings?.strict ?? false,
      noOrDie: rules.noOrDie.severity,
      noSwallowedErrors: rules.noSwallowedErrors.severity,
      preservePublicApi: rules.preservePublicApi.severity,
      preserveErrorChannels: rules.preserveErrorChannels.severity,
      noNewEscapes: rules.noNewEscapes.severity,
      noUnusedBindings: rules.noUnusedBindings.severity,
      requireExplicitExports: rules.requireExplicitExports.severity,
      noWildcardMatch: rules.noWildcardMatch.severity,
      requireTailrec: rules.requireTailrec.severity,
      noConsole: rules.noConsole.severity,
      preferOption: rules.preferOption.severity,
      requireTypedErrors: rules.requireTypedErrors.severity,
      noBrandWidening: rules.noBrandWidening.severity,
      noSentinelValue: rules.noSentinelValue.severity,
      noDuplicateSchema: rules.noDuplicateSchema.severity,
      noInvalidState: rules.noInvalidState.severity,
      noLossyFallback: rules.noLossyFallback.severity,
      requireCheckedCallbacks: rules.requireCheckedCallbacks.severity,
      maxFunctionLength: rules.maxFunctionLength,
      maxParameters: rules.maxParameters,
      maxPipelineLength: rules.maxPipelineLength,
    },
    boundaries: {
      noTs: config.noTs ?? false,
      noGlobalThis: config.noGlobalThis ?? false,
      effectOnly: config.effectOnly ?? [],
    },
    compiler: {
      exportFromUnknown: config.exportFromUnknown ?? true,
      modularEffectImports: config.modularEffectImports ?? false,
    },
    format: {
      indentSize: config.format?.indentSize ?? 2,
      lineWidth: config.format?.lineWidth ?? 100,
      pipelineStyle:
        config.barePipelines === true
          ? "bare"
          : (config.format?.pipelineStyle ?? "bare"),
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
