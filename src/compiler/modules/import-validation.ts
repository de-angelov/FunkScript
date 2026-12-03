import * as path from "node:path";
import ts from "typescript";
import type { Program } from "../../ast/types.js";
import { resolveFunModule, sourceFileExists } from "./resolution.js";

export interface LocalImportValidationOptions {
  filePath: string;
  fullFunPath: string;
  virtualTsPath: string;
  ast: Program;
  virtualSources: ReadonlyMap<string, string>;
  compilerOptions: ts.CompilerOptions;
  cwd: string;
}

function collectModuleSpecifiers(ast: Program): string[] {
  const specifiers: string[] = [];
  for (const item of ast.body) {
    if (
      item.kind === "ImportDeclaration" ||
      item.kind === "ExportFromDeclaration"
    ) {
      specifiers.push(
        item.source.parts
          .map((part) => (part.kind === "StringRawPart" ? part.value : ""))
          .join(""),
      );
    }
  }
  return specifiers;
}

function missingVirtualSourceError(
  options: LocalImportValidationOptions,
  specifier: string,
  target: string,
): Error {
  const displayTarget =
    path.relative(options.cwd, target) || path.basename(target);
  return new Error(
    `Failed to resolve imports for '${options.filePath}': local import '${specifier}' resolves to '${displayTarget}', which is missing from virtualInputFiles. Include it in the virtual input files or load the complete module graph from disk.`,
  );
}

/**
 * Ensure every local import is either present in the virtual source map or
 * resolves to a real TypeScript/JavaScript module on disk.
 */
export function assertLocalImportsResolvable(
  options: LocalImportValidationOptions,
): void {
  for (const specifier of collectModuleSpecifiers(options.ast)) {
    if (!specifier.startsWith(".")) continue;

    const target = resolveFunModule(
      options.fullFunPath,
      specifier,
      (candidate) =>
        options.virtualSources.has(path.normalize(candidate)) ||
        sourceFileExists(candidate),
      { directories: true },
    );
    if (target) {
      if (!options.virtualSources.has(path.normalize(target))) {
        throw missingVirtualSourceError(options, specifier, target);
      }
      continue;
    }

    const resolved = ts.resolveModuleName(
      specifier,
      options.virtualTsPath,
      options.compilerOptions,
      ts.sys,
    ).resolvedModule;
    if (!resolved) {
      throw new Error(
        `Failed to resolve imports for '${options.filePath}': local import '${specifier}' could not be resolved from virtualInputFiles or disk. Include the imported source or load the complete module graph from disk.`,
      );
    }
  }
}
