import * as syncFs from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import { isFileNotFoundError } from "../errors.js";
import { resolveFunModule } from "./modules/resolution.js";
import {
  JSX_INTRINSICS_DECLARATION,
  TS_RESET_DECLARATION,
  TYPE_FEST_DECLARATION,
} from "./typescript-context.js";

export const DEFAULT_COMPILER_OPTIONS: ts.CompilerOptions = {
  noEmit: true,
  strict: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  esModuleInterop: true,
  skipLibCheck: true,
  allowSyntheticDefaultImports: true,
  jsx: ts.JsxEmit.Preserve,
};

interface VirtualSourceCacheEntry {
  mtime?: number;
  stamp?: string;
  sourceFile: ts.SourceFile;
}

export interface VirtualHostCache {
  oldProgram?: ts.Program;
  sourceFiles: Map<string, VirtualSourceCacheEntry>;
}

/**
 * Declaration files are immutable in the common case. Share parsed ASTs across
 * compilation contexts and virtual checks while checking file metadata stamps.
 */
export const sharedDeclarationSourceFiles = new Map<
  string,
  { stamp: string; sourceFile: ts.SourceFile }
>();

export function isDeclarationFilePath(fileName: string): boolean {
  return /\.d\.(?:ts|mts|cts)$/.test(fileName);
}

export function getDeclarationCacheKey(
  norm: string,
  languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
  moduleResolution?: ts.ModuleResolutionKind,
): string {
  const target =
    typeof languageVersion === "number"
      ? String(languageVersion)
      : `${languageVersion.languageVersion}:${languageVersion.impliedNodeFormat ?? ""}`;
  return `${norm}:${target}:${moduleResolution ?? ""}`;
}

export function getFileStamp(fileName: string): string | undefined {
  // Include ctime so replaced files whose mtime is restored are never reused.
  try {
    const stat = syncFs.statSync(fileName, { bigint: true });
    return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  } catch (error) {
    // Missing files are never reused.
    if (!isFileNotFoundError(error)) throw error;
    return undefined;
  }
}

/** Load tsconfig.json options from cwd merged with FunkScript defaults. */
export function loadTsCompilerOptions(
  cwd: string,
  userOptions?: ts.CompilerOptions,
): ts.CompilerOptions {
  let baseOptions: ts.CompilerOptions = { ...DEFAULT_COMPILER_OPTIONS };
  const configPath = ts.findConfigFile(cwd, ts.sys.fileExists, "tsconfig.json");
  if (configPath) {
    const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
    if (!configFile.error && configFile.config) {
      const parsed = ts.parseJsonConfigFileContent(
        configFile.config,
        ts.sys,
        path.dirname(configPath),
      );
      baseOptions = { ...baseOptions, ...parsed.options };
    }
  }
  return {
    ...baseOptions,
    noEmit: true,
    allowImportingTsExtensions: true,
    ...userOptions,
  };
}

/** Inject virtual __funscript_*.d.ts ambient shims into virtualTsFiles. */
function addVirtualFunShims(
  virtualTsFiles: Map<string, string>,
  cwd: string,
): void {
  const hasTsx = Array.from(virtualTsFiles.keys()).some((fileName) =>
    fileName.endsWith(".tsx"),
  );
  const hasJsxIntrinsicTypes = Array.from(virtualTsFiles.values()).some(
    (source) => /namespace\s+JSX[\s\S]*?IntrinsicElements/.test(source),
  );
  if (hasTsx && !hasJsxIntrinsicTypes) {
    virtualTsFiles.set(
      path.join(cwd, "__funscript_jsx_intrinsics__.d.ts"),
      JSX_INTRINSICS_DECLARATION,
    );
  }

  virtualTsFiles.set(
    path.join(cwd, "__funscript_ts_reset__.d.ts"),
    TS_RESET_DECLARATION,
  );
  virtualTsFiles.set(
    path.join(cwd, "__funscript_type_fest__.d.ts"),
    TYPE_FEST_DECLARATION,
  );
}

/** Create a TypeScript CompilerHost backed by virtual compiled .ts/.tsx sources. */
function createVirtualFunCompilerHost(options: {
  virtualTsFiles: ReadonlyMap<string, string>;
  compilerOptions: ts.CompilerOptions;
  cache?: Pick<VirtualHostCache, "sourceFiles">;
}): ts.CompilerHost {
  const { virtualTsFiles, compilerOptions, cache } = options;
  const defaultHost = ts.createCompilerHost(compilerOptions, true);

  const resolveVirtualContent = (fileName: string): string | undefined => {
    const norm = path.normalize(fileName);
    const content = virtualTsFiles.get(norm);
    if (content !== undefined) return content;
    if (virtualTsFiles.has(norm + ".ts"))
      return virtualTsFiles.get(norm + ".ts");
    if (virtualTsFiles.has(norm + ".tsx"))
      return virtualTsFiles.get(norm + ".tsx");
    if (norm.endsWith(".js") && virtualTsFiles.has(norm.slice(0, -3) + ".ts")) {
      return virtualTsFiles.get(norm.slice(0, -3) + ".ts");
    }
    if (
      norm.endsWith(".jsx") &&
      virtualTsFiles.has(norm.slice(0, -4) + ".tsx")
    ) {
      return virtualTsFiles.get(norm.slice(0, -4) + ".tsx");
    }
    if (path.basename(fileName) === "__funscript_type_fest__.d.ts") {
      return TYPE_FEST_DECLARATION;
    }
    if (path.basename(fileName) === "__funscript_ts_reset__.d.ts") {
      return TS_RESET_DECLARATION;
    }
    if (path.basename(fileName) === "__funscript_jsx_intrinsics__.d.ts") {
      return JSX_INTRINSICS_DECLARATION;
    }
    return undefined;
  };

  const host: ts.CompilerHost = {
    ...defaultHost,
    getSourceFile: (
      fileName,
      languageVersion,
      onError,
      shouldCreateNewSourceFile,
    ) => {
      const content = resolveVirtualContent(fileName);
      const norm = path.normalize(fileName);

      if (content !== undefined) {
        if (cache) {
          const cached = cache.sourceFiles.get(norm);
          if (cached && cached.sourceFile.text === content) {
            return cached.sourceFile;
          }
          const sf = ts.createSourceFile(
            fileName,
            content,
            languageVersion,
            true,
          );
          cache.sourceFiles.set(norm, { sourceFile: sf });
          return sf;
        }
        return ts.createSourceFile(fileName, content, languageVersion, true);
      }

      if (!shouldCreateNewSourceFile && isDeclarationFilePath(fileName)) {
        const declKey = getDeclarationCacheKey(
          norm,
          languageVersion,
          compilerOptions.moduleResolution,
        );
        const stamp = getFileStamp(fileName);
        if (stamp !== undefined) {
          const cachedDecl = sharedDeclarationSourceFiles.get(declKey);
          if (cachedDecl?.stamp === stamp) {
            return cachedDecl.sourceFile;
          }
          const sf = defaultHost.getSourceFile(
            fileName,
            languageVersion,
            onError,
            shouldCreateNewSourceFile,
          );
          if (sf) {
            sharedDeclarationSourceFiles.set(declKey, {
              stamp,
              sourceFile: sf,
            });
          }
          return sf;
        }
      }

      if (cache) {
        const cached = cache.sourceFiles.get(norm);
        if (cached) {
          const stamp = getFileStamp(fileName);
          if (stamp !== undefined && cached.stamp === stamp) {
            return cached.sourceFile;
          }
        }

        const sf = defaultHost.getSourceFile(
          fileName,
          languageVersion,
          onError,
          shouldCreateNewSourceFile,
        );
        if (sf) {
          const stamp = getFileStamp(fileName);
          cache.sourceFiles.set(norm, { sourceFile: sf, stamp });
        }
        return sf;
      }

      return defaultHost.getSourceFile(
        fileName,
        languageVersion,
        onError,
        shouldCreateNewSourceFile,
      );
    },
    fileExists: (fileName) => {
      if (resolveVirtualContent(fileName) !== undefined) return true;
      return defaultHost.fileExists(fileName);
    },
    directoryExists: (dirName) => {
      const norm = path.normalize(dirName);
      for (const file of virtualTsFiles.keys()) {
        const dir = path.dirname(file);
        if (dir === norm || dir.startsWith(norm + path.sep)) return true;
      }
      return defaultHost.directoryExists?.(dirName) ?? true;
    },
    readFile: (fileName) => {
      const content = resolveVirtualContent(fileName);
      if (content !== undefined) return content;
      return defaultHost.readFile(fileName);
    },
    writeFile: () => {},
  };

  // Keep FunkScript sources at distinct virtual paths so an explicit .fun
  // import cannot accidentally bind to a same-named TypeScript module.
  host.resolveModuleNames = (names, containingFile) =>
    names.map((name) => {
      if (/^\.{1,2}\//.test(name)) {
        if (name.endsWith(".js")) {
          const regular = ts.resolveModuleName(
            name,
            containingFile,
            compilerOptions,
            defaultHost,
          ).resolvedModule;
          if (regular) return regular;
        }
        const source = resolveFunModule(
          containingFile,
          name,
          (file) =>
            /\.funx?$/.test(file) &&
            virtualTsFiles.has(
              file + (file.endsWith(".funx") ? ".tsx" : ".ts"),
            ),
          { directories: true },
        );
        if (source) {
          return {
            resolvedFileName:
              source + (source.endsWith(".funx") ? ".tsx" : ".ts"),
            extension: source.endsWith(".funx")
              ? ts.Extension.Tsx
              : ts.Extension.Ts,
          };
        }
        if (/\.funx?$/.test(name)) return undefined;
      }
      return ts.resolveModuleName(name, containingFile, compilerOptions, host)
        .resolvedModule;
    });

  return host;
}

/** Create a TypeScript Program over virtual compiled FunkScript sources. */
export function createVirtualFunProgram(options: {
  cwd: string;
  virtualTsFiles: Map<string, string>;
  compilerOptions: ts.CompilerOptions;
  cache?: VirtualHostCache;
}): ts.Program {
  addVirtualFunShims(options.virtualTsFiles, options.cwd);
  const host = createVirtualFunCompilerHost({
    virtualTsFiles: options.virtualTsFiles,
    compilerOptions: options.compilerOptions,
    cache: options.cache,
  });
  const program = ts.createProgram({
    rootNames: Array.from(options.virtualTsFiles.keys()),
    options: options.compilerOptions,
    host,
    oldProgram: options.cache?.oldProgram,
  });
  if (options.cache) {
    options.cache.oldProgram = program;
  }
  return program;
}
