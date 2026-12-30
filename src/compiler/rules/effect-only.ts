import type { Program } from "../../ast/types.js";
import { walkAst } from "../../ast/walk.js";
import { FunkScriptError } from "../../errors.js";
import * as path from "node:path";
import type { CompileOptions } from "../../compiler.js";
import { nodeCompilerFileSystem } from "../host.js";
import { isPathPolicyEnabled } from "../project-config.js";
import { isPropertyName, validateNoTs } from "./source-restrictions.js";
/** Conservative source-level Effect ecosystem boundary; this is not a purity proof. */
export function validateEffectOnly(
  ast: Program,
  options?: CompileOptions,
  filename = "<anonymous>",
): void {
  const forbiddenGlobals = new Set([
    "globalThis",
    "global",
    "window",
    "self",
    "process",
    "console",
    "fetch",
    "require",
    "eval",
    "Function",
    "Date",
    "setTimeout",
    "setInterval",
    "clearTimeout",
    "clearInterval",
    "queueMicrotask",
    "WebSocket",
    "XMLHttpRequest",
    "Bun",
    "Deno",
  ]);
  validateNoTs(ast);
  walkAst(ast, (node, parent, property) => {
    if (
      node.kind === "ImportDeclaration" ||
      node.kind === "ExportFromDeclaration"
    ) {
      const parts = node.source.parts;
      const name = parts
        .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
        .join("");
      if (
        !name.startsWith("./") &&
        !name.startsWith("../") &&
        name !== "effect" &&
        !name.startsWith("effect/") &&
        !name.startsWith("@effect/")
      ) {
        throw new FunkScriptError(
          `Effect-only policy disallows import '${name}'; use an Effect ecosystem package or a local module`,
          node.span,
        );
      }
      if (
        (name.startsWith("./") || name.startsWith("../")) &&
        options?.effectOnlyDirectories
      ) {
        const root = options.policyRoot ?? process.cwd();
        const source = options.sourcePath ?? filename;
        const target = path.resolve(
          path.dirname(path.resolve(root, source)),
          name,
        );
        const stem = target.replace(/\.(?:js|jsx|ts|tsx|fun|funx)$/, "");
        if (!isPathPolicyEnabled(options.effectOnlyDirectories, root, target)) {
          throw new FunkScriptError(
            `Effect-only local import '${name}' must remain within an Effect-only directory`,
            node.span,
          );
        }
        const nonFunSources = [
          target,
          `${stem}.js`,
          `${stem}.jsx`,
          `${stem}.ts`,
          `${stem}.tsx`,
          `${stem}.mjs`,
          `${stem}.cjs`,
        ].filter((file) => /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(file));
        const existsOnHost = (file: string) =>
          (nodeCompilerFileSystem.pathExists?.(file) ??
            nodeCompilerFileSystem.fileExists(file)) ||
          options.virtualSources?.has(file);
        if (nonFunSources.some(existsOnHost)) {
          throw new FunkScriptError(
            `Effect-only local import '${name}' resolves to a JavaScript or TypeScript file`,
            node.span,
          );
        }
        const funSources = [
          target,
          `${stem}.fun`,
          `${stem}.funx`,
          path.join(target, "index.fun"),
          path.join(target, "index.funx"),
        ].filter((file) => /\.funx?$/.test(file));
        const resolved = funSources.find(existsOnHost);
        if (!resolved)
          throw new FunkScriptError(
            `Effect-only local import '${name}' must resolve to a FunkScript source file`,
            node.span,
          );
        const pathExists = (file: string) =>
          nodeCompilerFileSystem.pathExists?.(file) ??
          nodeCompilerFileSystem.fileExists(file);
        const realpath = (file: string) =>
          nodeCompilerFileSystem.realpath?.(file) ?? file;
        if (pathExists(resolved)) {
          const real = realpath(resolved);
          const realDirs = options.effectOnlyDirectories.map((directory) => {
            const absolute = path.resolve(root, directory);
            return pathExists(absolute) ? realpath(absolute) : absolute;
          });
          if (
            !/\.funx?$/.test(real) ||
            !isPathPolicyEnabled(realDirs, root, real)
          ) {
            throw new FunkScriptError(
              `Effect-only local import '${name}' must resolve to FunkScript inside an Effect-only directory`,
              node.span,
            );
          }
        }
      }
    }
    if (
      node.kind === "JsExpression" ||
      (node.kind === "BindingDeclaration" && node.isJs)
    )
      throw new FunkScriptError(
        "Effect-only policy disallows 'js' interop; use Effect ecosystem APIs",
        node.span,
      );
    if (
      node.kind === "SchemaDeclaration" &&
      node.body.kind === "ImportedTsSchema"
    )
      throw new FunkScriptError(
        "Effect-only policy disallows TypeScript-derived schemas",
        node.span,
      );

    if (
      (node.kind === "Identifier" || node.kind === "UpperIdentifier") &&
      forbiddenGlobals.has(node.name) &&
      !isPropertyName(parent, property)
    ) {
      throw new FunkScriptError(
        `Effect-only policy disallows '${node.name}'; use an Effect ecosystem API`,
        node.span,
      );
    }
  });
}
