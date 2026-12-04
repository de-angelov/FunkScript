import * as path from "node:path";
import * as fs from "node:fs";
import { isFileNotFoundError } from "../../errors.js";
import { isFunSourceFile } from "./source-files.js";

/** Source module specifiers become JavaScript paths in emitted TypeScript. */
export function emittedModuleSource(source: string): string {
  return source.replace(
    /^(('|"))((?:\.\.?\/).*?)\.(?:funx?|tsx?)\2$/,
    "$1$3.js$2",
  );
}

export function sourceFileExists(filename: string): boolean {
  try {
    return fs.statSync(filename).isFile();
  } catch (error) {
    if (isFileNotFoundError(error)) return false;
    throw error;
  }
}

/** Resolve a local FunkScript source, leaving real JS/TS modules to their host. */
export function resolveFunModule(
  importer: string,
  specifier: string,
  exists: (filename: string) => boolean,
  options?: { directories?: boolean },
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
  const candidates = [`${stem}.fun`, `${stem}.funx`];
  if (options?.directories)
    candidates.push(
      path.join(requested, "index.fun"),
      path.join(requested, "index.funx"),
    );
  const matches = candidates.filter(exists);
  return matches.length === 1 ? matches[0] : undefined;
}

/** Resolve a FunkScript module to its distinct generated in-memory file. */
export function resolveVirtualFunModule(
  importer: string,
  specifier: string,
  hasVirtualFile: (filename: string) => boolean,
): string | undefined {
  const source = resolveFunModule(
    importer,
    specifier,
    (file) =>
      isFunSourceFile(file) &&
      hasVirtualFile(file + (file.endsWith(".funx") ? ".tsx" : ".ts")),
    { directories: true },
  );
  return source
    ? source + (source.endsWith(".funx") ? ".tsx" : ".ts")
    : undefined;
}
