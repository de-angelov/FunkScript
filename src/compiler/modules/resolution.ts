import * as path from "node:path";
import { nodeCompilerFileSystem, type CompilerFileSystem } from "../host.js";
import { isFunSourceFile, toVirtualTsPath } from "./source-files.js";

export function sourceFileExists(
  filename: string,
  host: CompilerFileSystem = nodeCompilerFileSystem,
): boolean {
  return host.fileExists(filename);
}

/** Resolve a local FunkScript source, leaving real JS/TS modules to their host. */
export function resolveFunModule(
  importer: string,
  specifier: string,
  exists: (filename: string) => boolean,
): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const requested = path.resolve(path.dirname(importer), specifier);
  if (isFunSourceFile(requested))
    return exists(requested) ? requested : undefined;
  // Explicit TypeScript paths identify TypeScript files, even if absent.
  if (/\.(?:ts|tsx)$/.test(requested)) return undefined;
  if (/\.[^/\\.]+$/.test(requested) && !/\.jsx?$/.test(requested))
    return undefined;
  const stem = requested.replace(/\.jsx?$/, "");
  const regular = [
    requested,
    `${stem}.ts`,
    `${stem}.tsx`,
    `${stem}.jsx`,
    `${stem}.d.ts`,
    `${stem}.d.mts`,
    `${stem}.d.cts`,
  ];
  if (regular.some(exists)) return undefined;
  const candidates = [
    `${stem}.fun`,
    `${stem}.funx`,
    path.join(requested, "index.fun"),
    path.join(requested, "index.funx"),
  ];
  const matches = candidates.filter(exists);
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
