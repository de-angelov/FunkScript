import * as syncFs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import type { Span } from "../../ast/types.js";
import { FunkScriptError } from "../../errors.js";
export interface AscModule {
  compileString(
    source: string,
    options: object,
  ): Promise<{
    error: unknown;
    binary: Uint8Array | null;
    stderr: { toString(): string };
  }>;
}

const MISSING_ASSEMBLYSCRIPT_CODES = new Set([
  "ERR_MODULE_NOT_FOUND",
  "MODULE_NOT_FOUND",
]);
const ASC_MODULE_SPECIFIER = "assemblyscript/" + "asc";

function isMissingAssemblyScriptError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return (
    MISSING_ASSEMBLYSCRIPT_CODES.has(code) && message.includes("assemblyscript")
  );
}

function resolveProjectAssemblyScriptEntry(anchor: string): string | undefined {
  let dir = path.dirname(anchor);
  while (true) {
    const pkgPath = path.join(
      dir,
      "node_modules",
      "assemblyscript",
      "package.json",
    );
    if (syncFs.existsSync(pkgPath)) {
      const pkg = JSON.parse(syncFs.readFileSync(pkgPath, "utf8")) as {
        exports?: {
          "./asc"?: string | { import?: string; default?: string };
        };
      };
      const ascExport = pkg.exports?.["./asc"];
      const rel =
        typeof ascExport === "string"
          ? ascExport
          : (ascExport?.import ?? ascExport?.default ?? "./dist/asc.js");
      return path.resolve(path.dirname(pkgPath), rel);
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Resolve and load the optional AssemblyScript compiler from the caller's
 * project before falling back to FunkScript's own module resolution.
 */
export async function loadAssemblyScriptCompiler(
  span?: Span,
  sourcePath?: string,
  options?: {
    importModule?: (specifier: string) => Promise<unknown>;
    resolveSpecifier?: (anchor: string, specifier: string) => string;
  },
): Promise<AscModule> {
  const importModule =
    options?.importModule ?? ((specifier: string) => import(specifier));

  const candidates: string[] = [];
  const anchors = [
    ...(sourcePath
      ? [
          path.isAbsolute(sourcePath)
            ? sourcePath
            : path.resolve(process.cwd(), sourcePath),
        ]
      : []),
    path.join(process.cwd(), "package.json"),
  ];

  for (const anchor of anchors) {
    try {
      const resolvedPath = options?.resolveSpecifier
        ? options.resolveSpecifier(anchor, ASC_MODULE_SPECIFIER)
        : resolveProjectAssemblyScriptEntry(anchor);
      if (resolvedPath) {
        const resolvedUrl = pathToFileURL(resolvedPath).href;
        if (!candidates.includes(resolvedUrl)) {
          candidates.push(resolvedUrl);
        }
      }
    } catch (error) {
      if (!isMissingAssemblyScriptError(error)) throw error;
    }
  }
  if (!options?.resolveSpecifier) {
    candidates.push(ASC_MODULE_SPECIFIER);
  }

  for (const specifier of candidates) {
    try {
      return (await importModule(specifier)) as AscModule;
    } catch (error) {
      if (!isMissingAssemblyScriptError(error)) throw error;
    }
  }

  throw new FunkScriptError(
    "AssemblyScript blocks ('as { ... }') require the optional 'assemblyscript' package. Install it in your project (e.g. 'npm install -D assemblyscript' or 'bun add -d assemblyscript').",
    span,
  );
}
