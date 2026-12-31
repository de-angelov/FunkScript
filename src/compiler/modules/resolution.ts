import * as path from "node:path";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";
import { isFunSourceFile, toVirtualTsPath } from "./source-files.js";

export function sourceFileExists(
  filename: string,
  host: CompilerFileSystem = nodeCompilerFileSystem,
): boolean {
  return host.fileExists(filename);
}

/** Return all matching local FunkScript source candidates for a specifier. */
export function resolveFunModuleCandidates(
  importer: string,
  specifier: string,
  exists: (filename: string) => boolean,
): string[] {
  if (!specifier.startsWith(".")) return [];
  const requested = path.resolve(path.dirname(importer), specifier);
  if (isFunSourceFile(requested)) return exists(requested) ? [requested] : [];
  // Explicit TypeScript paths identify TypeScript files, even if absent.
  if (/\.(?:ts|tsx)$/.test(requested)) return [];
  if (/\.[^/\\.]+$/.test(requested) && !/\.jsx?$/.test(requested)) return [];
  const stem = requested.replace(/\.jsx?$/, "");
  const regular = [
    requested,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.jsx`,
    `${stem}.mjs`,
    `${stem}.cjs`,
    `${stem}.d.ts`,
    `${stem}.d.mts`,
    `${stem}.d.cts`,
  ];
  if (!/\.[^/\\.]+$/.test(requested)) {
    regular.push(
      path.join(requested, "index.ts"),
      path.join(requested, "index.tsx"),
      path.join(requested, "index.jsx"),
      path.join(requested, "index.mjs"),
      path.join(requested, "index.cjs"),
      path.join(requested, "index.d.ts"),
      path.join(requested, "index.d.mts"),
      path.join(requested, "index.d.cts"),
    );
  }
  if (regular.some(exists)) return [];
  return [
    `${stem}.fun`,
    `${stem}.funx`,
    path.join(requested, "index.fun"),
    path.join(requested, "index.funx"),
  ].filter(exists);
}

/** Resolve a local FunkScript source, leaving real JS/TS modules to their host. */
export function resolveFunModule(
  importer: string,
  specifier: string,
  exists: (filename: string) => boolean,
): string | undefined {
  const matches = resolveFunModuleCandidates(importer, specifier, exists);
  return matches.length === 1 ? matches[0] : undefined;
}

/** Resolve a FunkScript module to its distinct generated in-memory file. */
export function resolveVirtualFunModule(
  importer: string,
  specifier: string,
  hasVirtualFile: (filename: string) => boolean,
  hasRegularFile?: (filename: string) => boolean,
): string | undefined {
  const source = resolveFunModule(importer, specifier, (file) =>
    isFunSourceFile(file)
      ? hasVirtualFile(toVirtualTsPath(file))
      : (hasRegularFile?.(file) ?? false),
  );
  return source ? toVirtualTsPath(source) : undefined;
}
