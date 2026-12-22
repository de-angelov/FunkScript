import * as path from "node:path";
import { existsSync } from "node:fs";
import { ScriptTarget } from "typescript71/ast";
import { createFileSystemLayer } from "typescript71/fs";
import {
  API,
  JsxEmit,
  ModuleKind,
  ModuleResolutionKind,
  type Checker,
  type ModuleResolver,
  type Program,
  type RawCompilerOptions,
  type Snapshot,
  type StaticModuleResolution,
  type SyntheticProjectId,
} from "typescript71/sync";
import { isFunSourceFile } from "./modules/source-files.js";
import { resolveFunModule, sourceFileExists } from "./modules/resolution.js";
import { isBunRuntime } from "../bun-env.js";

/** Experimental native TypeScript project. Files are generated in memory. */
export class TypeScript7Context {
  private readonly api: API;
  private readonly ownsApi: boolean;
  private defaultResolver?: ModuleResolver;
  private resolver?: ModuleResolver;
  private updateResolutions?: Map<string, StaticModuleResolution | undefined>;
  private readonly fileExists: (file: string) => boolean;
  private readonly cwd: string;
  private readonly options: RawCompilerOptions;
  private readonly dependencySources: ReadonlyMap<string, string>;
  private snapshot?: Snapshot;
  private programId?: SyntheticProjectId;
  private files = new Map<string, string>();
  private closed = false;

  constructor(
    settings: {
      cwd?: string;
      compilerOptions?: RawCompilerOptions;
      useProjectConfig?: boolean;
      api?: API;
      fileExists?: (file: string) => boolean;
      dependencySources?: ReadonlyMap<string, string>;
    } = {},
  ) {
    if (isBunRuntime() && !process.env.FUNKSCRIPT_BUN_PRELOADED)
      throw new Error(
        "TypeScript 7's native API requires the FunkScript Bun preload. Run with `bun --preload funkscript/bun/preload ...` or use the FunkScript CLI.",
      );
    this.cwd = path.resolve(settings.cwd ?? process.cwd());
    this.dependencySources = new Map(
      [...(settings.dependencySources ?? [])].map(([file, text]) => [
        path.resolve(this.cwd, file),
        text,
      ]),
    );
    let hostCwd = this.cwd;
    while (!existsSync(hostCwd)) {
      const parent = path.dirname(hostCwd);
      if (parent === hostCwd) break;
      hostCwd = parent;
    }
    this.ownsApi = !settings.api;
    this.api = settings.api ?? new API({ cwd: hostCwd });
    this.fileExists = settings.fileExists ?? sourceFileExists;
    let directory = this.cwd;
    let configPath: string | undefined;
    while (settings.useProjectConfig !== false) {
      const candidate = path.join(directory, "tsconfig.json");
      if (this.fileExists(candidate)) {
        configPath = candidate;
        break;
      }
      const parent = path.dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    try {
      const config = configPath
        ? this.api.parseConfigFile(configPath)
        : undefined;
      // The shared native process can have a different working directory.
      // Resolve explicit paths against the project before creating the program.
      const overrides = { ...settings.compilerOptions };
      for (const key of [
        "rootDir",
        "outDir",
        "declarationDir",
        "tsBuildInfoFile",
      ] as const) {
        const value = overrides[key];
        if (value !== undefined) overrides[key] = path.resolve(this.cwd, value);
      }
      for (const key of ["rootDirs", "typeRoots"] as const) {
        const values = overrides[key];
        if (values)
          overrides[key] = values.map((value) => path.resolve(this.cwd, value));
      }
      if (overrides.paths) {
        // TypeScript 7.1 no longer exposes the internal `pathsBasePath` option.
        // Root explicit mappings before passing raw options to its public API.
        const pathsBase = overrides.baseUrl
          ? path.resolve(this.cwd, overrides.baseUrl)
          : overrides.configFilePath
            ? path.dirname(path.resolve(this.cwd, overrides.configFilePath))
            : this.cwd;
        overrides.paths = Object.fromEntries(
          Object.entries(overrides.paths).map(([pattern, targets]) => [
            pattern,
            targets.map((target) => path.resolve(pathsBase, target)),
          ]),
        );
      }
      this.options = {
        strict: true,
        target: ScriptTarget.ES2022,
        module: ModuleKind.NodeNext,
        moduleResolution: ModuleResolutionKind.NodeNext,
        esModuleInterop: true,
        skipLibCheck: true,
        allowSyntheticDefaultImports: true,
        jsx: JsxEmit.Preserve,
        // Preserve TypeScript 5 defaults unless the project overrides them.
        types: ["*"],
        noUncheckedSideEffectImports: false,
        ...(config?.options ?? {}),
        noEmit: true,
        allowImportingTsExtensions: true,
        ...overrides,
      };
    } catch (error) {
      if (this.ownsApi) this.api.close();
      throw error;
    }
  }

  private getDefaultResolver(): ModuleResolver {
    if (this.closed) throw new Error("TypeScript 7 context is closed");
    return (this.defaultResolver ??= this.api.createModuleResolver(
      this.options,
    ));
  }

  private getProgramOptions(
    roots: string[],
  ): { moduleResolver: ModuleResolver } | undefined {
    // Only the distinct virtual .fun.ts/.funx.ts paths require a custom
    // resolver. With ordinary TS paths, resolve imports within the native host
    // without calling back into JavaScript for each dependency.
    if (
      !roots.some(
        (file) => file.endsWith(".fun.ts") || file.endsWith(".funx.tsx"),
      )
    )
      return undefined;
    this.resolver ??= this.api.createModuleResolver(this.options, {
      resolveModuleName: (name, directory, mode, options) => {
        const cache = this.updateResolutions;
        const snapshot = options.snapshot;
        const key = JSON.stringify([
          typeof snapshot === "number" ? snapshot : snapshot?.id,
          directory,
          mode,
          name,
        ]);
        if (cache?.has(key)) return cache.get(key);
        const regular = this.getDefaultResolver().resolveModuleName(
          name,
          directory,
          mode,
          options,
        ).resolvedModule;
        let result: StaticModuleResolution | undefined;
        if (regular) {
          result = {
            resolvedFileName: regular.resolvedFileName,
            packageId: regular.packageId,
          };
        } else {
          const source = resolveFunModule(
            path.join(directory, "__funkscript_importer__.ts"),
            name,
            (file) =>
              isFunSourceFile(file)
                ? this.files.has(
                    file + (file.endsWith(".funx") ? ".tsx" : ".ts"),
                  )
                : this.fileExists(file),
            { directories: true },
          );
          if (source)
            result = {
              resolvedFileName:
                source + (source.endsWith(".funx") ? ".tsx" : ".ts"),
            };
        }
        cache?.set(key, result);
        return result;
      },
    });
    return { moduleResolver: this.resolver };
  }

  hasHostModule(specifier: string, importer: string): boolean {
    return (
      this.getDefaultResolver().resolveModuleName(
        specifier,
        path.dirname(importer),
        undefined,
        this.dependencySources.size && this.snapshot
          ? { snapshot: this.snapshot }
          : undefined,
      ).resolvedModule !== undefined
    );
  }

  /** Type checker for the active snapshot, invalidated by the next update. */
  getChecker(): Checker {
    if (this.closed || !this.snapshot || this.programId === undefined)
      throw new Error("TypeScript 7 context has no active project");
    const project = this.snapshot.getProject(this.programId);
    if (!project) throw new Error("TypeScript 7 snapshot lost its project");
    return project.checker;
  }

  /** Replace the virtual project; the previous program is invalidated on success. */
  update(files: ReadonlyMap<string, string>): Program {
    if (this.closed) throw new Error("TypeScript 7 context is closed");
    const previousFiles = this.files;
    this.files = new Map(
      [...files].map(([file, text]) => [path.resolve(this.cwd, file), text]),
    );
    // The native checker can ask for the same package repeatedly while
    // building a snapshot. Reuse answers only for this virtual filesystem update.
    this.updateResolutions = new Map();
    try {
      const roots = [...this.files.keys()];
      // Dependencies are visible to module resolution without making unrelated
      // TypeScript files roots in a historical program.
      const sources = [...this.dependencySources, ...this.files];
      if (this.snapshot && this.programId !== undefined) {
        const previous = this.snapshot;
        const removedPaths = [...previousFiles.keys()].filter(
          (file) => !this.files.has(file) && !this.dependencySources.has(file),
        );
        const sortedRoots = [...roots].sort();
        const sortedPreviousRoots = [...previousFiles.keys()].sort();
        const rootsChanged =
          sortedRoots.length !== sortedPreviousRoots.length ||
          sortedRoots.some(
            (file, index) => file !== sortedPreviousRoots[index],
          );
        const next = previous.update({
          fileSystem: createFileSystemLayer(sources, { removedPaths }),
          ...(rootsChanged
            ? {
                reconfigurePrograms: [
                  {
                    id: this.programId,
                    rootFiles: roots,
                    compilerOptions: this.options,
                    options: this.getProgramOptions(roots),
                  },
                ],
              }
            : { ensurePrograms: true }),
        });
        const program = next.getProgram(this.programId);
        if (!program) {
          next.dispose();
          throw new Error("TypeScript 7 snapshot lost its program");
        }
        this.snapshot = next;
        previous.dispose();
        return program;
      }
      const next = this.api.createSnapshot({
        fileSystem: createFileSystemLayer(sources),
        createPrograms: [
          {
            rootFiles: roots,
            compilerOptions: this.options,
            options: this.getProgramOptions(roots),
          },
        ],
      });
      this.snapshot = next;
      this.programId = next.operation.createdPrograms[0].id;
      return next.operation.createdPrograms[0];
    } catch (error) {
      this.files = previousFiles;
      throw error;
    } finally {
      this.updateResolutions = undefined;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.snapshot?.dispose();
    } finally {
      try {
        this.resolver?.dispose();
      } finally {
        try {
          this.defaultResolver?.dispose();
        } finally {
          if (this.ownsApi) this.api.close();
        }
      }
    }
  }
}
