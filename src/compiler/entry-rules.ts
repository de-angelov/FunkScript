import * as path from "node:path";
import * as syncFs from "node:fs";
import type { Program } from "../ast/types.js";
import { isFileNotFoundError } from "../errors.js";
import { astName, astChild, type AstInspectNode } from "./ast-inspection.js";

export function isEntryModule(
  funPath: string,
  ast?: Program,
  cwd: string = process.cwd(),
): boolean {
  const normPath = path.normalize(funPath);
  const baseName = path.basename(normPath);
  if (baseName === "main.fun" || baseName === "main.funx") return true;

  if (ast?.body && Array.isArray(ast.body)) {
    for (const stmt of ast.body as unknown as Array<Record<string, unknown>>) {
      if (
        stmt.kind === "ExportDeclaration" &&
        (stmt.declaration as { id?: { name?: string } } | undefined)?.id
          ?.name === "main"
      ) {
        return true;
      }
      if (
        stmt.kind === "BindingDeclaration" &&
        (stmt.id as { name?: string } | undefined)?.name === "main"
      ) {
        return true;
      }
      if (
        stmt.kind === "ExportFromDeclaration" &&
        Array.isArray(stmt.specifiers)
      ) {
        if (
          (
            stmt.specifiers as Array<{
              exported?: { name?: string };
              local?: { name?: string };
            }>
          ).some((s) => s.exported?.name === "main" || s.local?.name === "main")
        ) {
          return true;
        }
      }
    }
  }

  try {
    const configPath = path.join(cwd, "funscript.json");
    if (syncFs.existsSync(configPath)) {
      const config = JSON.parse(syncFs.readFileSync(configPath, "utf8")) as {
        entry?: unknown;
      };
      if (Array.isArray(config.entry)) {
        for (const entry of config.entry) {
          if (typeof entry !== "string") continue;
          const resolvedEntry = path.normalize(path.resolve(cwd, entry));
          if (
            normPath === resolvedEntry ||
            normPath.endsWith(path.normalize(entry))
          ) {
            return true;
          }
        }
      }
    }
  } catch (error) {
    if (!isFileNotFoundError(error) && !(error instanceof SyntaxError)) {
      throw error;
    }
  }

  return false;
}

const EFFECT_RUNNER_FUNCTIONS = new Set([
  "runPromise",
  "runSync",
  "runFork",
  "runPromiseExit",
  "runSyncExit",
  "runMain",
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
