import * as fs from "node:fs";
import * as path from "node:path";
import { toErrorMessage } from "../errors.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";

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
  effectOnly?: string[];
  modularEffectImports?: boolean;
  allowHoles?: boolean | string[];
  allowEarlyReturns?: boolean | string[];
}

const CONFIG_FIELDS = [
  "entry",
  "noTs",
  "noGlobalThis",
  "barePipelines",
  "effectOnly",
  "format",
  "modularEffectImports",
  "noDeepDestructure",
  "maxDestructureDepth",
  "allowHoles",
  "allowEarlyReturns",
];
const MIN_DESTRUCTURE_DEPTH = 1;
const MAX_DESTRUCTURE_DEPTH = 10;
const FORMAT_BOUNDS = {
  indentSize: { min: 1, max: 8 },
  lineWidth: { min: 40, max: 240 },
} as const;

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
    const seen = new Set<string>();
    for (const entry of binding.init.entries) {
      if (
        entry.kind !== "FieldEntry" ||
        !CONFIG_FIELDS.includes(entry.key.name)
      ) {
        throw new Error(
          `config accepts only ${CONFIG_FIELDS.slice(0, -1)
            .map((field) => `'${field}'`)
            .join(", ")}, and '${CONFIG_FIELDS.at(-1)}'`,
        );
      }
      const name = entry.key.name;
      if (seen.has(name)) throw new Error(`duplicate config field '${name}'`);
      seen.add(name);
      if (name === "maxDestructureDepth") {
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
        if (name === "modularEffectImports")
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
            `${name} must be ${name === "entry" || name === "effectOnly" ? "an array of paths" : name === "modularEffectImports" ? "a boolean" : "a boolean or an array of paths"}`,
          );
        config[
          name as
            | "noTs"
            | "noGlobalThis"
            | "barePipelines"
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
  let dir = path.dirname(path.resolve(filename));
  for (;;) {
    if (fs.existsSync(path.join(dir, "funkscript.config.fun")))
      return loadProjectConfig(dir).format;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}
