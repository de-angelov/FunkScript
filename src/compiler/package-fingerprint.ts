import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { builtinModules, createRequire } from "node:module";
import * as path from "node:path";
import { createScanner, isStringLiteral, SyntaxKind } from "typescript71/ast";
import {
  API,
  ModuleKind,
  ModuleResolutionKind,
  type ModuleResolver,
} from "typescript71/sync";
import { isModuleNotFoundError } from "../errors.js";
import { DeclarationReferenceCache } from "./declaration-reference-cache.js";

class UncacheablePackageError extends Error {}

const fileHashes = new Map<
  string,
  { stamp: string; hash: string; references: readonly string[] }
>();
let referenceCache: DeclarationReferenceCache | undefined;
const builtins = new Set(
  builtinModules.flatMap((name) => [name, `node:${name}`]),
);

// Reuse the native process and resolver across fingerprints in one watch session.
// The API unrefs its child and cleans it up when this process exits.
let native: { api: API; resolver: ModuleResolver } | undefined;
function nativeCompiler(): { api: API; resolver: ModuleResolver } {
  if (!native) {
    const api = new API();
    try {
      native = {
        api,
        resolver: api.createModuleResolver({
          module: ModuleKind.NodeNext,
          moduleResolution: ModuleResolutionKind.NodeNext,
        }),
      };
    } catch (error) {
      api.close();
      throw error;
    }
  }
  return native;
}

function declarationReferences(file: string, text: string): string[] {
  const retained = nativeCompiler().api.createSourceFile(file, text);
  try {
    const source = retained.sourceFile;
    const references = source.imports.flatMap((item) =>
      isStringLiteral(item) ? [item.text] : [],
    );
    references.push(...source.referencedFiles.map((item) => item.fileName));
    references.push(
      ...source.typeReferenceDirectives.map(
        (item) => `@types/${item.fileName}`,
      ),
    );

    // The old preprocessor also notices require calls in malformed declarations.
    // Conservatively retain those references even when the AST omits them.
    const scanner = createScanner(true, undefined, text);
    for (
      let token = scanner.scan();
      token !== SyntaxKind.EndOfFile;
      token = scanner.scan()
    ) {
      if (
        (token !== SyntaxKind.Identifier &&
          token !== SyntaxKind.RequireKeyword) ||
        scanner.getTokenText() !== "require"
      )
        continue;
      const required = scanner.lookAhead(() => {
        if (scanner.scan() !== SyntaxKind.OpenParenToken) return undefined;
        return scanner.scan() === SyntaxKind.StringLiteral
          ? scanner.getTokenValue()
          : undefined;
      });
      if (required !== undefined) references.push(required);
    }
    return references;
  } finally {
    retained.dispose();
  }
}

/**
 * Conservative fingerprint of an installed package and its declared runtime
 * dependencies. Unsupported resolution, missing peers, or unreadable files
 * return undefined so the caller recompiles instead of reusing stale output.
 */
export function packageFingerprint(
  specifier: string,
  fromFile: string,
): string | undefined {
  const packageName = specifier.startsWith("@")
    ? specifier.split("/").slice(0, 2).join("/")
    : specifier.split("/")[0];
  if (!packageName || builtins.has(specifier) || specifier.startsWith("#"))
    return undefined;
  const visitedPackages = new Set<string>();
  const hash = createHash("sha256");
  const visitPackage = (name: string, from: string): void => {
    const require = createRequire(from);
    const resolved = require.resolve(name);
    if (!path.isAbsolute(resolved))
      throw new UncacheablePackageError("Non-file package");
    let dir = path.dirname(resolved);
    let root = "";
    for (;;) {
      const manifest = path.join(dir, "package.json");
      if (fs.existsSync(manifest)) {
        const parsed = JSON.parse(fs.readFileSync(manifest, "utf8")) as {
          name?: unknown;
        };
        if (parsed.name === name) {
          root = fs.realpathSync(dir);
          break;
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir)
        throw new UncacheablePackageError("Package manifest not found");
      dir = parent;
    }
    if (visitedPackages.has(root)) return;
    visitedPackages.add(root);
    hash.update(JSON.stringify([name, root]));
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    const declared = new Set(
      Object.keys({
        ...manifest.dependencies,
        ...manifest.optionalDependencies,
        ...manifest.peerDependencies,
      }),
    );
    const visitedDirs = new Set<string>();
    const walk = (dirPath: string, relative: string): void => {
      const real = fs.realpathSync(dirPath);
      if (path.relative(root, real).startsWith(`..${path.sep}`))
        throw new UncacheablePackageError("Package directory escapes its root");
      if (visitedDirs.has(real)) return;
      visitedDirs.add(real);
      for (const entry of fs
        .readdirSync(dirPath, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".git" ||
          (entry.isDirectory() &&
            ["src", "test", "tests", "__tests__"].includes(entry.name))
        )
          continue;
        if (
          entry.isFile() &&
          !/\.(?:d\.)?(?:ts|mts|cts|tsx)$|\.(?:js|mjs|cjs|jsx|json)$/.test(
            entry.name,
          )
        )
          continue;
        const file = path.join(dirPath, entry.name);
        const rel = path.join(relative, entry.name);
        const stat = fs.statSync(file, { bigint: true });
        if (stat.isDirectory()) {
          walk(file, rel);
          continue;
        }
        if (!stat.isFile())
          throw new UncacheablePackageError("Unsupported package entry");
        const stamp = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
        let cached = fileHashes.get(file);
        if (!cached || cached.stamp !== stamp) {
          const isScript = /\.(?:js|mjs|cjs|jsx)$/.test(file);
          const content = isScript ? undefined : fs.readFileSync(file);
          const digest = content
            ? createHash("sha256").update(content).digest("hex")
            : stamp;
          let references: readonly string[] = [];
          if (content && /\.(?:ts|mts|cts|tsx)$/.test(file)) {
            const text = content.toString("utf8");
            // All module specifiers and triple-slash file references have quotes.
            if (/["'`]/.test(text)) {
              referenceCache ??= new DeclarationReferenceCache();
              references = referenceCache.getOrParse(
                `${path.basename(file)}\0${digest}`,
                () => declarationReferences(file, text),
              );
            }
          }
          cached = { stamp, hash: digest, references };
          if (fileHashes.size >= 20000) fileHashes.clear();
          fileHashes.set(file, cached);
        }
        const realFile = fs.realpathSync(file);
        if (path.relative(root, realFile).startsWith(`..${path.sep}`))
          throw new UncacheablePackageError("Package file escapes its root");
        for (const reference of cached.references) {
          if (reference.startsWith(".")) {
            const target = path.resolve(path.dirname(realFile), reference);
            const relativeTarget = path.relative(root, target);
            if (
              relativeTarget === ".." ||
              relativeTarget.startsWith(`..${path.sep}`) ||
              relativeTarget
                .split(path.sep)
                .some((part) =>
                  [
                    "src",
                    "test",
                    "tests",
                    "__tests__",
                    "node_modules",
                  ].includes(part),
                )
            )
              throw new UncacheablePackageError(
                "Declaration references untracked files",
              );
          } else {
            if (builtins.has(reference)) continue;
            const dependency = reference.startsWith("@")
              ? reference.split("/").slice(0, 2).join("/")
              : (reference.split("/")[0] ?? reference);
            if (dependency !== name && !declared.has(dependency))
              throw new UncacheablePackageError("Undeclared package reference");
          }
        }
        hash.update(JSON.stringify([rel, realFile, cached.hash]));
      }
    };
    walk(root, "");
    for (const dependency of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies,
    }).sort()) {
      visitPackage(dependency, path.join(root, "package.json"));
    }
  };
  try {
    // Resolve the actual subpath as well: a changed exports map can alter it.
    const resolved = createRequire(fromFile).resolve(specifier);
    if (!path.isAbsolute(resolved)) return undefined;
    const typeFile = nativeCompiler().resolver.resolveModuleName(
      specifier,
      path.dirname(fromFile),
    ).resolvedModule?.resolvedFileName;
    if (!typeFile || !/\.d\.(?:ts|mts|cts)$/.test(typeFile)) return undefined;
    hash.update(JSON.stringify([specifier, resolved, typeFile]));
    visitPackage(packageName, fromFile);
    const realType = fs.realpathSync(typeFile);
    if (
      ![...visitedPackages].some((root) => {
        const relative = path.relative(root, realType);
        return (
          relative !== ".." &&
          !relative.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relative) &&
          !relative
            .split(path.sep)
            .some((part) =>
              ["src", "test", "tests", "__tests__"].includes(part),
            )
        );
      })
    )
      return undefined;
    return hash.digest("hex");
  } catch (error) {
    if (
      !isModuleNotFoundError(error) &&
      !(error instanceof SyntaxError) &&
      !(error instanceof UncacheablePackageError)
    ) {
      throw error;
    }
    return undefined;
  } finally {
    referenceCache?.flush();
  }
}
