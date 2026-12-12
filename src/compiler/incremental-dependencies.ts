import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import type { Program } from "../ast/types.js";
import { Lexer } from "../lexer/lexer.js";
import { Parser } from "../parser/parser.js";
import { walkAst } from "../ast/walk.js";
import {
  FunkScriptError,
  isFileNotFoundError,
  isModuleNotFoundError,
} from "../errors.js";
import { packageFingerprint } from "./package-fingerprint.js";
import { resolveFunModule, sourceFileExists } from "./modules/resolution.js";

/**
 * Fingerprint only dependency graphs entirely represented by this snapshot.
 * Unresolvable packages, JS/TS or filesystem dependencies are not cached.
 * Installed package trees and declared dependencies are fingerprinted.
 */
export function incrementalDependencyKeys(
  sources: ReadonlyMap<string, string>,
  cwd: string,
  parsedSources?: ReadonlyMap<string, { source: string; ast: Program }>,
): Map<string, string | undefined> {
  const graph = new Map<
    string,
    { dependencies: string[]; packages: string[]; safe: boolean }
  >();
  const packageKeys = new Map<string, string | undefined>();
  const environments = new Map<string, string | undefined>();
  const environmentFor = (filename: string): string | undefined => {
    const directory = path.dirname(filename);
    if (environments.has(directory)) return environments.get(directory);
    const hash = createHash("sha256");
    let current = directory;
    try {
      for (;;) {
        for (const name of ["package.json", "tsconfig.json"]) {
          const file = path.join(current, name);
          if (fs.existsSync(file)) {
            const content = fs.readFileSync(file, "utf8");
            // Extended configs can refer to arbitrary files outside this graph.
            if (
              name === "tsconfig.json" &&
              /["']extends["']\s*:/.test(content)
            ) {
              environments.set(directory, undefined);
              return undefined;
            }
            hash.update(JSON.stringify([file, content]));
          } else hash.update(JSON.stringify([file, null]));
        }
        const parent = path.dirname(current);
        if (parent === current) break;
        current = parent;
      }
      const key = hash.digest("hex");
      environments.set(directory, key);
      return key;
    } catch (error) {
      if (!isFileNotFoundError(error)) throw error;
      environments.set(directory, undefined);
      return undefined;
    }
  };
  const sourceHashes = new Map(
    [...sources].map(([file, source]) => [
      file,
      createHash("sha256").update(source).digest("hex"),
    ]),
  );
  const exists = (file: string) => sources.has(file) || sourceFileExists(file);
  for (const [filename, source] of sources) {
    const dependencies: string[] = [];
    const packages: string[] = [];
    const environment = filename.endsWith(".funx")
      ? undefined
      : environmentFor(filename);
    let safe = environment !== undefined;
    if (!safe) {
      graph.set(filename, { dependencies, packages, safe });
      continue;
    }
    try {
      const cached = parsedSources?.get(filename);
      const ast =
        cached?.source === source
          ? cached.ast
          : new Parser(
              new Lexer(source, filename).tokenize(),
              filename,
              source,
            ).parse();
      const specifiers = new Set<string>();
      walkAst(ast, (node) => {
        if (
          [
            "TsEscapeDeclaration",
            "TsEscapeExpression",
            "TsEscapeTypeNode",
            "AsDeclaration",
            "JsExpression",
          ].includes(node.kind)
        ) {
          safe = false;
          return false;
        }
        if (
          [
            "PipelineExpression",
            "BinaryExpression",
            "SchemaDeclaration",
            "ErrorDeclaration",
            "ServiceDeclaration",
            "EffectBlockExpression",
          ].includes(node.kind)
        )
          specifiers.add("effect");
      });
      // Resolve local edges first. A file with an untracked dependency has no
      // reusable compilation, so scanning its installed packages would be wasted.
      for (const item of ast.body) {
        if (!safe) break;
        if (
          item.kind !== "ImportDeclaration" &&
          item.kind !== "ExportFromDeclaration"
        )
          continue;
        if (
          item.source.parts.length !== 1 ||
          item.source.parts[0].kind !== "StringRawPart"
        ) {
          safe = false;
          break;
        }
        const specifier = item.source.parts[0].value;
        if (!specifier.startsWith(".")) {
          specifiers.add(specifier);
          continue;
        }
        const target = resolveFunModule(filename, specifier, exists, {
          directories: true,
        });
        if (!target || !sources.has(target)) {
          safe = false;
          break;
        }
        dependencies.push(target);
      }
      if (safe) {
        const require = createRequire(filename);
        for (const specifier of specifiers) {
          let key: string;
          try {
            key = `${specifier}\0${require.resolve(specifier)}`;
          } catch (error) {
            if (!isModuleNotFoundError(error)) throw error;
            safe = false;
            break;
          }
          if (!packageKeys.has(key))
            packageKeys.set(key, packageFingerprint(specifier, filename));
          const fingerprint = packageKeys.get(key);
          if (!fingerprint) {
            safe = false;
            break;
          }
          packages.push(fingerprint);
        }
      }
    } catch (error) {
      if (!(error instanceof FunkScriptError)) throw error;
      safe = false;
    }
    if (environment) packages.push(environment);
    graph.set(filename, { dependencies, packages, safe });
  }
  const result = new Map<string, string | undefined>();
  for (const filename of sources.keys()) {
    const seen = new Set<string>();
    let safe = true;
    const visit = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      const node = graph.get(file);
      if (!node?.safe) {
        safe = false;
        return;
      }
      node.dependencies.forEach(visit);
    };
    visit(filename);
    if (!safe) {
      result.set(filename, undefined);
      continue;
    }
    const hash = createHash("sha256");
    hash.update(cwd);
    for (const file of [...seen].sort())
      hash.update(
        JSON.stringify([
          file,
          sourceHashes.get(file),
          graph.get(file)?.packages,
        ]),
      );
    result.set(filename, hash.digest("hex"));
  }
  return result;
}
