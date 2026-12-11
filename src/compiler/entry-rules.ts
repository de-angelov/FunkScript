import * as path from "node:path";
import type { ASTNode, Program } from "../ast/types.js";
import {
  loadProjectConfig,
  type FunkScriptProjectConfig,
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
  projectConfig?: FunkScriptProjectConfig,
): readonly string[] | undefined {
  const funConfig = projectConfig ?? loadProjectConfig(cwd);
  return Array.isArray(funConfig.entry) ? funConfig.entry : undefined;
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
  for (const stmt of ast.body) {
    if (
      stmt.kind === "ExportDeclaration" &&
      "id" in stmt.declaration &&
      "name" in stmt.declaration.id &&
      stmt.declaration.id.name === "main"
    ) {
      return true;
    }
    if (
      stmt.kind === "ExportFromDeclaration" &&
      stmt.specifiers.some((s) => s.local.name === "main")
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
  projectConfig?: FunkScriptProjectConfig,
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
  node: ASTNode | null | undefined,
): string | null {
  if (!node) return null;
  if (node.kind === "MemberExpression") {
    const objName =
      node.object.kind === "Identifier" ||
      node.object.kind === "UpperIdentifier"
        ? node.object.name
        : undefined;
    const propName = node.property.name;
    if (objName === "ManagedRuntime" && propName === "make") {
      return "ManagedRuntime.make";
    }
    if (
      objName &&
      EFFECT_RUNNER_MODULES.has(objName) &&
      EFFECT_RUNNER_FUNCTIONS.has(propName)
    ) {
      return `${objName}.${propName}`;
    }
  } else if (node.kind === "Identifier") {
    if (EFFECT_RUNNER_FUNCTIONS.has(node.name)) {
      return node.name;
    }
  }
  return null;
}
