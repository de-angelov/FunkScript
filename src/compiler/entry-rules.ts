import * as path from "node:path";
import * as syncFs from "node:fs";
import type { Program } from "../ast/types.js";
import { isFileNotFoundError } from "../errors.js";
import { astName, astChild, type AstInspectNode } from "./ast-inspection.js";
import {
  loadProjectConfig,
  type FunScriptProjectConfig,
} from "./project-config.js";

function matchesConfiguredEntries(
  funPath: string,
  cwd: string,
  entries: readonly string[],
): boolean {
  const resolvedFunPath = path.resolve(cwd, funPath);
  for (const entry of entries) {
    if (typeof entry !== "string" || entry.length === 0) continue;
    const resolvedEntry = path.resolve(cwd, entry);
    if (resolvedFunPath === resolvedEntry) return true;
    const relative = path.relative(resolvedEntry, resolvedFunPath);
    if (
      relative !== "" &&
      relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    ) {
      return true;
    }
  }
  return false;
}

function loadExplicitEntryConfig(
  cwd: string,
  projectConfig?: FunScriptProjectConfig,
): readonly string[] | undefined {
  const funConfig = projectConfig ?? loadProjectConfig(cwd);
  if (Array.isArray(funConfig.entry)) {
    return funConfig.entry;
  }

  try {
    const configPath = path.join(cwd, "funscript.json");
    if (syncFs.existsSync(configPath)) {
      const config = JSON.parse(syncFs.readFileSync(configPath, "utf8")) as {
        entry?: unknown;
      };
      if (Array.isArray(config.entry)) {
        return config.entry.filter(
          (entry): entry is string => typeof entry === "string",
        );
      }
    }
  } catch (error) {
    if (!isFileNotFoundError(error) && !(error instanceof SyntaxError)) {
      throw error;
    }
  }

  return undefined;
}

function isDefaultEntryFilename(funPath: string, cwd: string): boolean {
  const resolvedCwd = path.resolve(cwd);
  const resolvedFunPath = path.resolve(resolvedCwd, funPath);
  const relPath = path.relative(resolvedCwd, resolvedFunPath);
  if (
    relPath !== "" &&
    relPath !== ".." &&
    !relPath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relPath)
  ) {
    const normRel = path.normalize(relPath);
    return (
      normRel === "main.fun" ||
      normRel === "main.funx" ||
      normRel === path.join("src", "main.fun") ||
      normRel === path.join("src", "main.funx")
    );
  }
  const baseName = path.basename(resolvedFunPath);
  return baseName === "main.fun" || baseName === "main.funx";
}

function exportsMain(ast: Program | undefined): boolean {
  if (!ast?.body || !Array.isArray(ast.body)) return false;
  for (const stmt of ast.body as unknown as Array<Record<string, unknown>>) {
    if (
      stmt.kind === "ExportDeclaration" &&
      (stmt.declaration as { id?: { name?: string } } | undefined)?.id?.name ===
        "main"
    ) {
      return true;
    }
    if (
      stmt.kind === "ExportFromDeclaration" &&
      Array.isArray(stmt.specifiers) &&
      (stmt.specifiers as Array<{ local?: { name?: string } }>).some(
        (s) => s.local?.name === "main",
      )
    ) {
      return true;
    }
  }
  return false;
}

export function isEntryModule(
  funPath: string,
  ast?: Program,
  cwd: string = process.cwd(),
  projectConfig?: FunScriptProjectConfig,
): boolean {
  const explicitEntries = loadExplicitEntryConfig(cwd, projectConfig);
  if (explicitEntries !== undefined) {
    return matchesConfiguredEntries(funPath, cwd, explicitEntries);
  }

  if (isDefaultEntryFilename(funPath, cwd)) return true;
  if (exportsMain(ast)) return true;
  return false;
}

const EFFECT_RUNNER_FUNCTIONS = new Set([
  "runPromise",
  "runSync",
  "runFork",
  "runPromiseExit",
  "runSyncExit",
  "runMain",
  "runCallback",
]);

const EFFECT_RUNNER_MODULES = new Set([
  "Effect",
  "Runtime",
  "ManagedRuntime",
  "NodeRuntime",
  "BunRuntime",
]);

export function getEffectRunnerName(
  node: AstInspectNode | null | undefined,
): string | null {
  if (!node) return null;
  if (node.kind === "MemberExpression") {
    const objName = astName(astChild(node, "object"));
    const propName = astName(astChild(node, "property"));
    if (objName === "ManagedRuntime" && propName === "make") {
      return "ManagedRuntime.make";
    }
    if (
      objName &&
      propName &&
      EFFECT_RUNNER_MODULES.has(objName) &&
      EFFECT_RUNNER_FUNCTIONS.has(propName)
    ) {
      return `${objName}.${propName}`;
    }
  } else if (node.kind === "Identifier") {
    const name = astName(node);
    if (name && EFFECT_RUNNER_FUNCTIONS.has(name)) {
      return name;
    }
  }
  return null;
}
